import { useEffect, useMemo, useRef, useState, type PointerEvent, type KeyboardEvent } from 'react'
import type { Sim } from '../lib/engine'
import type { Trade } from '../lib/types'
import { day, inr, money, month, plural, short, signed } from '../lib/format'

function useWidth(initial = 700) {
  const ref = useRef<HTMLDivElement>(null)
  const [w, set] = useState(initial)
  useEffect(() => { const o = new ResizeObserver(([e]) => set(Math.max(240, e.contentRect.width))); o.observe(ref.current!); return () => o.disconnect() }, [])
  return [ref, w] as const
}
function ticks(lo: number, hi: number, n = 4) {
  const raw = (hi - lo) / n || 1, m = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 2.5, 5, 10].map((k) => k * m).find((s) => s >= raw)!
  const out: number[] = []
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(v)
  return out
}
export type Range = '3M' | '6M' | '1Y' | '3Y' | 'All'
const MONTHS: Record<Range, number> = { '3M': 3, '6M': 6, '1Y': 12, '3Y': 36, All: 0 }

/** Your money against your twin's, with the space between them shaded by who is ahead. */
export function GapChart({ sim, range, height = 250, showPut = true, width }: { sim: Sim; range: Range; height?: number; showPut?: boolean; width?: number }) {
  const [ref, auto] = useWidth()
  const w = width ?? auto
  const [at, setAt] = useState<number | null>(null)
  const from = useMemo(() => {
    if (range === 'All') return 0
    const d = new Date(sim.days[sim.days.length - 1]); d.setUTCMonth(d.getUTCMonth() - MONTHS[range])
    const s = d.toISOString().slice(0, 10), i = sim.days.findIndex((x) => x >= s)
    return Math.max(0, i)
  }, [sim, range])
  const n = sim.days.length - from
  const L = 52, R = 48, T = 14, B = 24
  const g = useMemo(() => {
    let lo = Infinity, hi = -Infinity
    for (let i = from; i < sim.days.length; i++) { lo = Math.min(lo, sim.you[i], sim.twin[i], showPut ? sim.put[i] : Infinity); hi = Math.max(hi, sim.you[i], sim.twin[i], showPut ? sim.put[i] : -Infinity) }
    const pad = (hi - lo || hi || 1) * 0.06; lo = Math.max(0, lo - pad); hi += pad
    const x = (i: number) => L + ((i - from) / Math.max(1, n - 1)) * (w - L - R)
    const y = (v: number) => T + (1 - (v - lo) / (hi - lo)) * (height - T - B)
    const step = Math.max(1, Math.floor(n / (w * 1.2))), idx: number[] = []
    for (let i = from; i < sim.days.length; i += step) idx.push(i)
    if (idx[idx.length - 1] !== sim.days.length - 1) idx.push(sim.days.length - 1)
    const line = (a: number[]) => idx.map((i, k) => `${k ? 'L' : 'M'}${x(i).toFixed(1)} ${y(a[i]).toFixed(1)}`).join('')
    const stepLine = idx.map((i, k) => (k ? `H${x(i).toFixed(1)}V${y(sim.put[i]).toFixed(1)}` : `M${x(i).toFixed(1)} ${y(sim.put[i]).toFixed(1)}`)).join('')
    // Split the area wherever the two lines cross.
    const areas: { up: boolean; d: string }[] = []
    let top: string[] = [], bot: string[] = [], sign = 0
    const flush = () => { if (top.length > 1) areas.push({ up: sign > 0, d: 'M' + top.join('L') + 'L' + bot.reverse().join('L') + 'Z' }) }
    idx.forEach((i, k) => {
      const diff = sim.you[i] - sim.twin[i], s = Math.sign(diff) || sign
      if (k && sign && s !== sign) {
        const p = idx[k - 1], a = Math.abs(sim.you[p] - sim.twin[p]), f = a / (a + Math.abs(diff) || 1)
        const c = `${(x(p) + f * (x(i) - x(p))).toFixed(1)} ${(y(sim.you[p]) + f * (y(sim.you[i]) - y(sim.you[p]))).toFixed(1)}`
        top.push(c); bot.push(c); flush(); top = [c]; bot = [c]
      }
      sign = s
      top.push(`${x(i).toFixed(1)} ${y(sim.you[i]).toFixed(1)}`); bot.push(`${x(i).toFixed(1)} ${y(sim.twin[i]).toFixed(1)}`)
    })
    flush()
    const labels: { i: number; t: string }[] = []
    const count = Math.max(2, Math.min(6, Math.floor(w / 120)))
    for (let k = 0; k < count; k++) { const i = from + Math.round((k / (count - 1)) * (n - 1)); labels.push({ i, t: n < 130 ? day(sim.days[i]).replace(/ \d{4}$/, '') : month(sim.days[i]) }) }
    return { x, y, you: line(sim.you), twin: line(sim.twin), stepLine, areas, yt: ticks(lo, hi), labels }
  }, [sim, from, n, w, height, showPut])

  const last = sim.days.length - 1
  const move = (e: PointerEvent) => { const r = e.currentTarget.getBoundingClientRect(); setAt(Math.max(from, Math.min(last, from + Math.round(((e.clientX - r.left - L) / (w - L - R)) * (n - 1))))) }
  const key = (e: KeyboardEvent) => {
    const d = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0
    if (d) { e.preventDefault(); setAt((a) => Math.max(from, Math.min(last, (a ?? last) + d * Math.max(1, Math.round(n / 60))))) }
  }
  const h = at != null && at >= from ? at : null
  let ey = g.y(sim.you[last]), et = g.y(sim.twin[last])
  if (Math.abs(ey - et) < 15) { const m = (ey + et) / 2, s = ey <= et ? -1 : 1; ey = m + s * 8; et = m - s * 8 }
  return (
    <div className="plot" ref={ref}>
      <svg width={w} height={height} role="img" tabIndex={0} aria-label={`Your money ${inr(sim.youNow)}, your twin ${inr(sim.twinNow)} on ${day(sim.days[last])}. Use the arrow keys to read other dates.`}
        onPointerMove={move} onPointerDown={move} onPointerLeave={() => setAt(null)} onKeyDown={key} onBlur={() => setAt(null)}>
        {g.yt.map((v) => <g key={v}><line x1={L} x2={w - R} y1={g.y(v)} y2={g.y(v)} className="grid" /></g>)}
        {g.areas.map((a, i) => <path key={i} d={a.d} className={a.up ? 'area-up' : 'area-down'} />)}
        {showPut && <path d={g.stepLine} className="line-put" />}
        <path d={g.twin} className="line-twin" /><path d={g.you} className="line-you" />
        {g.labels.map((l, k) => <text key={k} x={g.x(l.i)} y={height - 6} textAnchor={k === 0 ? 'start' : k === g.labels.length - 1 ? 'end' : 'middle'} className="axis">{l.t}</text>)}
        {g.yt.filter((v) => v > 0).map((v) => <text key={'t' + v} x={0} y={g.y(v) + 4} className="ytick">{short(v)}</text>)}
        <circle cx={g.x(last)} cy={g.y(sim.twin[last])} r="4" className="dot-twin" /><circle cx={g.x(last)} cy={g.y(sim.you[last])} r="4" className="dot-you" />
        <text x={w - R + 10} y={ey + 4} className="end">You</text><text x={w - R + 10} y={et + 4} className="end">Twin</text>
        {h != null && <g><line x1={g.x(h)} x2={g.x(h)} y1={T} y2={height - B} className="cross" /><circle cx={g.x(h)} cy={g.y(sim.twin[h])} r="4" className="dot-twin" /><circle cx={g.x(h)} cy={g.y(sim.you[h])} r="4" className="dot-you" /></g>}
      </svg>
      {h != null && (
        <div className="tip" style={g.x(h) > w / 2 ? { right: w - g.x(h) + 14 } : { left: g.x(h) + 14 }}>
          <span>{day(sim.days[h])}</span>
          <p><i className="k-you" /><b>{inr(sim.you[h])}</b> you</p><p><i className="k-twin" /><b>{inr(sim.twin[h])}</b> twin</p>
          <p><i className="k-put" /><b>{inr(sim.put[h])}</b> put in</p><p className="sum"><b>{signed(sim.you[h] - sim.twin[h])}</b> gap</p>
        </div>
      )}
    </div>
  )
}

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri']
/** Trades by weekday and month. */
export function Activity({ trades, months }: { trades: Trade[]; months: string[] }) {
  const [tip, setTip] = useState<{ x: number; y: number; t: string } | null>(null)
  const m = useMemo(() => {
    const c = new Map<string, number>()
    for (const t of trades) { const w = new Date(t.date).getUTCDay(); if (w > 0 && w < 6) { const k = t.date.slice(0, 7) + w; c.set(k, (c.get(k) || 0) + 1) } }
    return { c, max: Math.max(1, ...months.flatMap((x) => [1, 2, 3, 4, 5].map((w) => c.get(x + w) || 0))) }
  }, [trades, months])
  const every = Math.ceil(months.length / (innerWidth < 760 ? 4 : 8))
  return (
    <div className="heat" onPointerLeave={() => setTip(null)}>
      <div className="heat-grid" style={{ gridTemplateColumns: `34px repeat(${months.length}, minmax(0, 1fr))` }}>
        {DAYS.map((d, r) => [<span key={d} className="axis">{d}</span>, ...months.map((x) => {
          const n = m.c.get(x + (r + 1)) || 0, lvl = n ? Math.ceil((n / m.max) * 5) : 0
          const t = `${plural(n, 'trade')} on ${d}s, ${month(x)}`
          return <i key={x + d} role="img" aria-label={t} className={'l' + lvl} onPointerEnter={(e) => { const b = e.currentTarget.getBoundingClientRect(), p = e.currentTarget.closest('.heat')!.getBoundingClientRect(); setTip({ x: b.left - p.left + b.width / 2, y: b.top - p.top, t }) }} />
        })])}
        <span />{months.map((x, i) => <span key={x} className="axis col">{i % every === 0 ? month(x) : ''}</span>)}
      </div>
      {tip && <div className="tip mini" style={{ left: `clamp(70px, ${tip.x}px, calc(100% - 70px))`, top: tip.y - 8 }}>{tip.t}</div>}
    </div>
  )
}

