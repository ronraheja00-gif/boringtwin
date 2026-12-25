// The example book follows three fixed rules, so nobody picks the outcome. Every price is a real traded price.
//   IPOs    one retail lot of every issue in data/ipos.json, held
//   Shares  each quarter, Rs 50,000 in the previous quarter's best performer from UNIVERSE, sold at quarter end
//   F&O     each month, one lot of the at-the-money Nifty call for that month's expiry, sold a trading day before expiry
import { execFile } from 'node:child_process'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { promisify } from 'node:util'
const run = promisify(execFile)
export const UNIVERSE = ['RELIANCE', 'TCS', 'HDFCBANK', 'ICICIBANK', 'INFY', 'ITC', 'SBIN', 'BHARTIARTL', 'LT', 'HINDUNILVR', 'AXISBANK', 'KOTAKBANK', 'BAJFINANCE', 'MARUTI', 'SUNPHARMA', 'TITAN', 'ASIANPAINT', 'NTPC', 'ONGC', 'COALINDIA', 'TATASTEEL', 'JSWSTEEL', 'HINDALCO', 'ADANIENT', 'ADANIPORTS', 'WIPRO', 'HCLTECH', 'M&M', 'CIPLA', 'TRENT']
const TMP = new URL('../.cache/bhavcopy/', import.meta.url)
const at = (p, date) => { const x = p.c.filter((c) => c[0] <= date).at(-1); return x && x[1] }

