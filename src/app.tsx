import { useEffect, useMemo, useRef, useState } from 'react'
import { analyse, api, useBook, useMarket, EMPTY, PREVIEW, type Model } from './state'
import type { Book, Fund, Segment } from './lib/types'
import { onOrAfter } from './lib/engine'
import { Delta, Icon, Logo, Sure } from './ui/bits'
import { GapChart } from './ui/charts'
import { day, inr, pct, plural, price, money, short, signed, signedPct, SURE } from './lib/format'
import { AddDialog, OrphanDialog, SettingsDialog, save, type Tab } from './pages/dialogs'
import { Overview } from './pages/overview'
import { Next } from './pages/next'
import { Fno, Ipos, Method, Reflect, Trades } from './pages/others'

const PAGES = { overview: 'Overview', trades: 'Trades', fno: 'F&O', ipos: 'IPOs', reflect: 'Reflect', next: 'Next trade', method: 'Method' } as const
type Page = keyof typeof PAGES
const EXAMPLES: Record<Segment, string> = { IPO: 'One lot of 18 well known IPOs at the issue price, never sold.', EQ: '₹50,000 each quarter in the best performing of 30 large shares from the quarter before, sold at quarter end. NSE closing prices.', FO: 'One at-the-money Nifty call a month since July 2024, sold a trading day before expiry. NSE closing prices.' }
const TITLES: Record<Page, [string, string]> = { overview: ['You and your', 'boring twin'], trades: ['Every trade,', 'next to the index'], fno: ['Futures and options,', 'next to the index'], ipos: ['IPOs, next to', 'the index'], reflect: ['How sure you were,', 'how it went'], next: ['Before your', 'next trade'], method: ['How it works,', 'and why'] }
const route = (): Page => { const h = location.hash.replace(/^#\/?/, ''); return h in PAGES ? (h as Page) : 'overview' }

export function App() {
  const { book, update, saveError } = useBook()
  const [page, setPage] = useState<Page>(route)
  const [dialog, setDialog] = useState<null | 'add' | 'orphans' | 'settings'>(null)
  const [tab, setTab] = useState<Tab>('file')
  const [loadErr, setLoadErr] = useState('')
  useEffect(() => { const f = () => { setPage(route()); scrollTo(0, 0) }
    document.querySelector('nav [aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'center' }); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f) }, [page])
  const { market, fund, ipos, prices, ready, pending, error, failed, retry } = useMarket(book, page === 'ipos' || dialog === 'orphans')
  const m = useMemo(() => (market && ready && book.trades.length ? analyse(book, market) : null), [market, ready, book.trades, book.withdrawals, book.marginPct])
  const has = book.trades.length > 0
  const add = (t: Tab = 'file') => { setTab(t); setDialog('add') }
  const example = async (only?: Segment) => {
    setLoadErr('')
    try { const x = await api<{ title: string; note: string; trades: Book['trades'] } | null>('/api/example'); if (!x) throw new Error('The example is missing. Run npm run snapshot.'); update((b) => ({ ...EMPTY, plans: b.plans, trades: x.trades.filter((t) => !only || t.segment === only), example: { title: x.title, note: only ? EXAMPLES[only] : x.note } })); location.hash = '#overview' } catch (e: any) { setLoadErr(e.message) }
  }
  const gate = !!m?.total && !book.guess && !book.guessSkipped && page !== 'method' && page !== 'ipos'
  const open = page === 'method' || page === 'ipos' || (page === 'next' && !has)

  let body
  if (!fund || !market) body = error ? <section className="card empty"><h2>The fund's prices could not be loaded</h2><p>{error}</p><button className="btn main" onClick={retry}>Try again</button></section> : <Loading text="Loading fund prices" />
  else if (page === 'method') body = <Method fundName={fundLabel(fund.name)} />
  else if (page === 'ipos') body = <Ipos m={gateHidden(m, book)} book={book} ipos={ipos} market={market} pending={pending} update={update} />
  else if (page === 'next' && !has) body = <Next m={null} book={book} market={market} update={update} />
  else if (!has) body = <Welcome fund={fund} onAdd={() => add()} onExample={() => example()} err={loadErr} />
  else if (!m) body = <Loading text={`Loading prices for ${plural(pending, 'symbol')}`} />
  else if (!m.total) body = <section className="card empty"><h2>No complete positions yet</h2><p>{m.orphans.length ? 'The file has sells but no buys to match them with.' : 'Add a buy to start your twin.'}</p><button className="btn main" onClick={() => (m.orphans.length ? setDialog('orphans') : add())}>{m.orphans.length ? 'Fill in the buys' : 'Add trades'}</button></section>
  else if (gate) body = <Gate m={m} update={update} />
  else if (page === 'overview') body = <Overview m={m} book={book} update={update} />
  else if (page === 'trades') body = <Trades m={m} book={book} update={update} />
  else if (page === 'next') body = <Next m={m} book={book} market={market} update={update} />
  else if (page === 'fno') body = <Fno m={m} onAdd={() => add()} />
  else body = <Reflect m={m} book={book} update={update} />

  const show = !!m?.total && !gate && !(open && !book.guess && !book.guessSkipped)
  // F&O and IPO pages headline only that part of the book.
  const s = page === 'fno' ? m?.fo.sim : page === 'ipos' ? m?.ipo.sim : m?.total
  const what = page === 'fno' ? 'F&O money' : page === 'ipos' ? 'IPO money' : 'money'
  const nav = fund?.d.at(-1)
  return (
    <>
      <div className="frame">
        <header className="top">
          <a className="brand" href="#overview"><Logo />Boring Twin</a>
          <nav aria-label="Pages">{(Object.keys(PAGES) as Page[]).map((p) => <a key={p} href={'#' + p} aria-current={p === page ? 'page' : undefined}>{PAGES[p]}{p === 'next' && <span className="beta">Beta</span>}</a>)}</nav>
          {has && <BookMenu book={book} onExample={example} onClear={() => { update((b) => ({ ...EMPTY, plans: b.plans })); location.hash = '#overview' }} />}
        </header>
        {(has || open) && (
          <div className="hero">
            <h1>{TITLES[page][0]}<br />{TITLES[page][1]}</h1>
            {show && s && <div className="stats">
              <Stat icon="wallet" label={`Your ${what} now`} value={money(s.youNow)}><Delta v={s.youNow - s.putNow}>{signedPct(s.youNow / s.putNow - 1)}</Delta></Stat>
              <Stat icon="twin" label="Your twin's money" value={money(s.twinNow)}><Delta v={s.twinNow - s.putNow}>{signedPct(s.twinNow / s.putNow - 1)}</Delta></Stat>
              <Stat icon="gap" label={s.gap >= 0 ? 'You are ahead by' : 'You are behind by'} value={money(Math.abs(s.gap))}><Delta v={s.gap}>{signedPct(s.gap / s.twinNow)}</Delta></Stat>
            </div>}
          </div>
        )}
        {fund && nav && (has || open) && (
          <div className="bar">
            <span className="round lit"><Icon n="fund" /></span>
            <p><b>{fundLabel(fund.name)}</b><span>NAV {price(nav[1])} on {day(nav[0])}{fund.origin === 'saved' ? ', saved copy' : ''}</span></p>
            {book.example && has && <p className="example"><b>{book.example.title}</b><span>{book.example.note}</span></p>}
            {has && <div className="actions">
              {failed.length > 0 && <button className="alert" onClick={retry}><Icon n="warn" />{plural(failed.length, 'price')} did not load. Try again</button>}
              {!!m?.orphans.length && <button className="alert" onClick={() => setDialog('orphans')}><Icon n="warn" />{plural(m.orphans.length, 'sell')} with no matching buy</button>}
              <button className="round" aria-label="Settings" title="Settings" onClick={() => setDialog('settings')}><Icon n="tune" /></button>
              {show && m && !PREVIEW && <Export m={m} />}
              <button className="btn main" onClick={() => add()}>Add trades</button>
            </div>}
            {!has && <div className="actions"><button className="btn main" onClick={() => add()}>Add trades</button></div>}
          </div>
        )}
        {PREVIEW && has && !book.example && failed.length > 0 && <p className="note">This preview has saved prices for about 50 shares. The full app loads live prices for every NSE and BSE share, and can download reports.</p>}
        {saveError && <p className="note bad" role="alert"><Icon n="warn" /> This browser is not saving your changes. Save a backup from Settings before you close the tab.</p>}
        <main>{body}</main>
      </div>
      {dialog === 'add' && <AddDialog book={book} update={update} start={tab} onClose={() => setDialog(null)} />}
      {dialog === 'orphans' && m && <OrphanDialog orphans={m.orphans} ipos={ipos} prices={prices} update={update} onClose={() => setDialog(null)} />}
      {dialog === 'settings' && fund && <SettingsDialog book={book} fund={fund} update={update} onClose={() => setDialog(null)} />}
      {show && m && fund && <Report m={m} book={book} fund={fund} />}
    </>
  )
}
/** Allotment results stay hidden until the first guess is made or skipped. */
const gateHidden = (m: Model | null, b: Book) => (b.guess || b.guessSkipped ? m : null)
const fundLabel = (n: string) => n.replace(/\s*-\s*/g, ' ').replace(/\s*Growth\s*Option\s*/i, ' ').replace(/\s*Direct\s*$/i, ', direct plan').replace(/\s+,/g, ',').trim()
const Loading = ({ text }: { text: string }) => <section className="card empty loading" role="status"><span className="spin" /><p>{text}</p></section>
const Stat = ({ icon, label, value, children }: { icon: string; label: string; value: string; children: React.ReactNode }) => <div className="stat"><span className="tile"><Icon n={icon} s={20} /></span><div><span>{label}</span><p><strong>{value}</strong>{children}</p></div></div>

function useMenu() {
  const [open, set] = useState(false), ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const off = (e: Event) => { if (e instanceof KeyboardEvent ? e.key === 'Escape' : !ref.current?.contains(e.target as Node)) set(false) }
    addEventListener('pointerdown', off); addEventListener('keydown', off)
    return () => { removeEventListener('pointerdown', off); removeEventListener('keydown', off) }
  }, [open])
  return { open, set, ref }
}
function BookMenu({ book, onExample, onClear }: { book: Book; onExample: (s?: Segment) => void; onClear: () => void }) {
  const { open, set, ref } = useMenu()
  const [sure, setSure] = useState(false)
  useEffect(() => { if (!open) setSure(false) }, [open])
  return (
    <div className="menu" ref={ref}>
      <button className="who" aria-expanded={open} onClick={() => set(!open)}><span className="round lit"><Icon n="file" s={16} /></span><span><b>{book.example ? 'Example' : 'My trades'}</b><small>{plural(book.trades.length, 'trade')}</small></span><Icon n="chev" /></button>
      {open && <div className="drop-menu" onClick={() => { if (book.example) set(false) }}>{book.example ? <>
        <button onClick={() => onExample()}>All three habits together</button><button onClick={() => onExample('IPO')}>One lot of every big IPO</button><button onClick={() => onExample('EQ')}>Chasing last quarter's winner</button><button onClick={() => onExample('FO')}>A Nifty call every month</button><hr /><button onClick={onClear}>Close the example</button>
      </> : sure ? <><p>This replaces your trades and ratings. Save a backup from Settings if you want them back.</p><button onClick={() => { onExample(); set(false) }}>Yes, replace them</button></> : <button onClick={() => setSure(true)}>Replace with the example</button>}</div>}
    </div>
  )
}
function Export({ m }: { m: Model }) {
  const { open, set, ref } = useMenu()
  const csv = () => {
    const q = (x: unknown) => { let s = String(x ?? ''); if (/^[=+@]|^-[^\d.]/.test(s)) s = "'" + s; return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s }
    const rows = [['Symbol', 'Segment', 'Bought', 'Sold', 'Quantity', 'Entry price', 'Exit or latest price', 'Money used', 'Dividends', 'You made', 'Twin made same days', 'Gap'], ...m.lots.map((l) => [l.symbol, l.segment, l.open, l.close || '', +l.qty.toFixed(4), l.entry, +l.exit.toFixed(2), +l.put.toFixed(2), +l.dividends.toFixed(2), +l.pnl.toFixed(2), +l.twinPnl.toFixed(2), +l.gap.toFixed(2)])]
    save('boring-twin-positions.csv', '\uFEFF' + rows.map((r) => r.map(q).join(',')).join('\r\n'), 'text/csv')
  }
  return (
    <div className="menu" ref={ref}>
      <button className="btn" aria-expanded={open} onClick={() => set(!open)}>Download report</button>
      {open && <div className="drop-menu" onClick={() => set(false)}><button onClick={() => setTimeout(() => print(), 60)}>Print or save as PDF</button><button onClick={csv}>Positions as CSV</button></div>}
    </div>
  )
}

function Welcome({ fund, onAdd, onExample, err }: { fund: Fund; onAdd: () => void; onExample: () => void; err: string }) {
  const first = +fund.d[0][0].slice(0, 4), last = fund.d.at(-1)!
  const [year, setYear] = useState(+last[0].slice(0, 4) - 5)
  const i = onOrAfter(fund.d, `${year}-01-01`), now = (100000 * last[1]) / fund.d[i][1]
  const line = useMemo(() => {
    const d = fund.d, step = Math.ceil(d.length / 300), lo = Math.min(...d.map((x) => x[1])), hi = Math.max(...d.map((x) => x[1]))
    const pt = (k: number) => `${((k / (d.length - 1)) * 600).toFixed(1)} ${(170 - ((d[k][1] - lo) / (hi - lo)) * 155).toFixed(1)}`
    const pts: string[] = []; for (let k = 0; k < d.length; k += step) pts.push(pt(k)); pts.push(pt(d.length - 1))
    return { all: 'M' + pts.join('L'), on: 'M' + pts.slice(Math.floor(i / step)).join('L') }
  }, [fund, i])
  return (
    <div className="welcome">
      <div><h1>Same money, same days, one plain index fund.</h1>
        <p>Your boring twin puts in every rupee you did, on the day you did, and buys a Nifty 50 index fund. See who has more.</p>
        <div className="row"><button className="btn main tall" onClick={onAdd}>Import my trades</button><button className="btn tall" onClick={onExample}>See an example</button></div>
        {err && <p className="note bad" role="alert"><Icon n="warn" /> {err}</p>}
        <p className="hint">Your file is read in this browser and never uploaded.</p></div>
      <section className="card demo">
        <p>₹1 lakh put in on {day(fund.d[i][0])} is now</p><p className="big">{inr(now)}</p>
        <svg viewBox="0 0 600 180" preserveAspectRatio="none" aria-hidden="true"><path d={line.all} className="line-put" /><path d={line.on} className="line-twin" /></svg>
        <label>Start in {year}<input type="range" min={first + 1} max={+last[0].slice(0, 4) - 1} value={year} onChange={(e) => setYear(+e.target.value)} /></label>
        <p className="hint">{fundLabel(fund.name)}. Real NAVs up to {day(last[0])}.</p>
      </section>
    </div>
  )
}

/** The guess comes before the answer, so memory can be compared with the record. */
function Gate({ m, update }: { m: Model; update: ReturnType<typeof useBook>['update'] }) {
  const [v, setV] = useState(100), [sure, setSure] = useState(0)
  return (
    <section className="card gate">
      <div><h2>Before you look, take a guess.</h2><p>You put in {short(m.total!.putNow)} over {plural(new Set(m.lots.map((l) => l.open)).size, 'day')} of buying. Your twin put the same into an index fund.</p></div>
      <div className="ask"><p>For every ₹100 your twin has now, you have</p><output className="big">₹{v}</output>
        <input type="range" min="0" max="250" step="1" value={v} aria-label="Your guess in rupees for every 100 the twin has" onChange={(e) => setV(+e.target.value)} />
        <div className="ends"><span>I lost it all</span><span>2.5 times the twin</span></div></div>
      <div className="ask"><p>How sure are you?</p><Sure value={sure} labels={SURE} onPick={setSure} /></div>
      <div className="row"><button className="btn main tall" disabled={!sure} onClick={() => update({ guess: { per100: v, sure, at: new Date(Date.now() + 19800e3).toISOString().slice(0, 10) } })}>Show me the real number</button><button className="text" onClick={() => update({ guessSkipped: true })}>Skip</button></div>
    </section>
  )
}

function Report({ m, book, fund }: { m: Model; book: Book; fund: Fund }) {
  const s = m.total!
  return (
    <div className="report" aria-hidden="true">
      <h1>{s.gap >= 0 ? 'Ahead of' : 'Behind'} the boring twin by {inr(Math.abs(s.gap))}</h1>
      <p>{book.example ? 'Example book, not a real person. ' : ''}{day(s.days[0])} to {day(s.days.at(-1)!)}. Twin: {fund.name}.</p>
      <table><tbody><tr><th /><th>You</th><th>Twin</th></tr><tr><td>Money put in</td><td>{inr(s.putNow)}</td><td>{inr(s.putNow)}</td></tr><tr><td>Money now</td><td>{inr(s.youNow)}</td><td>{inr(s.twinNow)}</td></tr>
        {s.youRate != null && s.twinRate != null && <tr><td>Yearly growth</td><td>{pct(s.youRate)}</td><td>{pct(s.twinRate)}</td></tr>}
        {s.risk && <><tr><td>Worst fall from a peak</td><td>{pct(s.risk.youDrop)}</td><td>{pct(s.risk.twinDrop)}</td></tr><tr><td>Yearly ups and downs</td><td>{pct(s.risk.youVol)}</td><td>{pct(s.risk.twinVol)}</td></tr></>}</tbody></table>
      <GapChart sim={s} range="All" width={680} />
      <h2>Positions</h2>
      <table><tbody><tr><th>Symbol</th><th>Bought</th><th>Sold</th><th>Money used</th><th>You made</th><th>Twin, same days</th><th>Gap</th></tr>
        {m.lots.map((l, i) => <tr key={i}><td>{l.symbol}</td><td>{day(l.open)}</td><td>{l.close ? day(l.close) : 'Held'}</td><td>{inr(l.put)}</td><td>{signed(l.pnl)}</td><td>{signed(l.twinPnl)}</td><td>{signed(l.gap)}</td></tr>)}</tbody></table>
      <p>Before taxes. Charges are included only if the imported file listed them. Not investment advice.</p>
    </div>
  )
}
