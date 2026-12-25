import { useMemo, useState } from 'react'
import type { Model } from '../state'
import type { Book } from '../lib/types'
import { busyVsQuiet, type Decision } from '../lib/engine'
import { Activity, Diverging, GapChart, Pair, type Range } from '../ui/charts'
import { Pills, Sure } from '../ui/bits'
import { day, inr, pct, money, signed, FELT, SURE } from '../lib/format'
import { LotTable } from './table'

type Update = (p: Partial<Book> | ((b: Book) => Partial<Book>)) => void

export function Overview({ m, book, update }: { m: Model; book: Book; update: Update }) {
  const sim = m.total!
  const [range, setRange] = useState<Range>('All')
  const top = useMemo(() => {
    const s = m.symbols
    const pick = s.length <= 8 ? s : [...s.slice(0, 4), ...s.slice(-4)]
    return pick.map((x) => ({ label: x.symbol, value: x.gap }))
  }, [m])
  return (
    <>
      <div className="deck">
        <section className="card chart-card">
          <header><h2>Value over time</h2><Pills label="Period" value={range} onChange={setRange} options={[['3M', '3M'], ['6M', '6M'], ['1Y', '1Y'], ['3Y', '3Y'], ['All', 'All']]} /></header>
          <div className="figures">
            <p><strong>{money(sim.putNow)}</strong><span>Money you put in</span></p>
            <p><strong>{sim.youRate == null ? 'Too early' : pct(sim.youRate)}</strong><span>Your yearly growth</span></p>
            <p><strong>{sim.twinRate == null ? 'Too early' : pct(sim.twinRate)}</strong><span>Twin's yearly growth</span></p>
          </div>
          <GapChart sim={sim} range={range} />
          <p className="legend"><span><i className="k-you" />You</span><span><i className="k-twin" />Twin</span><span><i className="k-put" />Money put in</span></p>
        </section>
        <Confidence m={m} book={book} update={update} />
        <div className="stack"><RiskCard m={m} /><GuessCard m={m} book={book} /></div>
      </div>
      <div className="deck two">
        <ActivityCard m={m} book={book} />
        <section className="card"><header><h2>Where the gap comes from</h2></header>
          <p className="hint">Each holding against the same money in the fund for the same days.{m.symbols.length > 8 && ' Best four and worst four.'}</p>
          <Diverging bars={top} /></section>
      </div>
      <LotTable lots={m.lots} title="Positions" />
    </>
  )
}

