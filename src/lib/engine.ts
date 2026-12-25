import type { Fund, Lot, Orphan, Price, Trade, Withdrawal } from './types'
import { parseContract, ticker } from './contracts'

export interface Market { fund: Fund; prices: Record<string, Price | null> }
const EPS = 1e-6
const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)

/** Index of the first entry on or after `date`; the last entry when the date is newer than the data. */
export function onOrAfter(d: [string, number][], date: string): number {
  let lo = 0, hi = d.length - 1
  while (lo < hi) { const m = (lo + hi) >> 1; if (d[m][0] < date) lo = m + 1; else hi = m }
  return lo
}
/** Last value on or before `date`. */
export function valueAt(d: [string, number][], date: string): number | null {
  if (!d.length || d[0][0] > date) return null
  let lo = 0, hi = d.length - 1
  while (lo < hi) { const m = (lo + hi + 1) >> 1; if (d[m][0] <= date) lo = m; else hi = m - 1 }
  return d[lo][1]
}
export const splitAfter = (p: Price | null | undefined, date: string) => (p?.splits || []).reduce((k, [d, r]) => (d > date ? k * r : k), 1)

const FACTORS = [1.5, 2, 2.5, 3, 4, 5, 6, 8, 10, 11, 15, 20, 25, 50, 100]
/**
 * How many of today's shares one share on this date became. Starts from the listed splits, then checks the
 * price paid against that day's close: a gap of five times means a bonus the price source did not list.
 */
export function shareFactor(p: Price | null | undefined, date: string, paid?: number): number {
  const base = splitAfter(p, date)
  const close = p && valueAt(p.c, date)
  if (!paid || !close) return base
  const r = Math.log(paid / (close * base))
  if (Math.abs(r) < 0.3) return base
  const f = FACTORS.reduce((a, b) => (Math.abs(Math.log(b) - Math.abs(r)) < Math.abs(Math.log(a) - Math.abs(r)) ? b : a))
  return Math.abs(Math.log(f) - Math.abs(r)) < 0.19 ? base * (r > 0 ? f : 1 / f) : base
}

/** Yahoo tickers needed to value a set of trades. */
export function tickersFor(trades: Trade[]): string[] {
  const out = new Set<string>()
  for (const t of trades) {
    const c = t.segment === 'FO' ? parseContract(t.symbol, t.expiry) : null
    if (c) out.add(ticker(c.under)); else if (t.segment !== 'FO') out.add(ticker(t.symbol, t.exchange))
  }
  return [...out]
}

