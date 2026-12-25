import Papa from 'papaparse'
import type { Segment, Trade } from './types'
import { cleanSymbol, parseContract } from './contracts'

export type Field = 'date' | 'symbol' | 'side' | 'qty' | 'price' | 'value' | 'time' | 'isin' | 'exchange' | 'segment' | 'expiry' | 'charges' | 'order' | 'tradeId' | 'status'
const ALIAS: Record<Field, string[]> = {
  date: ['trade date', 'date', 'execution date and time', 'execution date', 'order date', 'transaction date', 'trade date and time'],
  symbol: ['symbol', 'tradingsymbol', 'trading symbol', 'scrip symbol', 'instrument', 'scrip name', 'scrip', 'stock symbol', 'security', 'security name', 'contract', 'company', 'stock name', 'name'],
  side: ['trade type', 'type', 'side', 'buy/sell', 'buy / sell', 'transaction type', 'b/s', 'action', 'order type'],
  qty: ['quantity', 'qty', 'traded qty', 'trade qty', 'executed quantity', 'filled quantity', 'qty.', 'shares'],
  price: ['price', 'trade price', 'avg price', 'average price', 'avg. price', 'rate', 'traded price', 'price per share', 'avg trade price'],
  value: ['value', 'amount', 'trade value', 'total', 'order value'],
  time: ['order execution time', 'trade time', 'time', 'execution time'],
  isin: ['isin', 'isin code'], exchange: ['exchange', 'exch'], segment: ['segment', 'product segment', 'market segment'],
  expiry: ['expiry date', 'expiry'], charges: ['charges', 'total charges', 'brokerage', 'fees'],
  order: ['order id', 'order no', 'order number', 'exchange order id'], tradeId: ['trade id', 'trade no', 'trade number', 'trade num'], status: ['order status', 'status'],
}
const norm = (s: unknown) => String(s ?? '').toLowerCase().replace(/[_\n]+/g, ' ').replace(/\s+/g, ' ').trim()
export type Mapping = Partial<Record<Field, number>>
export type Cell = string | number | boolean | Date | null | undefined
export interface Sheet { headers: string[]; rows: Cell[][]; mapping: Mapping }