async function bhavcopy(date) {
  const f = new URL(date + '.csv', TMP)
  try { return parse(await readFile(f, 'utf8')) } catch { /* not downloaded yet */ }
  const r = await fetch(`https://archives.nseindia.com/content/fo/BhavCopy_NSE_FO_0_0_0_${date.replaceAll('-', '')}_F_0000.csv.zip`, { headers: { 'user-agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(40000) })
  if (!r.ok) return null
  await mkdir(TMP, { recursive: true })
  const zip = new URL(date + '.zip', TMP)
  await writeFile(zip, Buffer.from(await r.arrayBuffer()))
  const { stdout } = await run('unzip', ['-p', zip.pathname], { maxBuffer: 1 << 28 })
  const lines = stdout.split('\n'), keep = [lines[0], ...lines.filter((l) => l.includes(',NIFTY,'))].join('\n')
  await writeFile(f, keep)
  return parse(keep)
}
/** Official NSE closing prices for shares, exactly as traded that day. */
async function cash(date) {
  const f = new URL('cash-' + date + '.json', TMP)
  try { return JSON.parse(await readFile(f, 'utf8')) } catch { /* not downloaded yet */ }
  const [y, m, d] = date.split('-')
  const r = await fetch(`https://archives.nseindia.com/products/content/sec_bhavdata_full_${d}${m}${y}.csv`, { headers: { 'user-agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(40000) })
  if (!r.ok) throw new Error(`No NSE closing prices for ${date}`)
  const [h, ...rows] = (await r.text()).trim().split('\n').map((l) => l.split(',').map((x) => x.trim()))
  const out = Object.fromEntries(rows.filter((x) => x[1] === 'EQ' && UNIVERSE.includes(x[0])).map((x) => [x[0], +x[h.indexOf('CLOSE_PRICE')]]))
  await mkdir(TMP, { recursive: true }); await writeFile(f, JSON.stringify(out))
  return out
}
function parse(csv) {
  const [h, ...rows] = csv.trim().split('\n').map((l) => l.trim().split(','))
  const i = Object.fromEntries(h.map((x, k) => [x, k]))
  return rows.filter((r) => r[i.TckrSymb] === 'NIFTY' && r[i.FinInstrmTp] === 'IDO').map((r) => ({ expiry: r[i.XpryDt], strike: +r[i.StrkPric], type: r[i.OptnTp], close: +r[i.ClsPric], lot: +r[i.NewBrdLotQty], volume: +r[i.TtlTradgVol] }))
}
async function pool(items, n, f) { const q = [...items.entries()], out = []; await Promise.all(Array.from({ length: n }, async () => { for (let x; (x = q.shift());) out[x[0]] = await f(x[1]) })); return out }

export async function buildExample({ ipos, prices, fund, names }) {
  const trades = []
  const today = fund.d.at(-1)[0]
  const add = (t) => trades.push({ id: `ex-${trades.length}`, exchange: 'NSE', ...t })
  for (const i of ipos) if (prices[(names[i.symbol] || i.symbol) + '.NS']) add({ date: i.close, symbol: i.symbol, side: 'buy', qty: i.lot, price: i.price, segment: 'IPO' })

  const days = prices['^NSEI'].c.map((c) => c[0])
  const uni = UNIVERSE.filter((u) => prices[u + '.NS'])
  const picks = []
  for (let y = 2022; y <= 2026; y++) for (let q = 0; q < 4; q++) {
    const s = `${y}-${String(q * 3 + 1).padStart(2, '0')}-01`, e = q === 3 ? `${y + 1}-01-01` : `${y}-${String(q * 3 + 4).padStart(2, '0')}-01`
    const ps = q === 0 ? `${y - 1}-10-01` : `${y}-${String(q * 3 - 2).padStart(2, '0')}-01`
    const inQ = days.filter((d) => d >= s && d < e)
    if (!inQ.length) continue
    const before = (d) => days.filter((x) => x < d).at(-1)
    const best = uni.map((u) => { const p = prices[u + '.NS']; return { u, p, r: at(p, before(s)) / at(p, before(ps)) - 1 } }).filter((x) => x.r).sort((a, b) => b.r - a.r)[0]
    picks.push({ ...best, buy: inQ[0], sell: e <= today ? inQ.at(-1) : null })
  }
  const official = Object.fromEntries((await pool([...new Set(picks.flatMap((x) => [x.buy, x.sell]).filter(Boolean))], 6, async (d) => [d, await cash(d)])))
  for (const { u, p, buy, sell } of picks) {
    const px = official[buy][u], qty = Math.floor(50000 / px)
    if (!qty) continue
    add({ date: buy, symbol: u, side: 'buy', qty, price: px, segment: 'EQ' })
    if (!sell) continue
    const out = official[sell][u]
    // Bonus or split during the quarter: more shares to sell.
    const grew = Math.round((px / at(p, buy) / (out / at(p, sell))) * 2) / 2
    add({ date: sell, symbol: u, side: 'sell', qty: qty * grew, price: out, segment: 'EQ' })
  }

  const months = []
  for (let y = 2024, m = 7; `${y}-${String(m).padStart(2, '0')}` < today.slice(0, 7); m === 12 ? (y++, m = 1) : m++) months.push(`${y}-${String(m).padStart(2, '0')}`)
  const nifty = prices['^NSEI']
  const fo = await pool(months, 6, async (m) => {
    const first = days.find((d) => d.startsWith(m)), a = first && await bhavcopy(first)
    if (!a) return null
    const expiry = [...new Set(a.map((r) => r.expiry))].filter((x) => x.startsWith(m)).sort().at(-1)
    if (!expiry) return null
    const spot = at(nifty, first)
    const c = a.filter((r) => r.expiry === expiry && r.type === 'CE' && r.volume > 0).sort((x, y) => Math.abs(x.strike - spot) - Math.abs(y.strike - spot))[0]
    const out = days.filter((d) => d < expiry).at(-1), b = c && await bhavcopy(out)
    const z = b?.find((r) => r.expiry === expiry && r.strike === c.strike && r.type === 'CE')
    if (!z) return null
    const symbol = `NIFTY${m.slice(2, 4)}${['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'][+m.slice(5) - 1]}${c.strike}CE`
    return [{ date: first, symbol, side: 'buy', qty: c.lot, price: c.close, segment: 'FO', expiry }, { date: out, symbol, side: 'sell', qty: c.lot, price: z.close, segment: 'FO', expiry }]
  })
  console.log('F&O months:', fo.filter(Boolean).length, 'of', months.length, 'missing', months.filter((_, i) => !fo[i]).join(' '))
  fo.filter(Boolean).flat().forEach(add)
  trades.sort((a, b) => (a.date < b.date ? -1 : 1))
  return {
    title: 'Example, not a real person.',
    note: 'Fixed rules at real prices: one lot of 18 well known IPOs, last quarter\'s best large share every quarter, and one Nifty call a month from July 2024.',
    trades,
  }
}