/** First-in first-out matching. Quantities are carried in today's share count so splits and bonuses line up. */
export function buildLots(trades: Trade[], mkt: Market, marginPct = 15): { lots: Lot[]; orphans: Orphan[] } {
  const nav = mkt.fund.d, today = nav[nav.length - 1][0]
  const lots: Lot[] = [], orphans: Orphan[] = []
  const groups = new Map<string, Trade[]>()
  for (const t of trades) {
    const k = (t.segment === 'FO' ? 'FO|' : 'CASH|') + (t.segment === 'FO' ? t.symbol + '|' + (t.expiry || '') : ticker(t.symbol, t.exchange).replace(/\.BO$/, '.NS'))
    groups.get(k)?.push(t) ?? groups.set(k, [t])
  }
  const twin = (put: number, a: string, b: string) => put * (nav[onOrAfter(nav, b)][1] / nav[onOrAfter(nav, a)][1] - 1)

  for (const g of groups.values()) {
    if (g[0].segment === 'FO') {
      const timed = g.every((t) => t.time)
      g.sort((a, b) => cmp(a.date, b.date) || (timed ? cmp(a.time!, b.time!) : a.side === b.side ? 0 : a.side === 'buy' ? -1 : 1))
      const c = parseContract(g[0].symbol, g[0].expiry)
      const open: { t: Trade; left: number }[] = []
      const add = (o: Trade, qty: number, exit: number, close?: string, closeTime?: string, settled?: boolean) => {
        const short = o.side === 'sell', margin = short || c?.kind === 'FUT'
        const put = margin ? (marginPct / 100) * (c?.strike || o.price) * qty : o.price * qty
        const fees = (o.charges || 0) * (qty / o.qty)
        const pnl = (exit - o.price) * qty * (short ? -1 : 1) - fees
        const tw = twin(put, o.date, close || today)
        lots.push({ key: `FO|${o.symbol}|${o.date}`, symbol: o.symbol, name: o.symbol, segment: 'FO', open: o.date, openTime: o.time, close, closeTime, qty, entry: o.price, exit, put, back: put + pnl, dividends: 0, pnl, twinPnl: tw, gap: pnl - tw, adjQty: qty, short, settled })
      }
      for (const t of g) {
        let q = t.qty
        while (q > EPS && open.length && open[0].t.side !== t.side) {
          const o = open[0], m = Math.min(q, o.left)
          add(o.t, m, t.price, t.date, t.time)
          o.left -= m; q -= m
          if (o.left < EPS) open.shift()
        }
        if (q > EPS) open.push({ t, left: q })
      }
      for (const o of open) {
        if (c && c.expiry <= today) {
          // Never closed in the file: settle against the underlying's close on expiry day.
          const u = valueAt(mkt.prices[ticker(c.under)]?.c || [], c.expiry)
          const v = u == null ? o.t.price : c.kind === 'FUT' ? u : Math.max(0, c.kind === 'CE' ? u - c.strike : c.strike - u)
          add(o.t, o.left, v, c.expiry, '15:30:00', true)
          if (u == null) lots[lots.length - 1].unpriced = true
        } else add(o.t, o.left, o.t.price)
      }
      continue
    }
    g.sort((a, b) => cmp(a.date, b.date) || (a.side === b.side ? cmp(a.time || '', b.time || '') : a.side === 'buy' ? -1 : 1))
    const px = ticker(g[0].symbol, g[0].exchange), p = mkt.prices[px]
    const open: { t: Trade; left: number; k: number }[] = []
    const add = (o: { t: Trade; k: number }, adj: number, sell?: Trade, sellK = 1) => {
      const part = adj / (o.t.qty * o.k)
      const put = o.t.price * o.t.qty * part + (o.t.charges || 0) * part
      const lastPx = p?.c.length ? p.c[p.c.length - 1] : null
      const priced = !!lastPx && lastPx[0] >= o.t.date
      const now = sell ? sell.price / sellK : priced ? lastPx![1] : o.t.price / o.k
      const back = adj * now - (sell?.charges ? sell.charges * (adj / (sell.qty * sellK)) : 0)
      const end = sell?.date || today
      const dividends = (p?.divs || []).reduce((s, [d, a]) => (d > o.t.date && d <= end ? s + a * adj : s), 0)
      const pnl = back + dividends - put
      const tw = twin(put, o.t.date, end)
      lots.push({ key: `${o.t.segment}|${o.t.symbol}|${o.t.date}`, symbol: o.t.symbol, name: p?.name || o.t.symbol, segment: o.t.segment, open: o.t.date, openTime: o.t.time, close: sell?.date, closeTime: sell?.time, qty: adj / o.k, entry: o.t.price, exit: sell ? sell.price : now, put, back, dividends, pnl, twinPnl: tw, gap: pnl - tw, adjQty: adj, px, unpriced: !sell && !priced })
    }
    for (const t of g) {
      const k = shareFactor(p, t.date, t.price)
      if (t.side === 'buy') { open.push({ t, left: t.qty * k, k }); continue }
      let q = t.qty * k
      while (q > EPS && open.length) {
        const o = open[0], m = Math.min(q, o.left)
        add(o, m, t, k); o.left -= m; q -= m
        if (o.left < EPS) open.shift()
      }
      if (q > EPS) orphans.push({ tradeId: t.id, symbol: t.symbol, date: t.date, qty: Math.round((q / k) * 1e4) / 1e4, price: t.price })
    }
    for (const o of open) add(o, o.left)
  }
  lots.sort((a, b) => cmp(b.open, a.open) || cmp(a.symbol, b.symbol))
  return { lots, orphans }
}

