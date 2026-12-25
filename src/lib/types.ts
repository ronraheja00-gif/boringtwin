export type Segment = 'EQ' | 'FO' | 'IPO'
export type Side = 'buy' | 'sell'
export interface Trade {
  id: string; date: string; time?: string; symbol: string; isin?: string; exchange?: 'NSE' | 'BSE'
  side: Side; qty: number; price: number; segment: Segment; expiry?: string; charges?: number
}
export interface Withdrawal { id: string; date: string; amount: number }
export interface Fund { code: string; name: string; d: [string, number][]; origin: string; fetchedAt: number }
export interface Price { symbol: string; name: string; c: [string, number][]; splits: [string, number][]; divs: [string, number][]; origin?: string }
export interface Guess { per100: number; sure: number; at: string }
export interface Plan { id: string; date: string; kind: Segment; symbol: string; amount: number; sure: number; why: string; did?: 'bought' | 'skipped' }
export interface Book {
  plans?: Plan[]
  trades: Trade[]; withdrawals: Withdrawal[]; ratings: Record<string, number>
  guess: Guess | null; guessSkipped?: boolean; marginPct: number; example?: { title: string; note: string } | null
}
export interface Ipo { name: string; symbol: string; price: number; close: string; listed: string; lot: number; source: string }

/** One purchase matched to one exit (or still open). Everything downstream is built from lots. */
export interface Lot {
  key: string; symbol: string; name: string; segment: Segment
  open: string; openTime?: string; close?: string; closeTime?: string
  qty: number; entry: number; exit: number
  /** Cash the position tied up: cost for shares and bought options, margin for futures and sold options. */
  put: number
  /** Cash returned on close, or value today when open. */
  back: number
  dividends: number; pnl: number; twinPnl: number; gap: number
  adjQty: number; px?: string; short?: boolean; settled?: boolean; unpriced?: boolean
}
export interface Orphan { tradeId: string; symbol: string; date: string; qty: number; price: number }