export function detect(headers: string[]): Mapping {
  const h = headers.map(norm), out: Mapping = {}
  for (const f of Object.keys(ALIAS) as Field[]) for (const a of ALIAS[f]) { const i = h.indexOf(a); if (i >= 0) { out[f] = i; break } }
  return out
}
/** Broker files often carry a title block, so look for the row that reads like a header. */
export function toSheet(all: Cell[][]): Sheet {
  let best = 0, score = -1
  all.slice(0, 40).forEach((r, i) => { const s = Object.keys(detect(r.map(String))).length; if (s > score) { best = i; score = s } })
  const headers = (all[best] || []).map((x) => String(x ?? ''))
  return { headers, rows: all.slice(best + 1).filter((r) => r.some((c) => c != null && c !== '')), mapping: detect(headers) }
}
export async function readFile(file: File): Promise<Sheet> {
  if (/\.xls$/i.test(file.name)) throw new Error('Old .xls files are not supported. Open it and save it as .xlsx or .csv.')
  if (/\.xlsx$/i.test(file.name)) {
    const { readSheet } = await import('read-excel-file/browser')
    return toSheet((await readSheet(file)) as Cell[][])
  }
  return toSheet(Papa.parse<string[]>((await file.text()).replace(/^\uFEFF/, ''), { skipEmptyLines: 'greedy' }).data)
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
const p2 = (n: number | string) => String(n).padStart(2, '0')
const real = (y: number, m: number, d: number) => { const x = new Date(Date.UTC(y, m - 1, d)); return x.getUTCMonth() === m - 1 && x.getUTCDate() === d && y > 1990 && y < 2100 ? `${y}-${p2(m)}-${p2(d)}` : null }
/** Indian files are day first; 2024-01-31 and 31 Jan 2024 also work. */
export function parseDate(v: Cell): string | null {
  if (v instanceof Date) return isNaN(+v) ? null : v.toISOString().slice(0, 10)
  const s = String(v ?? '').trim()
  let r = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/)
  if (r) return real(+r[1], +r[2], +r[3])
  r = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/)
  if (r) return real(+r[3] < 100 ? 2000 + +r[3] : +r[3], +r[2], +r[1])
  r = s.match(/^(\d{1,2})[\s-]([A-Za-z]{3})[a-z]*[\s,-]+(\d{2,4})/)
  if (r) return real(+r[3] < 100 ? 2000 + +r[3] : +r[3], MONTHS.indexOf(r[2].toLowerCase()) + 1, +r[1])
  return null
}
export function parseTime(v: Cell): string | undefined {
  if (v instanceof Date) { const t = v.toISOString().slice(11, 19); return t === '00:00:00' ? undefined : t }
  const r = String(v ?? '').match(/(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(am|pm)?/i)
  if (!r) return undefined
  let h = +r[1]
  if (r[4]) h = (h % 12) + (/pm/i.test(r[4]) ? 12 : 0)
  return `${p2(h)}:${r[2]}:${r[3] || '00'}`
}
const num = (v: Cell) => (typeof v === 'number' ? v : Number(String(v ?? '').replace(/[₹,\s]/g, '') || NaN))

export interface Parsed { trades: Trade[]; skipped: { row: number; why: string }[] }
export function toTrades(sheet: Sheet, mapping = sheet.mapping): Parsed {
  const skipped: Parsed['skipped'] = [], raw: (Trade & { order?: string })[] = []
  const at = (r: Cell[], f: Field) => (mapping[f] == null ? undefined : r[mapping[f]!])
  sheet.rows.forEach((r, i) => {
    const no = (why: string) => skipped.push({ row: i + 1, why })
    const status = norm(at(r, 'status'))
    if (status && !/execut|complete|traded|filled|success/.test(status)) return no(`Order was ${status}`)
    const date = parseDate(at(r, 'date'))
    if (!date) return no('No readable date')
    const symbol = cleanSymbol(String(at(r, 'symbol') ?? ''))
    if (!symbol) return no('No symbol')
    const s = norm(at(r, 'side'))
    const side = /^b/.test(s) ? 'buy' : /^s/.test(s) ? 'sell' : null
    if (!side) return no('Not a buy or a sell')
    const qty = Math.abs(num(at(r, 'qty')))
    let price = num(at(r, 'price'))
    if (!(price >= 0) && qty > 0) price = Math.abs(num(at(r, 'value'))) / qty
    if (!(qty > 0) || !(price >= 0)) return no('No readable quantity or price')
    const expiry = parseDate(at(r, 'expiry')) || undefined
    const seg = norm(at(r, 'segment'))
    const segment: Segment = /^(fo|f&o|nfo|bfo|derivative)/.test(seg) || (!!parseContract(symbol) && !/^eq/.test(seg)) ? 'FO' : /ipo/.test(seg) ? 'IPO' : 'EQ'
    const charges = num(at(r, 'charges'))
    const order = String(at(r, 'order') ?? '') || undefined
    raw.push({ id: String(at(r, 'tradeId') ?? ''), date, time: parseTime(at(r, 'time')) || parseTime(at(r, 'date')), symbol, isin: String(at(r, 'isin') ?? '') || undefined, exchange: /bse/i.test(String(at(r, 'exchange') ?? '')) ? 'BSE' : 'NSE', side, qty, price, segment, expiry, charges: charges > 0 ? charges : undefined, order })
  })
  // One order can fill in many pieces. Join them so a decision counts once.
  const m = new Map<string, Trade>()
  const seen = new Map<string, number>()
  for (const { order, ...t } of raw) {
    let k = `${t.date}|${t.symbol}|${t.side}|${order ? 'o' + order : `${t.time || ''}|${t.qty}|${t.price}|${t.id}`}`
    if (!order) { const c = seen.get(k) || 0; seen.set(k, c + 1); if (c) k += '#' + c }
    const e = m.get(k)
    if (e) { e.price = (e.price * e.qty + t.price * t.qty) / (e.qty + t.qty); e.qty += t.qty; if (t.charges) e.charges = (e.charges || 0) + t.charges } else m.set(k, { ...t, id: k })
  }
  return { trades: [...m.values()].sort((a, b) => (a.date < b.date ? -1 : 1)), skipped }
}
