import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { buildLots, simulate, valueAt, type Market } from '../src/lib/engine'
import type { Trade } from '../src/lib/types'

// Reconciles the shipped example against an independent calculation on the real price files.
const read = (p: string) => JSON.parse(readFileSync(new URL('../data/' + p, import.meta.url), 'utf8'))
describe.runIf(existsSync(new URL('../data/example.json', import.meta.url)))('example book on real prices', () => {
  const prices = Object.fromEntries(readdirSync(new URL('../data/prices', import.meta.url)).map((f) => { const p = read('prices/' + encodeURIComponent(f)); return [p.symbol, p] }))
  const mkt: Market = { fund: read('fund.json'), prices }
  const trades: Trade[] = read('example.json').trades
  const { lots, orphans } = buildLots(trades, mkt), s = simulate(lots, [], mkt)!
  it('matches every sell', () => expect(orphans).toEqual([]))
  it('ends with deposits plus profit', () => expect(s.youNow).toBeCloseTo(s.putNow + lots.reduce((a, l) => a + l.pnl, 0), 2))
  it('twin equals each deposit grown by NAV', () => {
    const nav = mkt.fund.d, end = nav.at(-1)![1]
    expect(s.twinNow).toBeCloseTo(s.flows.reduce((a, f) => a + (f.amount * end) / valueAt(nav, f.date)!, 0), 4)
  })
  it('has believable single-day moves in every price file', () => {
    for (const p of Object.values(prices) as any[]) for (let i = 1; i < p.c.length; i++) expect(p.c[i][1] / p.c[i - 1][1], `${p.symbol} ${p.c[i][0]}`).toBeGreaterThan(0.69)
  })
})
