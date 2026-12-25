import { describe, expect, it } from 'vitest'
import { buildLots, simulate, xirr, type Market } from '../src/lib/engine'
import { parseContract, monthlyExpiry } from '../src/lib/contracts'
import { toSheet, toTrades, parseDate } from '../src/lib/import'
// @ts-ignore plain JS
import { applyMissedSplits } from '../server/market.js'
import { fundWindows, recordFor, median } from '../src/lib/next'
import type { Trade } from '../src/lib/types'

// Synthetic round-number market: arithmetic fixtures only, never shipped to the app.
const days = Array.from({ length: 11 }, (_, i) => `2024-01-${String(i + 1).padStart(2, '0')}`)
const mkt = (c: number[], o: Partial<{ splits: [string, number][]; divs: [string, number][] }> = {}): Market => ({
  fund: { code: 'x', name: 'x', origin: '', fetchedAt: 0, d: days.map((d, i) => [d, 100 + i * 10]) },
  prices: { 'A.NS': { symbol: 'A.NS', name: 'A', c: days.map((d, i) => [d, c[i] ?? c[c.length - 1]]), splits: [], divs: [], ...o }, '^NSEI': { symbol: '^NSEI', name: 'n', c: days.map((d) => [d, 21600]), splits: [], divs: [] } },
})
const T = (d: number, side: 'buy' | 'sell', qty: number, price: number, o: Partial<Trade> = {}): Trade => ({ id: `${d}${side}${qty}${price}${o.time}`, date: days[d - 1], side, qty, price, symbol: 'A', segment: 'EQ', ...o })
const run = (t: Trade[], m: Market, w: any[] = []) => { const r = buildLots(t, m); return { ...r, s: simulate(r.lots, w, m)! } }