export interface Sim {
  days: string[]; you: number[]; twin: number[]; put: number[]
  flows: { date: string; amount: number }[]
  youNow: number; twinNow: number; putNow: number; gap: number
  youRate: number | null; twinRate: number | null
  risk: { youVol: number; twinVol: number; youDrop: number; twinDrop: number } | null
}

/**
 * Two accounts, same deposits. Your account holds the lots plus cash from sales; a deposit happens only
 * when that cash cannot cover the next purchase. The twin puts each deposit into the fund that day and
 * sells only when you record a withdrawal.
 */
export function simulate(lots: Lot[], withdrawals: Withdrawal[], mkt: Market): Sim | null {
  if (!lots.length) return null
  const nav = mkt.fund.d, n = nav.length
  type Ev = { i: number; t: string; amt: number; out?: boolean }
  const ev: Ev[] = []
  const first = Math.min(...lots.map((l) => onOrAfter(nav, l.open)))
  const len = n - first
  const hold = new Float64Array(len)
  const series = new Map<string, Float64Array>()
  const aligned = (px: string) => {
    let a = series.get(px)
    if (a) return a
    a = new Float64Array(len)
    const c = mkt.prices[px]?.c || []
    let j = 0, v = 0
    for (let i = 0; i < len; i++) { const d = nav[first + i][0]; while (j < c.length && c[j][0] <= d) v = c[j++][1]; a[i] = v }
    series.set(px, a)
    return a
  }
  for (const l of lots) {
    const o = onOrAfter(nav, l.open) - first
    const timed = !!(l.openTime && (!l.close || l.closeTime))
    const ot = timed ? l.openTime! : '12'
    ev.push({ i: o, t: ot, amt: -l.put })
    let c = len
    if (l.close) {
      c = onOrAfter(nav, l.close) - first
      const same = l.close === l.open || c === o
      const ct = timed ? l.closeTime! : same ? '23' : '00'
      ev.push({ i: c, t: same && ct <= ot ? ot + '~' : ct, amt: l.back })
    }
    if (l.segment === 'FO' || l.unpriced) { for (let i = o; i < c; i++) hold[i] += l.put; continue }
    const a = aligned(l.px!)
    // Before a listing there is no price yet, so the money is carried at cost.
    const seen = mkt.prices[l.px!]?.c[0]?.[0] ?? '9999'
    for (let i = o; i < c; i++) hold[i] += a[i] > 0 && nav[first + i][0] >= seen ? a[i] * l.adjQty : l.put
    if (l.dividends) for (const [d, x] of mkt.prices[l.px!]!.divs) if (d > l.open && d <= (l.close || nav[n - 1][0])) ev.push({ i: onOrAfter(nav, d) - first, t: '00', amt: x * l.adjQty })
  }
  for (const w of withdrawals) if (w.date >= lots.reduce((m, l) => (l.open < m ? l.open : m), '9999')) ev.push({ i: onOrAfter(nav, w.date) - first, t: '~~', amt: -w.amount, out: true })
  ev.sort((a, b) => a.i - b.i || cmp(a.t, b.t))

  const days: string[] = [], you: number[] = [], twin: number[] = [], put: number[] = [], net: number[] = []
  const flows: Sim['flows'] = []
  let pool = 0, units = 0, paid = 0, k = 0
  for (let i = 0; i < len; i++) {
    const v = nav[first + i][1]
    let f = 0
    for (; k < ev.length && ev[k].i === i; k++) {
      const e = ev[k]
      if (e.out) {
        // You can only take out cash that is there; the twin takes out the same rupees.
        const w = Math.min(-e.amt, Math.max(0, pool), units * v)
        pool -= w; units -= w / v; f -= w
        continue
      }
      pool += e.amt
      if (pool < 0) { units += -pool / v; f += -pool; pool = 0 }
    }
    paid += f
    if (Math.abs(f) > EPS) flows.push({ date: nav[first + i][0], amount: f })
    days.push(nav[first + i][0]); you.push(pool + hold[i]); twin.push(units * v); put.push(paid); net.push(f)
  }
  const last = len - 1, end = days[last]
  const span = (Date.parse(end) - Date.parse(days[0])) / 864e5
  return {
    days, you, twin, put, flows, youNow: you[last], twinNow: twin[last], putNow: paid, gap: you[last] - twin[last],
    youRate: span >= 180 ? xirr(flows, you[last], end) : null, twinRate: span >= 180 ? xirr(flows, twin[last], end) : null,
    risk: len > 30 ? risk(you, twin, net) : null,
  }
}

