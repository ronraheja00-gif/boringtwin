import { useMemo, useState } from 'react'
import type { Model } from '../state'
import type { Book, Ipo, Lot } from '../lib/types'
import { splitAfter, valueAt, onOrAfter, type Market } from '../lib/engine'
import { parseContract, ticker } from '../lib/contracts'
import { Diverging, GapChart, type Range } from '../ui/charts'
import { Chip, Icon, Pills, Sure } from '../ui/bits'
import { day, inr, pct, plural, price, money, signed, signedPct, FELT, SURE } from '../lib/format'
import { LotTable } from './table'

type Update = (p: Partial<Book> | ((b: Book) => Partial<Book>)) => void
const Link = ({ href, children }: { href: string; children: string }) => <a href={href} target="_blank" rel="noreferrer">{children}</a>
export const SEBI26 = 'https://www.sebi.gov.in/sebi_data/attachdocs/aug-2026/1787233506209.pdf'

export function Trades({ m, book, update }: { m: Model; book: Book; update: Update }) {
  const [undo, setUndo] = useState<Book['trades'] | null>(null)
  const remove = (l: Lot) => { setUndo(book.trades); update((b) => ({ trades: b.trades.filter((t) => !(t.symbol === l.symbol && (t.date === l.open || t.date === l.close))) })) }
  return <>
    {undo && <p className="note" role="status">Removed that position's trades. <button className="text" onClick={() => { update({ trades: undo }); setUndo(null) }}>Undo</button></p>}
    <LotTable lots={m.lots} title="Every position" size={15} onRemove={remove} />
  </>
}

export function Fno({ m, onAdd }: { m: Model; onAdd: () => void }) {
  const { lots, sim } = m.fo
  const [range, setRange] = useState<Range>('All')
  const s = useMemo(() => {
    const win = lots.filter((l) => l.pnl > 0).length
    const expiry = lots.filter((l) => { const c = parseContract(l.symbol); return c && l.close === c.expiry })
    const hours = lots.filter((l) => l.close === l.open).length
    const under = new Map<string, number>()
    for (const l of lots) { const u = parseContract(l.symbol)?.under || l.symbol; under.set(u, (under.get(u) || 0) + l.pnl) }
    return { win, expiry, hours, pnl: lots.reduce((a, l) => a + l.pnl, 0), under: [...under].map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value) }
  }, [lots])
  const Facts = (
    <section className="card facts"><header><h2>Everyone else, FY26</h2></header>
      <p className="big">87.7%</p><p>of individual F&O traders lost money.</p>
      <p>Together they lost ₹91,685 crore after gains. Options were 92% of it.</p>
      <Link href={SEBI26}>Read SEBI's study</Link>
    </section>
  )
  if (!sim) return <div className="deck fo"><section className="card empty"><h2>No F&O trades yet</h2><p>Add an F&O tradebook to see what the same cash would have earned in the index fund.</p><button className="btn main" onClick={onAdd}>Add trades</button></section>{Facts}</div>
  return <>
    <div className="deck fo">
      <section className="card chart-card">
        <header><h2>The same cash in the index fund</h2><Pills label="Period" value={range} onChange={setRange} options={[['6M', '6M'], ['1Y', '1Y'], ['3Y', '3Y'], ['All', 'All']]} /></header>
        <div className="figures">
          <p><strong>{money(sim.putNow)}</strong><span>Cash your F&O needed</span></p><p><strong>{signed(Math.max(...lots.map((l) => l.pnl)))}</strong><span>Best contract</span></p><p><strong>{signed(Math.min(...lots.map((l) => l.pnl)))}</strong><span>Worst contract</span></p>
        </div>
        <GapChart sim={sim} range={range} height={325} />
        <p className="legend"><span><i className="k-you" />You</span><span><i className="k-twin" />Twin</span><span><i className="k-put" />Cash put in</span></p>
        <p className="foot">Only F&O trades, as if this were your whole account. Open contracts are carried at cost.</p>
      </section>
      <div className="stack"><section className="card"><header><h2>Your record</h2></header>
        <dl className="record">
          <div><dt>Profit or loss</dt><dd>{signed(s.pnl)}</dd></div><div><dt>Trades that made money</dt><dd>{s.win} of {lots.length}</dd></div>
          <div><dt>Closed the same day</dt><dd>{s.hours}</dd></div><div><dt>Closed on expiry day</dt><dd>{s.expiry.length}</dd></div>
          <div><dt>Made on expiry day</dt><dd>{signed(s.expiry.reduce((a, l) => a + l.pnl, 0))}</dd></div>
        </dl>
        {s.under.length > 1 && <><h3 className="sub">Profit or loss by underlying</h3><Diverging bars={s.under.slice(0, 6)} /></>}
      </section>
      {Facts}</div>
    </div>
    <LotTable lots={lots} title="Contracts" />
  </>
}

