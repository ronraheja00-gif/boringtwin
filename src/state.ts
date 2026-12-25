import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Book, Fund, Ipo, Price } from './lib/types'
import { buildLots, bySymbol, decisions, simulate, tickersFor, type Market } from './lib/engine'
import { ticker } from './lib/contracts'

const KEY = 'boring-twin:v1'
export const EMPTY: Book = { trades: [], withdrawals: [], ratings: {}, guess: null, guessSkipped: false, plans: [], marginPct: 15, example: null }
export const validBook = (b: any): b is Book => !!b && Array.isArray(b.trades) && b.trades.every((t: any) => t && typeof t.symbol === 'string' && /^\d{4}-\d\d-\d\d$/.test(t.date) && t.qty > 0 && t.price >= 0 && (t.side === 'buy' || t.side === 'sell') && ['EQ', 'FO', 'IPO'].includes(t.segment)) && (!b.withdrawals || (Array.isArray(b.withdrawals) && b.withdrawals.every((w: any) => w && /^\d{4}-\d\d-\d\d$/.test(w.date) && w.amount > 0))) && (!b.plans || (Array.isArray(b.plans) && b.plans.every((p: any) => p && typeof p.symbol === 'string' && /^\d{4}-\d\d-\d\d$/.test(p.date) && p.amount > 0 && p.sure >= 1 && p.sure <= 5 && ['EQ', 'FO', 'IPO'].includes(p.kind))))
function load(): Book {
  try { const b = JSON.parse(localStorage.getItem(KEY) || 'null'); if (validBook(b)) return { ...EMPTY, ...b } } catch { /* unreadable: start clean */ }
  return EMPTY
}
export function useBook() {
  const [book, set] = useState<Book>(load)
  const [saveError, setSaveError] = useState(false)
  useEffect(() => { try { localStorage.setItem(KEY, JSON.stringify(book)); setSaveError(false) } catch { setSaveError(true) } }, [book])
  const update = useCallback((p: Partial<Book> | ((b: Book) => Partial<Book>)) => set((b) => ({ ...b, ...(typeof p === 'function' ? p(b) : p) })), [])
  return { book, update, saveError }
}

/** Built with `npm run preview-build`: saved prices beside the page, no server, no downloads. */
export const PREVIEW = import.meta.env.MODE === 'preview'
let saved: Promise<Record<string, unknown>> | undefined
export async function api<T>(url: string): Promise<T> {
  if (PREVIEW) {
    saved ??= fetch('./saved.json').then((r) => r.json())
    const all = await saved
    if (url in all) return all[url] as T
    if (url.startsWith('/api/search')) return [] as T
    throw Object.assign(new Error('This preview only has saved prices. Run the app for every NSE and BSE share.'), { status: 502 })
  }
  const r = await fetch(url)
  const j = await r.json().catch(() => null)
  if (!r.ok) throw Object.assign(new Error(j?.error || 'The server did not answer'), { status: r.status })
  return j
}

export function useMarket(book: Book, wantIpos: boolean) {
  const [fund, setFund] = useState<Fund | null>(null)
  const [ipos, setIpos] = useState<Ipo[]>([])
  const [prices, setPrices] = useState<Record<string, Price | null>>({})
  const [error, setError] = useState<string | null>(null)
  const [failed, setFailed] = useState<string[]>([])
  const [attempt, setAttempt] = useState(0)
  const asked = useRef(new Set<string>())
  const [pending, setPending] = useState(0)

  useEffect(() => {
    setError(null)
    api<Fund>('/api/fund').then(setFund).catch((e) => setError(e.message))
    api<Ipo[]>('/api/ipos').then(setIpos).catch(() => {})
  }, [attempt])

  const need = useMemo(() => {
    const s = new Set(tickersFor(book.trades))
    for (const p of book.plans || []) if (p.kind === 'EQ') s.add(ticker(p.symbol))
    if (wantIpos) ipos.forEach((i) => s.add(ticker(i.symbol)))
    return [...s].sort()
  }, [book.trades, book.plans, wantIpos, ipos])

  useEffect(() => {
    const todo = need.filter((t) => !asked.current.has(t))
    if (!todo.length) return
    todo.forEach((t) => asked.current.add(t))
    setPending((p) => p + todo.length)
    const queue = [...todo]
    const got: Record<string, Price | null> = {}, bad: string[] = []
    const worker = async () => {
      for (let t = queue.shift(); t; t = queue.shift()) {
        try { got[t] = await api<Price>('/api/price?symbol=' + encodeURIComponent(t)) } catch (e: any) { got[t] = null; if (e.status !== 404) bad.push(t) }
      }
    }
    Promise.all(Array.from({ length: 6 }, worker)).then(() => {
      setPrices((p) => ({ ...p, ...got }))
      setFailed((f) => [...f.filter((x) => !todo.includes(x)), ...bad])
      setPending((p) => p - todo.length)
    })
  }, [need, attempt])

  const retry = useCallback(() => { failed.forEach((t) => asked.current.delete(t)); setAttempt((a) => a + 1) }, [failed])
  const tradeTickers = useMemo(() => tickersFor(book.trades), [book.trades])
  const ready = !!fund && tradeTickers.every((t) => t in prices)
  const market = useMemo<Market | null>(() => (fund ? { fund, prices } : null), [fund, prices])
  return { market, fund, ipos, prices, ready, pending, error, failed, retry }
}

export function analyse(book: Book, market: Market) {
  const { lots, orphans } = buildLots(book.trades, market, book.marginPct)
  const total = simulate(lots, book.withdrawals, market)
  const part = (s: string) => { const l = lots.filter((x) => x.segment === s); return { lots: l, sim: simulate(l, [], market) } }
  const symbols = bySymbol(lots)
  const all = decisions(lots)
  const best = all.reduce<(typeof all)[number] | null>((a, d) => (!a || d.gap > a.gap ? d : a), null)
  const rest = best ? lots.filter((l) => l.key !== best.key) : []
  const withoutBest = best && best.gap > 0 && rest.length ? { best, sim: simulate(rest, book.withdrawals, market)! } : null
  return { lots, orphans, total, fo: part('FO'), ipo: part('IPO'), symbols, decisions: all, withoutBest }
}
export type Model = ReturnType<typeof analyse>
