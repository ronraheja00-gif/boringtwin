// Market data: AMFI NAVs through mfapi.in, share prices through Yahoo Finance.
// Order of preference: fresh cache, live source, stale cache, snapshot shipped in /data.
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const CACHE = path.join(ROOT, '.cache')
const DATA = path.join(ROOT, 'data')
const HOUR = 3600e3
export const FUND_CODE = process.env.FUND_CODE || '120716'
const SYMBOL = /^[\^A-Z0-9][A-Z0-9&_.-]{0,30}$/
const UA = 'Mozilla/5.0 (compatible; market-data-client/1.0)'

const fileName = (s) => encodeURIComponent(s) + '.json'
const readJson = async (p) => { try { return JSON.parse(await readFile(p, 'utf8')) } catch { return null } }
const save = async (key, value) => {
  try { await mkdir(CACHE, { recursive: true }); await writeFile(path.join(CACHE, fileName(key)), JSON.stringify(value)) } catch { /* read-only disk: serve without caching */ }
}
export class HttpError extends Error { constructor(status, message) { super(message); this.status = status } }

async function getJson(url) {
  const r = await fetch(url, { headers: { 'user-agent': UA, accept: 'application/json' }, signal: AbortSignal.timeout(9000) })
  if (!r.ok) throw new HttpError(r.status === 404 ? 404 : 502, `Source answered ${r.status}`)
  return r.json()
}

const inflight = new Map()
async function cached(key, ttl, snapshotPath, load) {
  const hit = await readJson(path.join(CACHE, fileName(key)))
  if (hit && Date.now() - hit.fetchedAt < ttl) return { ...hit, origin: 'live' }
  if (inflight.has(key)) return inflight.get(key)
  const job = (async () => {
    try {
      const v = { ...(await load()), fetchedAt: Date.now() }
      await save(key, v)
      return { ...v, origin: 'live' }
    } catch (e) {
      const old = hit || (snapshotPath && await readJson(snapshotPath))
      if (old) return { ...old, origin: 'saved' }
      throw e instanceof HttpError ? e : new HttpError(502, 'The price source could not be reached')
    }
  })().finally(() => inflight.delete(key))
  inflight.set(key, job)
  return job
}

export function parseFund(j) {
  const d = (j.data || [])
    .map((r) => [r.date.split('-').reverse().join('-'), Number(r.nav)])
    .filter((r) => /^\d{4}-\d\d-\d\d$/.test(r[0]) && r[1] > 0)
    .sort((a, b) => (a[0] < b[0] ? -1 : 1))
  if (!d.length) throw new HttpError(502, 'The fund source returned no NAVs')
  return { code: String(j.meta.scheme_code), name: j.meta.scheme_name, d }
}
export const getFund = () => cached('fund-' + FUND_CODE, 3 * HOUR, path.join(DATA, 'fund.json'),
  async () => parseFund(await getJson(`https://api.mfapi.in/mf/${FUND_CODE}`)))

const istDate = (s) => new Date((s + 19800) * 1000).toISOString().slice(0, 10)
/**
 * Closes should already be split-adjusted, but now and then the source adjusts only the most recent part
 * of the history. That shows up as a one-day drop of exactly the split ratio, on or before the split date.
 */
export function applyMissedSplits(c, splits) {
  for (const [d, ratio] of splits) {
    const want = Math.log(ratio)
    if (Math.abs(want) < 0.18) continue
    const from = new Date(Date.parse(d) - 400 * 864e5).toISOString().slice(0, 10)
    let cut = -1, miss = 0.06
    for (let i = 1; i < c.length && c[i - 1][0] < d; i++) {
      if (c[i][0] < from) continue
      const off = Math.abs(Math.log(c[i - 1][1] / c[i][1]) - want)
      if (off < miss) { miss = off; cut = i }
    }
    for (let k = 0; k < cut; k++) c[k] = [c[k][0], Math.round((c[k][1] / ratio) * 10000) / 10000]
  }
  return c
}
export function parseChart(j, symbol) {
  const r = j?.chart?.result?.[0]
  if (!r?.timestamp) throw new HttpError(404, `No prices found for ${symbol}`)
  const close = r.indicators.quote[0].close
  const byDay = new Map()
  r.timestamp.forEach((t, i) => { if (close[i] > 0) byDay.set(istDate(t), Math.round(close[i] * 10000) / 10000) })
  const ev = (o, f) => Object.values(o || {}).map((e) => [istDate(e.date), f(e)]).filter((e) => e[1] > 0).sort((a, b) => (a[0] < b[0] ? -1 : 1))
  const splits = ev(r.events?.splits, (e) => e.numerator / e.denominator)
  return {
    symbol, name: r.meta.longName || r.meta.shortName || symbol,
    c: applyMissedSplits([...byDay], splits),
    splits,
    divs: ev(r.events?.dividends, (e) => e.amount),
  }
}
export function getPrice(symbol) {
  if (!SYMBOL.test(symbol)) throw new HttpError(400, 'That is not a valid symbol')
  return cached('px-' + symbol, 3 * HOUR, path.join(DATA, 'prices', fileName(symbol)), async () => {
    const q = `period1=1325376000&period2=${Math.floor(Date.now() / 1000)}&interval=1d&events=div%2Csplits`
    return parseChart(await getJson(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?${q}`), symbol)
  })
}

export async function search(q) {
  q = String(q || '').trim().slice(0, 40)
  if (q.length < 2) return []
  const j = await getJson(`https://query1.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(q)}&quotesCount=12&newsCount=0`)
  return (j.quotes || []).filter((x) => /\.(NS|BO)$/.test(x.symbol || '') && x.quoteType === 'EQUITY')
    .map((x) => ({ symbol: x.symbol, name: x.longname || x.shortname || x.symbol }))
}
export const dataFile = (name) => readJson(path.join(DATA, name))