export interface IpoRow extends Ipo { cost: number; first: number; now: number; twinFirst: number; twinNow: number }
export function ipoRows(ipos: Ipo[], mkt: Market): IpoRow[] {
  const nav = mkt.fund.d, end = nav[nav.length - 1]
  return ipos.flatMap((i) => {
    const p = mkt.prices[ticker(i.symbol)]
    if (!p?.c.length) return []
    const n = i.lot * splitAfter(p, i.close), cost = i.price * i.lot, at = nav[onOrAfter(nav, i.close)][1]
    const f = p.c.find((c) => c[0] >= i.listed)
    // A first price long after listing means the history is incomplete.
    if (!f || Date.parse(f[0]) - Date.parse(i.listed) > 5 * 864e5) return []
    const divs = p.divs.reduce((s, [d, a]) => (d > i.listed ? s + a * n : s), 0)
    return [{ ...i, cost, first: f[1] * n, now: p.c[p.c.length - 1][1] * n + divs, twinFirst: (cost * (valueAt(nav, f[0]) ?? at)) / at, twinNow: (cost * end[1]) / at }]
  })
}
export function Ipos({ m, book, ipos, market, pending, update }: { m: Model | null; book: Book; ipos: Ipo[]; market: Market; pending: number; update: Update }) {
  const rows = useMemo(() => ipoRows(ipos, market).sort((a, b) => (b.now - b.twinNow) / b.cost - (a.now - a.twinNow) / a.cost), [ipos, market])
  const [how, setHow] = useState<'held' | 'day'>('held')
  const v = (r: IpoRow) => (how === 'held' ? (r.now - r.twinNow) / r.cost : (r.first - r.twinFirst) / r.cost)
  const beat = rows.filter((r) => v(r) > 0).length
  if (!rows.length) return <section className="card empty"><h2>{pending ? 'Loading IPO prices' : 'IPO prices are not available'}</h2><p>{pending ? 'Fetching each share price since listing.' : 'The price source could not be reached. Reload to try again.'}</p></section>
  const mine = (r: IpoRow) => !book.example && book.trades.some((t) => t.segment === 'IPO' && t.symbol === r.symbol)
  return <>
    <div className="deck ipo">
      <section className="card"><header><h2>One lot of each, against the fund</h2><Pills label="Sold when" value={how} onChange={setHow} options={[['day', 'Sold on listing day'], ['held', 'Held till now']]} /></header>
        <p className="hint">Return on one retail lot, minus what the fund returned from the day the issue closed.</p>
        <Diverging bars={[...rows].sort((a, b) => v(b) - v(a)).map((r) => ({ label: r.name, value: v(r) }))} format={(n) => pct(n, 0)} />
      </section>
      <div className="stack joined">
        <section className="card facts"><p className="big">{beat} of {rows.length}</p><p>{how === 'held' ? 'have beaten the index fund for someone who held on.' : 'beat the index fund for someone who sold at the first day\'s close.'}</p>
          <p className="hint">Well known mainboard IPOs from 2021 to 2025, chosen for being talked about. This assumes you got an allotment, which most applicants for popular issues did not.</p></section>
        {m?.ipo.sim && <section className="card facts"><header><h2>Your allotments</h2></header><p className="big">{signed(m.ipo.sim.gap)}</p><p>against the same {money(m.ipo.sim.putNow)} in the fund.</p></section>}
        <section className="card facts"><header><h2>Small IPOs</h2></header><p>An RBI study found several SME IPOs jumped on listing, then fell below their issue price within a short time.</p><Link href="https://www.business-standard.com/markets/ipo/recent-sme-ipos-show-sharp-listing-gains-quick-reversal-rbi-study-125102100487_1.html">Read the report</Link></section>
      </div>
    </div>
    <section className="positions"><header><h2>The numbers for one lot</h2></header><div className="scroll"><table>
      <thead><tr><th>IPO</th><th>Issue closed</th><th className="n">Issue price</th><th className="n">One lot cost</th><th className="n">First day close</th><th className="n">Held till now</th><th className="n">Fund till now</th><th>Held, against twin</th>{!book.example && <th><span className="sr">Add</span></th>}</tr></thead>
      <tbody>{rows.map((r) => <tr key={r.symbol}><td><b><a href={r.source} target="_blank" rel="noreferrer" title={`${r.name} issue details`}>{r.name}</a></b><small>{r.symbol}</small></td><td>{day(r.close)}</td><td className="n">{price(r.price)}<small>{r.lot} shares</small></td><td className="n">{inr(r.cost)}</td>
        <td className="n">{inr(r.first)}<small>{signedPct(r.first / r.cost - 1)}</small></td><td className="n">{inr(r.now)}<small>{signedPct(r.now / r.cost - 1)}</small></td><td className="n">{inr(r.twinNow)}<small>{signedPct(r.twinNow / r.cost - 1)}</small></td><td><Chip gap={r.now - r.twinNow} /></td>
        {!book.example && <td>{mine(r) ? <span className="hint">In your trades</span> : <button className="btn small" onClick={() => update((b) => ({ trades: [...b.trades, { id: 'ipo-' + r.symbol, date: r.close, symbol: r.symbol, side: 'buy', qty: r.lot, price: r.price, segment: 'IPO', exchange: 'NSE' }] }))}>I got this</button>}</td>}</tr>)}</tbody>
    </table></div></section>
  </>
}