export interface Bar { label: string; sub?: string; value: number }
/** Bars either side of zero: ahead of the twin to the right, behind to the left. */
export function Diverging({ bars, format = money }: { bars: Bar[]; format?: (n: number) => string }) {
  const lo = Math.min(0, ...bars.map((b) => b.value)), hi = Math.max(0, ...bars.map((b) => b.value)), span = hi - lo || 1
  const zero = (-lo / span) * 100
  return (
    <ul className="div-bars">
      {bars.map((b) => {
        const wd = (Math.abs(b.value) / span) * 100
        return (
          <li key={b.label} title={`${b.label}: ${format(b.value)} against the twin`}>
            <span className="name">{b.label}{b.sub && <small>{b.sub}</small>}</span>
            <span className="track"><i className={b.value >= 0 ? 'pos' : 'neg'} style={{ left: `${b.value >= 0 ? zero : zero - wd}%`, width: `max(2px, ${wd}%)` }} /><u style={{ left: `${zero}%` }} /></span>
            <span className="val">{b.value > 0 ? '+' : ''}{format(b.value)}</span>
          </li>
        )
      })}
    </ul>
  )
}
export function Pair({ label, you, twin, format }: { label: string; you: number; twin: number; format: (n: number) => string }) {
  const m = Math.max(you, twin, 1e-9)
  return (
    <div className="pair"><span>{label}</span>
      <div><i className="b-you" style={{ width: `${(you / m) * 100}%` }} /><b>{format(you)}</b><em>you</em></div>
      <div><i className="b-twin" style={{ width: `${(twin / m) * 100}%` }} /><b>{format(twin)}</b><em>twin</em></div>
    </div>
  )
}