function risk(you: number[], twin: number[], net: number[]) {
  const run = (v: number[]) => {
    let idx = 1, peak = 1, drop = 0
    const r: number[] = []
    for (let i = 1; i < v.length; i++) {
      // Deposits are treated as arriving before the day's move, withdrawals after it.
      const base = v[i - 1] + Math.max(0, net[i]), end = v[i] - Math.min(0, net[i])
      if (base < 1) continue
      const x = end / base - 1
      r.push(x); idx *= 1 + x; peak = Math.max(peak, idx); drop = Math.max(drop, 1 - idx / peak)
    }
    const m = r.reduce((a, b) => a + b, 0) / (r.length || 1)
    return { vol: Math.sqrt(r.reduce((a, b) => a + (b - m) ** 2, 0) / Math.max(1, r.length - 1)) * Math.sqrt(252), drop: Math.min(1, drop) }
  }
  const a = run(you), b = run(twin)
  return { youVol: a.vol, twinVol: b.vol, youDrop: a.drop, twinDrop: b.drop }
}

/** Yearly rate that turns the deposits into the final value. */
export function xirr(flows: { date: string; amount: number }[], final: number, end: string): number | null {
  if (!flows.length) return null
  const e = Date.parse(end)
  const f = (r: number) => flows.reduce((s, x) => s + x.amount * (1 + r) ** ((e - Date.parse(x.date)) / 31557600000), -final)
  let lo = -0.9999, hi = 10
  if (f(lo) > 0 || f(hi) < 0) return null
  for (let i = 0; i < 100; i++) { const m = (lo + hi) / 2; if (f(m) < 0) lo = m; else hi = m }
  return (lo + hi) / 2
}

/** A buying decision: all lots of one symbol opened on one day. */
export interface Decision { key: string; symbol: string; name: string; segment: Lot['segment']; open: string; put: number; pnl: number; twinPnl: number; gap: number }
export function decisions(lots: Lot[]): Decision[] {
  const m = new Map<string, Decision>()
  for (const l of lots) {
    const d = m.get(l.key) || { key: l.key, symbol: l.symbol, name: l.name, segment: l.segment, open: l.open, put: 0, pnl: 0, twinPnl: 0, gap: 0 }
    d.put += l.put; d.pnl += l.pnl; d.twinPnl += l.twinPnl; d.gap += l.gap
    m.set(l.key, d)
  }
  return [...m.values()]
}
export function bySymbol(lots: Lot[]) {
  const m = new Map<string, { symbol: string; name: string; gap: number; put: number }>()
  for (const l of lots) {
    const k = l.segment === 'FO' ? parseContract(l.symbol)?.under + ' F&O' : l.symbol
    const s = m.get(k) || { symbol: k, name: l.segment === 'FO' ? k : l.name, gap: 0, put: 0 }
    s.gap += l.gap; s.put += l.put
    m.set(k, s)
  }
  return [...m.values()].sort((a, b) => b.gap - a.gap)
}
/** Do your busy months do better or worse than your quiet ones? */
export function busyVsQuiet(lots: Lot[]) {
  const m = new Map<string, Decision[]>()
  for (const d of decisions(lots)) { const k = d.open.slice(0, 7); m.get(k)?.push(d) ?? m.set(k, [d]) }
  const months = [...m.values()].sort((a, b) => a.length - b.length)
  if (months.length < 4) return null
  const median = months[months.length >> 1].length
  const busy = months.filter((x) => x.length > median).flat(), quiet = months.filter((x) => x.length <= median).flat()
  if (busy.length < 5 || quiet.length < 5) return null
  const rate = (x: Decision[]) => x.filter((d) => d.gap > 0).length / x.length
  return { busy: rate(busy), quiet: rate(quiet), busyN: busy.length, quietN: quiet.length, median }
}