export function Reflect({ m, book, update }: { m: Model; book: Book; update: Update }) {
  const s = m.total!, real = Math.round((s.youNow / s.twinNow) * 100)
  const rated = m.decisions.filter((d) => book.ratings[d.key])
  const [reveal, setReveal] = useState(false), [many, setMany] = useState(8)
  const rows = SURE.map((label, i) => { const d = rated.filter((x) => book.ratings[x.key] === i + 1); return { label, n: d.length, beat: d.filter((x) => x.gap > 0).length, gap: d.reduce((a, x) => a + x.gap, 0) } })
  const hi = rated.filter((d) => book.ratings[d.key] >= 4), hiBeat = hi.filter((d) => d.gap > 0).length
  const todo = m.decisions.filter((d) => reveal || !book.ratings[d.key]).sort((a, b) => b.put - a.put)
  return <>
    <div className="deck two">
      <section className="card"><header><h2>Did being sure help?</h2></header>
        <p className="hint">For each answer, how many of those buys beat the index fund.</p>
        <ul className="calib">{rows.map((r) => <li key={r.label}><span>{r.label}</span><div className="track">{r.n > 0 && <i style={{ width: `max(3px, ${(r.beat / r.n) * 100}%)` }} />}</div><b>{r.n ? `${r.beat} of ${r.n}` : 'None yet'}</b><em>{r.n ? signed(r.gap) : ''}</em></li>)}</ul>
        <p className="foot">{hi.length >= 3 ? `You were very sure or certain ${plural(hi.length, 'time')}. ${hiBeat} of those beat the twin.` : `Rate ${3 - hi.length} more ${hi.length === 2 ? 'buy' : 'buys'} as very sure or certain to see how often that feeling was right.`}</p>
      </section>
      <div className="stack joined"><section className="card"><header><h2>What you thought, what happened</h2></header>
        {book.guess ? <div className="thought"><p><strong>₹{book.guess.per100}</strong>is what you guessed on {day(book.guess.at)}, for every ₹100 your twin has. You were {FELT[book.guess.sure - 1]}.</p><p><strong>₹{real}</strong>is what you have today.</p>
          <p>{Math.abs(book.guess.per100 - real) <= 3 ? 'Your sense of your own results is accurate.' : book.guess.per100 > real ? `You remembered your results ₹${book.guess.per100 - real} better than they are.` : `You have done ₹${real - book.guess.per100} better than you thought.`}</p></div> : <p>You skipped the first guess. You have ₹{real} for every ₹100 your twin has.</p>}
        <button className="btn" onClick={() => update({ guess: null, guessSkipped: false })}>Guess again</button>
      </section>
      <section className="card facts"><header><h2>Why we ask</h2></header><p>Investors tend to remember their returns as better than they were, and remember winners more than losers.</p><p>In the same research, people who looked up their real trades became less overconfident and planned to trade less.</p><Link href="https://pmc.ncbi.nlm.nih.gov/articles/PMC8433511/">Walters and Fernbach, PNAS 2021</Link></section></div>
    </div>
    <section className="positions"><header><h2>{reveal ? 'All decisions' : 'Not rated yet'}</h2><Pills label="Show" value={reveal ? 'all' : 'todo'} onChange={(v) => setReveal(v === 'all')} options={[['todo', 'Not rated'], ['all', 'All']]} /><span className="pager">{plural(todo.length, 'decision')}</span></header>
      <ul className="rate-list">{todo.slice(0, many).map((d) => { const r = book.ratings[d.key]; return <li key={d.key}><div><b>{d.symbol}</b><small>{day(d.open)}, {inr(d.put)}</small></div><Sure value={r} labels={SURE} onPick={(n) => update((b) => ({ ratings: { ...b.ratings, [d.key]: n } }))} /><span className="after">{r ? <><Chip gap={d.gap} /> {signed(d.gap)}</> : 'Result shows after you rate it'}</span></li> })}
        {!todo.length && <li className="none"><Icon n="check" /> Every decision is rated.</li>}</ul>
      {todo.length > many && <button className="btn more-btn" onClick={() => setMany(many + 20)}>Show more</button>}
    </section>
  </>
}