describe('twin', () => {
  it('puts the same money in on the same day', () => {
    const { s } = run([T(1, 'buy', 10, 100)], mkt([100, 120]))
    expect(s.putNow).toBe(1000); expect(s.youNow).toBe(1200); expect(s.twinNow).toBeCloseTo(2000); expect(s.gap).toBeCloseTo(-800)
  })
  it('does not count reused sale money as a new deposit', () => {
    const { s } = run([T(1, 'buy', 10, 100), T(3, 'sell', 10, 110), T(5, 'buy', 10, 110)], mkt([110]))
    expect(s.putNow).toBe(1000); expect(s.flows).toHaveLength(1)
  })
  it('counts only the shortfall when a new buy costs more than the cash', () => {
    const { s } = run([T(1, 'buy', 10, 100), T(3, 'sell', 10, 90), T(5, 'buy', 10, 100)], mkt([100]))
    expect(s.putNow).toBeCloseTo(1100); expect(s.twinNow).toBeCloseTo(1000 * 2 + 100 * (200 / 140))
  })
  it('sizes same-day round trips by the cash really needed', () => {
    const fo = { symbol: 'NIFTY24JAN21500CE', segment: 'FO' as const }
    const { s } = run([T(2, 'buy', 10, 200, { ...fo, time: '09:20:00' }), T(2, 'sell', 10, 180, { ...fo, time: '09:40:00' }), T(2, 'buy', 10, 200, { ...fo, time: '10:00:00' }), T(2, 'sell', 10, 190, { ...fo, time: '11:00:00' })], mkt([100]))
    expect(s.putNow).toBeCloseTo(2200); expect(s.youNow).toBeCloseTo(1900)
  })
  it('takes withdrawals from both sides', () => {
    const { s } = run([T(1, 'buy', 10, 100), T(3, 'sell', 10, 100)], mkt([100]), [{ id: 'w', date: days[4], amount: 1000 }])
    expect(s.youNow).toBeCloseTo(0); expect(s.twinNow).toBeCloseTo((10 - 1000 / 140) * 200)
  })
  it('carries splits and dividends', () => {
    const m = mkt([50], { splits: [[days[4], 2]], divs: [[days[6], 1]] })
    const { lots, s } = run([T(1, 'buy', 10, 100), T(8, 'sell', 20, 55)], m)
    expect(lots).toHaveLength(1); expect(lots[0].dividends).toBeCloseTo(20); expect(lots[0].pnl).toBeCloseTo(120); expect(s.youNow).toBeCloseTo(1120)
  })
  it('spots a bonus the price source missed', () => {
    // Paid 1,000 when the adjusted close is 200, and no split is listed: one share is five today.
    const { lots } = run([T(1, 'buy', 10, 1010)], mkt([200]))
    expect(lots[0].adjQty).toBe(50); expect(lots[0].pnl).toBeCloseTo(-100)
  })
  it('fixes closes that ignore a listed split', () => {
    expect(applyMissedSplits([['2024-01-01', 300], ['2024-01-02', 303], ['2024-01-03', 202], ['2024-01-04', 201]], [['2024-01-04', 1.5]])).toEqual([['2024-01-01', 200], ['2024-01-02', 202], ['2024-01-03', 202], ['2024-01-04', 201]])
    expect(applyMissedSplits([['2024-01-01', 200], ['2024-01-02', 202], ['2024-01-03', 200]], [['2024-01-03', 1.5]])[0][1]).toBe(200)
  })
  it('matches first in, first out and reports sells with no buy', () => {
    const { lots, orphans } = run([T(1, 'buy', 5, 100), T(2, 'buy', 5, 200), T(3, 'sell', 12, 300)], mkt([100, 200, 300]))
    expect(lots.map((l) => l.pnl).sort((a, b) => a - b)).toEqual([500, 1000]); expect(orphans[0].qty).toBe(2)
  })
  it('settles options left open at expiry', () => {
    const { lots } = run([T(1, 'buy', 50, 40, { symbol: 'NIFTY2410421500CE', segment: 'FO' })], mkt([100]))
    expect(lots[0]).toMatchObject({ close: '2024-01-04', exit: 100, pnl: 3000, settled: true })
  })
  it('uses margin as the money put in for sold options', () => {
    const { lots, s } = run([T(1, 'sell', 50, 100, { symbol: 'NIFTY24JAN21500CE', segment: 'FO' }), T(3, 'buy', 50, 60, { symbol: 'NIFTY24JAN21500CE', segment: 'FO' })], mkt([100]))
    // Without times, a same-symbol sell on an earlier day opens a short.
    expect(lots[0].pnl).toBe(2000); expect(s.putNow).toBeCloseTo(0.15 * 21500 * 50)
  })
  it('gives zero gap when the stock is the index', () => {
    const { s } = run([T(1, 'buy', 10, 100), T(4, 'buy', 3, 130), T(6, 'sell', 5, 150)], mkt(days.map((_, i) => 100 + i * 10)))
    // Only the idle cash separates them.
    expect(s.twinNow - s.youNow).toBeCloseTo(750 * (200 / 150) - 750)
  })
  it('solves a yearly rate', () => expect(xirr([{ date: '2023-01-01', amount: 100 }], 110, '2024-01-01')).toBeCloseTo(0.1, 3))
})
describe('reading files', () => {
  it('reads contract names', () => {
    expect(parseContract('NIFTY24JAN21500CE')).toEqual({ under: 'NIFTY', kind: 'CE', strike: 21500, expiry: '2024-01-25' })
    expect(parseContract('BANKNIFTY24O0951000PE')).toEqual({ under: 'BANKNIFTY', kind: 'PE', strike: 51000, expiry: '2024-10-09' })
    expect(parseContract('RELIANCE24JANFUT')?.kind).toBe('FUT'); expect(parseContract('RELIANCE')).toBeNull(); expect(parseContract('360ONE')).toBeNull()
    expect(monthlyExpiry(2025, 9)).toBe('2025-10-28')
  })
  it('reads a Zerodha tradebook and joins partial fills', () => {
    const { trades } = toTrades(toSheet([['symbol', 'isin', 'trade_date', 'exchange', 'segment', 'series', 'trade_type', 'auction', 'quantity', 'price', 'trade_id', 'order_id', 'order_execution_time'], ['A', 'I', '2024-01-03', 'NSE', 'EQ', 'EQ', 'buy', 'false', '4', '100', '1', '9', '2024-01-03T09:15:00'], ['A', 'I', '2024-01-03', 'NSE', 'EQ', 'EQ', 'buy', 'false', '6', '110', '2', '9', '2024-01-03T09:15:02']]))
    expect(trades).toHaveLength(1); expect(trades[0]).toMatchObject({ qty: 10, price: 106, side: 'buy', time: '09:15:00' })
  })
  it('reads a Groww-style file with a title block and value column', () => {
    const { trades, skipped } = toTrades(toSheet([['Order history'], [], ['Stock name', 'Symbol', 'ISIN', 'Type', 'Quantity', 'Value', 'Exchange', 'Exchange Order Id', 'Execution date and time', 'Order status'], ['A Ltd', 'A', 'I', 'BUY', '10', '1,050.00', 'NSE', '7', '05-02-2024 10:12 AM', 'Executed'], ['A Ltd', 'A', 'I', 'SELL', '10', '1,050.00', 'NSE', '8', '05-02-2024 10:12 AM', 'Cancelled']]))
    expect(trades[0]).toMatchObject({ symbol: 'A', price: 105, date: '2024-02-05' }); expect(skipped).toHaveLength(1)
  })
  it('reads day-first dates', () => { expect(parseDate('05/02/2024')).toBe('2024-02-05'); expect(parseDate('5 Feb 24')).toBe('2024-02-05'); expect(parseDate('31-02-2024')).toBeNull() })
})
describe('next trade', () => {
  it('measures every past stretch of the fund', () => {
    const d = Array.from({ length: 101 }, (_, i) => [new Date(Date.UTC(2024, 0, 1 + i)).toISOString().slice(0, 10), i % 2 ? 110 : 100] as [string, number])
    expect(fundWindows(d, 1)).toMatchObject({ n: 100, up: 0.5 }); expect(fundWindows(d, 2)).toMatchObject({ n: 99, up: 0, mid: 0 }); expect(fundWindows(d, 90)).toBeNull()
  })
  it('sums up your own trades of one kind', () => {
    const { lots } = buildLots([T(1, 'buy', 1, 100), T(3, 'sell', 1, 40), T(5, 'buy', 1, 100), T(9, 'sell', 1, 180)], mkt([100, 100, 40, 40, 100, 100, 100, 100, 180]))
    const r = recordFor(lots, 'EQ', { [`EQ|A|${days[0]}`]: 5 }, 5, days[10])!
    expect(r).toMatchObject({ n: 2, beat: 1, days: 3, sureN: 1, sureBeat: 0 }); expect(r.mid).toBeCloseTo(0.1); expect(r.worst).toBeCloseTo(-0.6); expect(r.buckets.map((b) => b.n)).toEqual([1, 0, 0, 0, 1])
    expect(recordFor(lots, 'FO', {}, 1, days[10])).toBeNull(); expect(median([3, 1, 2])).toBe(2)
  })
})