/** Asks first, shows the outcome after. */
export function Confidence({ m, book, update }: { m: Model; book: Book; update: Update }) {
  const [shown, setShown] = useState<string | null>(null)
  const [skipped, setSkipped] = useState<string[]>([])
  const queue = useMemo(() => [...m.decisions].sort((a, b) => b.put - a.put), [m])
  const rated = queue.filter((d) => book.ratings[d.key])
  const cur: Decision | undefined = (shown && queue.find((d) => d.key === shown)) || queue.find((d) => !book.ratings[d.key] && !skipped.includes(d.key))
  const r = cur && book.ratings[cur.key]
  return (
    <section className="card confidence" aria-live="polite">
      <header><h2>Confidence check</h2><span className="count">{rated.length} of {queue.length}</span></header>
      {!cur ? (
        <div className="q"><h3>{rated.length === queue.length ? 'Every decision is rated.' : 'That is all for now.'}</h3><p className="hint">Open Reflect to see how your confidence lined up with your results.</p>
          <a className="btn" href="#reflect">Open Reflect</a>{skipped.length > 0 && <button className="text" onClick={() => setSkipped([])}>Show skipped ones again</button>}</div>
      ) : (
        <div className="q">
          <p className="hint">{day(cur.open)}</p>
          <h3>{cur.segment === 'FO' ? 'You traded' : cur.segment === 'IPO' ? 'You got an allotment of' : 'You bought'} {cur.symbol} with {money(cur.put)}.</h3>
          {!r && <><p>How sure were you that it would beat a plain index fund?</p>
          <Sure value={r} labels={SURE} onPick={(n) => { setShown(cur.key); update((b) => ({ ratings: { ...b.ratings, [cur.key]: n } })) }} /></>}
          {r ? (
            <div className="answer">
              <p>You were <b>{FELT[r - 1]}</b>.</p>
              <dl className="record"><div><dt>You made</dt><dd>{signed(cur.pnl)}</dd></div><div><dt>Your twin made</dt><dd>{signed(cur.twinPnl)}</dd></div><div><dt>Gap</dt><dd>{signed(cur.gap)}</dd></div></dl>
              <div className="row"><button type="button" className="btn" onClick={() => setShown(null)}>Next one</button><button type="button" className="text" onClick={() => update((b) => { const { [cur.key]: _, ...ratings } = b.ratings; return { ratings } })}>Change answer</button></div>
            </div>
          ) : <button type="button" className="text" onClick={() => setSkipped([...skipped, cur.key])}>I don't remember</button>}
        </div>
      )}
    </section>
  )
}

export function RiskCard({ m }: { m: Model }) {
  const s = m.total!, k = s.risk
  const ahead = s.gap > 0
  const w = m.withoutBest
  return (
    <section className={'card risk' + (ahead ? ' lead' : '')}>
      <header><h2>{ahead ? 'You are ahead. What did it take?' : 'Risk taken'}</h2></header>
      {k ? <><Pair label="Worst fall from a peak" you={k.youDrop} twin={k.twinDrop} format={(n) => pct(n)} />
        <Pair label="Yearly ups and downs" you={k.youVol} twin={k.twinVol} format={(n) => pct(n)} /></> : <p className="hint">Needs about six weeks of history.</p>}
      {ahead && w && <p className="foot">Without one trade, {w.best.symbol} from {day(w.best.open)}, you would be {inr(Math.abs(w.sim.gap))} {w.sim.gap >= 0 ? 'ahead' : 'behind'}.</p>}
    </section>
  )
}
function GuessCard({ m, book }: { m: Model; book: Book }) {
  const s = m.total!, real = Math.round((s.youNow / s.twinNow) * 100), g = book.guess
  return (
    <section className="card guess">
      {g ? <><div><strong>₹{g.per100}</strong><span>you guessed</span></div><div><strong>₹{real}</strong><span>you really have</span></div><p>for every ₹100 your twin has</p></>
        : <><div><strong>₹{real}</strong><span>you have</span></div><div><strong>₹100</strong><span>your twin has</span></div></>}
    </section>
  )
}
function ActivityCard({ m, book }: { m: Model; book: Book }) {
  const [range, setRange] = useState<'1Y' | '2Y' | 'All'>(() => { const e = m.total!.days.at(-1)!, cut = `${+e.slice(0, 4) - 2}${e.slice(4)}`; return book.trades.some((t) => t.date > cut) ? '2Y' : 'All' })
  const months = useMemo(() => {
    const out: string[] = []
    const end = new Date(m.total!.days.at(-1)!.slice(0, 7) + '-01'), first = book.trades.reduce((a, t) => (t.date < a ? t.date : a), '9999').slice(0, 7)
    const max = range === '1Y' ? 12 : range === '2Y' ? 24 : 60
    for (let i = 0; i < max; i++) { const s = end.toISOString().slice(0, 7); if (range === 'All' && s < first) break; out.unshift(s); end.setUTCMonth(end.getUTCMonth() - 1) }
    return out
  }, [m, book.trades, range])
  const per = months.map((x) => book.trades.filter((t) => t.date.startsWith(x)).length)
  const b = useMemo(() => busyVsQuiet(m.lots), [m])
  return (
    <section className="card">
      <header><h2>When you trade</h2><Pills label="Months shown" value={range} onChange={setRange} options={[['1Y', '1 year'], ['2Y', '2 years'], ['All', 'All']]} /></header>
      <div className="figures">
        <p><strong>{Math.min(...per)}</strong><span>Quietest month</span></p><p><strong>{(per.reduce((a, c) => a + c, 0) / per.length).toFixed(1)}</strong><span>Average month</span></p><p><strong>{Math.max(...per)}</strong><span>Busiest month</span></p>
      </div>
      <Activity trades={book.trades} months={months} />
      <p className="foot">{b ? `In your busier months ${pct(b.busy, 0)} of ${b.busyN} buys beat the twin. In quieter months, ${pct(b.quiet, 0)} of ${b.quietN}.` : 'Trade across a few more months to compare busy ones with quiet ones.'}</p>
    </section>
  )
}