const EVIDENCE: { claim: string; detail: string; src: [string, string][] }[] = [
  { claim: 'Today\'s warnings are about other people', detail: 'Since July 2023 brokers must show, in a login pop-up, that 9 out of 10 individual F&O traders had net losses, with loss makers losing close to ₹50,000 on average. The figures are from FY22.', src: [['SEBI circular, 19 May 2023', 'https://www.sebi.gov.in/legal/circulars/may-2023/risk-disclosure-with-respect-to-trading-by-individual-traders-in-equity-futures-and-options-segment_71426.html']] },
  { claim: 'The newest rule adds more general messages', detail: 'From 1 November 2026, trading apps show SEBI awareness messages and risk disclosures on alternate days on the landing page. Neither shows an investor their own result against a benchmark.', src: [['TaxGuru on Project Jagrook', 'https://taxguru.in/sebi/sebi-mandates-investor-awareness-messages-broker-websites-apps-november-1.html']] },
  { claim: 'Losses have continued', detail: '87.7% of individual F&O traders lost money in FY26, down from 90.9% in FY25. Net losses were ₹91,685 crore.', src: [['SEBI study, FY25 to FY26', SEBI26]] },
  { claim: 'Looking up real trades reduces overconfidence', detail: 'Overconfidence and intended trading fell when investors looked up past trades instead of recalling them. The confidence check asks for the memory first, then shows the record.', src: [['Walters and Fernbach, PNAS 2021', 'https://pmc.ncbi.nlm.nih.gov/articles/PMC8433511/']] },
  { claim: 'A benchmark can backfire on winners', detail: 'In one experiment, people who had beaten the market cut their index fund holdings after seeing the benchmark. So when you are ahead, the app puts the risk you took, and how much rests on one pick, next to the lead.', src: [['Smith School of Business, Queen\'s University', 'https://smith.queensu.ca/insight/content/The-Confidence-Trap-in-DIY-Investing.php']] },
]
export function Method({ fundName }: { fundName: string }) {
  return (
    <div className="method">
      <section className="card prose"><h2>How the twin works</h2>
        <p>Each time you put new money in, the twin buys units of {fundName} with the same rupees, at that day's published NAV. If markets were shut, it uses the next NAV.</p>
        <p>Cash from a sale waits for your next trade, so reusing it is not counted as new money. If you moved it to your bank, record the withdrawal and the twin takes out the same amount.</p>
        <p>In tables, each position is compared on its own: the twin holds the fund for exactly the days you held the trade. Those rows do not add up to the headline gap, because there the twin stays invested while your cash waits.</p>
        <h3>F&O</h3><p>For options you bought, the money put in is the premium. For futures and sold options it is an estimated margin, which you can change in Settings. A contract with no closing trade is settled at the underlying's close on expiry day, which can differ slightly from the exchange's final settlement price.</p>
        <h3>Prices</h3><p>Fund NAVs are AMFI data through mfapi.in. Share prices, splits, bonuses and dividends are from Yahoo Finance. Your dividends count towards your result. The fund's costs are already inside its NAV.</p>
        <h3>What is left out</h3><p>Taxes on both sides. Brokerage and other charges, unless your file has a charges column, so your real result is probably a little lower. Rights issues and some demergers may need a manual entry.</p>
        <p className="hint">This compares the past. It is not investment advice, and past returns do not promise future ones.</p>
      </section>
      <section className="card prose"><h2>Why it is built this way</h2>{EVIDENCE.map((e) => <article key={e.claim}><h3>{e.claim}</h3><p>{e.detail}</p>{e.src.map(([t, u]) => <Link key={u} href={u}>{t}</Link>)}</article>)}</section>
    </div>
  )
}
