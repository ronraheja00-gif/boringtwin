// Saves real prices into /data so the app still opens without a connection, then builds the example book.
//   npm run snapshot
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { getFund, getPrice } from '../server/market.js'
import { buildExample, UNIVERSE } from './example.mjs'

const root = new URL('../data/', import.meta.url)
await mkdir(new URL('prices/', root), { recursive: true })
const clean = ({ origin, ...x }) => { if (origin !== 'live') throw new Error('No live source, snapshot not changed'); return x }
const fund = clean(await getFund())
await writeFile(new URL('fund.json', root), JSON.stringify(fund))
console.log('fund', fund.name, fund.d.length, fund.d.at(-1))
const ipos = JSON.parse(await readFile(new URL('ipos.json', root)))
const names = { ZOMATO: 'ETERNAL' }
const prices = {}, missing = []
for (const s of [...new Set([...ipos.map((i) => (names[i.symbol] || i.symbol) + '.NS'), ...UNIVERSE.map((u) => u + '.NS'), '^NSEI', '^NSEBANK'])]) {
  try {
    prices[s] = clean(await getPrice(s))
    // The shipped copy starts in 2021 to stay small. The live source has the full history.
    const cut = { ...prices[s], c: prices[s].c.filter((x) => x[0] >= '2020-12-01') }
    await writeFile(new URL(`prices/${encodeURIComponent(encodeURIComponent(s))}.json`, root), JSON.stringify(cut))
  } catch (e) { missing.push(`${s}: ${e.message}`) }
}
console.log(Object.keys(prices).length, 'prices saved.', missing.length ? 'Missing: ' + missing.join('; ') : '')
const ex = await buildExample({ ipos, prices, fund, names })
await writeFile(new URL('example.json', root), JSON.stringify(ex))
console.log(ex.trades.length, 'example trades')
