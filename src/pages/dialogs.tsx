import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import type { Book, Fund, Ipo, Orphan, Price, Segment, Trade } from '../lib/types'
import { Dialog, Icon, Pills } from '../ui/bits'
import { readFile, toTrades, type Field, type Sheet } from '../lib/import'
import { cleanSymbol, parseContract, ticker } from '../lib/contracts'
import { shareFactor } from '../lib/engine'
import { api, validBook, EMPTY, PREVIEW } from '../state'
import { day, inr, num, plural, price } from '../lib/format'

type Update = (p: Partial<Book> | ((b: Book) => Partial<Book>)) => void
const uid = () => crypto.randomUUID?.() ?? String(Math.random())
const today = () => new Date(Date.now() + 19800e3).toISOString().slice(0, 10)
const FIELDS: [Field, string, boolean][] = [['date', 'Date', true], ['symbol', 'Symbol', true], ['side', 'Buy or sell', true], ['qty', 'Quantity', true], ['price', 'Price', false], ['value', 'Total value', false], ['segment', 'Segment', false], ['expiry', 'Expiry', false], ['time', 'Time', false], ['charges', 'Charges', false]]

export function AddDialog({ book, update, onClose, start = 'file' }: { book: Book; update: Update; onClose: () => void; start?: Tab }) {
  const [tab, setTab] = useState<Tab>(start)
  const add = (t: Trade[], w: Book['withdrawals'] = []) => update((b) => {
    if (b.example) return { ...EMPTY, plans: b.plans, trades: t, withdrawals: w }
    const have = new Set(b.trades.map((x) => x.id))
    return { trades: [...b.trades, ...t.filter((x) => !have.has(x.id))], withdrawals: [...b.withdrawals, ...w] }
  })
  return (
    <Dialog title="Add trades" onClose={onClose} wide>
      <Pills label="How to add" value={tab} onChange={setTab} options={[['file', 'Import a file'], ['type', 'Type one in'], ['cash', 'Money you took out']]} />
      {book.example && <p className="note"><Icon n="warn" /> Adding your own trades replaces the example.</p>}
      {tab === 'file' && <FileTab book={book} add={add} update={update} onClose={onClose} />}
      {tab === 'type' && <TypeTab add={add} />}
      {tab === 'cash' && <CashTab book={book} add={add} update={update} />}
    </Dialog>
  )
}
export type Tab = 'file' | 'type' | 'cash'

function FileTab({ book, add, update, onClose }: { book: Book; add: (t: Trade[]) => void; update: Update; onClose: () => void }) {
  const [sheet, setSheet] = useState<Sheet | null>(null)
  const [name, setName] = useState('')
  const [err, setErr] = useState('')
  const [over, setOver] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const open = async (f?: File) => {
    if (!f) return
    setErr(''); setSheet(null); setName(f.name)
    try {
      if (/\.json$/i.test(f.name)) {
        const b = JSON.parse(await f.text())
        if (!validBook(b)) throw new Error('That is not a Boring Twin backup.')
        update({ ...EMPTY, ...b }); onClose(); return
      }
      const s = await readFile(f)
      if (!s.rows.length) throw new Error('No rows found in that file.')
      setSheet(s)
    } catch (e: any) { setErr(e instanceof SyntaxError ? 'That backup file is damaged.' : e.message || 'That file could not be read.') }
  }
  const parsed = useMemo(() => (sheet ? toTrades(sheet) : null), [sheet])
  const m = sheet?.mapping || {}
  const missing = sheet ? [...FIELDS.filter(([f, , must]) => must && m[f] == null).map((f) => f[1]), ...(m.price == null && m.value == null ? ['Price'] : [])] : []
  const have = new Set(book.example ? [] : book.trades.map((t) => t.id))
  const fresh = parsed?.trades.filter((t) => !have.has(t.id)) || []
  return (
    <>
      <button type="button" className={'drop' + (over ? ' over' : '')} onClick={() => input.current!.click()}
        onDragOver={(e) => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); open(e.dataTransfer.files[0]) }}>
        <Icon n="file" s={26} /><strong>{name || 'Drop your tradebook here, or choose a file'}</strong>
        <span>CSV or XLSX from Zerodha Console, Groww, Upstox or any broker. It is read in this browser and never uploaded.</span>
      </button>
      <input ref={input} type="file" accept=".csv,.xlsx,.xls,.json,.txt" hidden onChange={(e) => { open(e.target.files?.[0]); e.target.value = '' }} />
      {err && <p className="note bad" role="alert"><Icon n="warn" /> {err}</p>}
      {sheet && parsed && (
        <>
          <details open={missing.length > 0} className="columns">
            <summary>{missing.length ? `Tell us which column holds: ${missing.join(', ')}` : 'Columns matched. Check them'}</summary>
            <div className="fields">
              {FIELDS.map(([f, label]) => (
                <label key={f}>{label}
                  <select value={m[f] ?? ''} onChange={(e) => { const mapping = { ...m }; if (e.target.value === '') delete mapping[f]; else mapping[f] = +e.target.value; setSheet({ ...sheet, mapping }) }}>
                    <option value="">Not in file</option>{sheet.headers.map((h, i) => <option key={i} value={i}>{h || `Column ${i + 1}`}</option>)}
                  </select>
                </label>
              ))}
            </div>
          </details>
          {!missing.length && <Preview trades={fresh} />}
          {!missing.length && (parsed.skipped.length > 0 || fresh.length < parsed.trades.length) && (
            <p className="note">
              {fresh.length < parsed.trades.length && `${plural(parsed.trades.length - fresh.length, 'order')} already added. `}
              {parsed.skipped.length > 0 && `${plural(parsed.skipped.length, 'row')} skipped. First reason: row ${parsed.skipped[0].row}, ${parsed.skipped[0].why.toLowerCase()}.`}
            </p>
          )}
          <footer><button type="button" className="btn main" disabled={!fresh.length || !!missing.length} onClick={() => { add(fresh); onClose() }}>Add {plural(fresh.length, 'trade')}</button></footer>
        </>
      )}
    </>
  )
}
const Preview = ({ trades }: { trades: Trade[] }) => (
  <div className="scroll short"><table><thead><tr><th>Date</th><th>Symbol</th><th>Side</th><th className="n">Quantity</th><th className="n">Price</th></tr></thead>
    <tbody>{trades.slice(0, 6).map((t) => <tr key={t.id}><td>{day(t.date)}</td><td>{t.symbol}</td><td>{t.side === 'buy' ? 'Buy' : 'Sell'}</td><td className="n">{num(t.qty)}</td><td className="n">{price(t.price)}</td></tr>)}</tbody></table>
    {trades.length > 6 && <p className="more">and {trades.length - 6} more</p>}
  </div>
)

type Hit = { symbol: string; name: string }
/** Company search for shares and IPOs, plain text for contracts. */
export function SymbolBox({ value, onChange, kind }: { value: string; onChange: (s: string) => void; kind: Segment }) {
  const [hits, setHits] = useState<Hit[]>([]), [picked, setPicked] = useState('')
  useEffect(() => {
    if (kind === 'FO' || value.trim().length < 2 || value === picked) { setHits([]); return }
    let live = true
    const h = setTimeout(() => api<Hit[]>('/api/search?q=' + encodeURIComponent(value)).then((r) => { if (live) setHits(r) }).catch(() => {}), 250)
    return () => { live = false; clearTimeout(h) }
  }, [value, kind, picked])
  return (
    <label className="full combo">{kind === 'FO' ? 'Contract' : 'Company or symbol'}
      <input required value={value} onChange={(e) => onChange(e.target.value)} placeholder={kind === 'FO' ? 'NIFTY27JAN25000CE' : 'Type a name or NSE symbol'} autoComplete="off" />
      {hits.length > 0 && <ul>{hits.map((h) => <li key={h.symbol}><button type="button" onClick={() => { onChange(h.symbol); setPicked(h.symbol); setHits([]) }}><b>{h.symbol.replace(/\.NS$/, '').replace(/\.BO$/, ' on BSE')}</b><span>{h.name}</span></button></li>)}</ul>}
    </label>
  )
}

function TypeTab({ add }: { add: (t: Trade[]) => void }) {
  const [seg, setSeg] = useState<Segment>('EQ')
  const [side, setSide] = useState<'buy' | 'sell'>('buy')
  const [sym, setSym] = useState('')
  const [f, setF] = useState({ date: today(), qty: '', price: '' })
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null)
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const s = cleanSymbol(sym), bse = /\.BO$/.test(s), symbol = s.replace(/\.(NS|BO)$/, '')
    if (f.date > today()) return setMsg({ ok: false, t: 'That date is in the future.' })
    if (seg === 'FO' && !parseContract(symbol)) return setMsg({ ok: false, t: 'Write the contract the way your broker does, like NIFTY25JAN24000CE or RELIANCE25JANFUT.' })
    if (seg !== 'FO') {
      try { await api('/api/price?symbol=' + encodeURIComponent(ticker(symbol, bse ? 'BSE' : 'NSE'))) } catch (x: any) { if (x.status === 404 || x.status === 400) return setMsg({ ok: false, t: `No NSE or BSE share called ${symbol}. Pick one from the list.` }) }
    }
    add([{ id: uid(), date: f.date, symbol, side: seg === 'IPO' ? 'buy' : side, qty: +f.qty, price: +f.price, segment: seg, exchange: bse ? 'BSE' : 'NSE' }])
    setMsg({ ok: true, t: `Added ${num(+f.qty)} ${symbol} at ${price(+f.price)}.` }); setSym(''); setF({ ...f, qty: '', price: '' })
  }
  return (
    <form onSubmit={submit} className="form">
      <Pills label="What was it" value={seg} onChange={(v) => { setSeg(v); setMsg(null) }} options={[['EQ', 'Shares'], ['FO', 'F&O'], ['IPO', 'IPO allotment']]} />
      {seg !== 'IPO' && <Pills label="Side" value={side} onChange={setSide} options={[['buy', 'Bought'], ['sell', 'Sold']]} />}
      <div className="fields">
        <SymbolBox value={sym} onChange={setSym} kind={seg} />
        <label>{seg === 'IPO' ? 'Date the money was blocked' : 'Date'}<input type="date" required max={today()} min="2013-01-02" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></label>
        <label>{seg === 'FO' ? 'Quantity (not lots)' : 'Shares'}<input type="number" required min="0.0001" step="any" inputMode="decimal" value={f.qty} onChange={(e) => setF({ ...f, qty: e.target.value })} /></label>
        <label>{seg === 'IPO' ? 'Issue price' : 'Price each'}<input type="number" required min="0" step="any" inputMode="decimal" value={f.price} onChange={(e) => setF({ ...f, price: e.target.value })} /></label>
        <p className="calc">Total {+f.qty * +f.price > 0 ? inr(+f.qty * +f.price) : '₹0'}</p>
      </div>
      {msg && <p role="status" className={'note ' + (msg.ok ? 'good' : 'bad')}><Icon n={msg.ok ? 'check' : 'warn'} /> {msg.t}</p>}
      <footer><button className="btn main">Add trade</button></footer>
    </form>
  )
}

function CashTab({ book, add, update }: { book: Book; add: (t: Trade[], w: Book['withdrawals']) => void; update: Update }) {
  const [date, setDate] = useState(today()), [amount, setAmount] = useState('')
  const mine = book.example ? [] : book.withdrawals
  return (
    <form className="form" onSubmit={(e) => { e.preventDefault(); const w = { id: uid(), date, amount: +amount }; if (book.example) add([], [w]); else update((b) => ({ withdrawals: [...b.withdrawals, w] })); setAmount('') }}>
      <p>Cash from your sales is counted as yours and waiting for the next trade. If you moved some of it to your bank, record it here. Your twin takes out the same amount on the same day.</p>
      <div className="fields">
        <label>Date<input type="date" required max={today()} value={date} onChange={(e) => setDate(e.target.value)} /></label>
        <label>Amount<input type="number" required min="1" step="any" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
      </div>
      {mine.length > 0 && <ul className="rows">{mine.map((w) => <li key={w.id}><span>{day(w.date)}</span><b>{inr(w.amount)}</b><button type="button" className="round sm" aria-label="Remove" onClick={() => update((b) => ({ withdrawals: b.withdrawals.filter((x) => x.id !== w.id) }))}><Icon n="trash" s={15} /></button></li>)}</ul>}
      <footer><button className="btn main" disabled={!!book.example}>Record withdrawal</button></footer>
      {book.example && <p className="note">Add your own trades first.</p>}
    </form>
  )
}

/** Sells with no purchase in the file: nearly always an IPO allotment, a bonus or an older buy. */
export function OrphanDialog({ orphans, ipos, prices, update, onClose }: { orphans: Orphan[]; ipos: Ipo[]; prices: Record<string, Price | null>; update: Update; onClose: () => void }) {
  return (
    <Dialog title="Sells with no matching buy" onClose={onClose}>
      <p>Tradebooks leave out IPO allotments and anything bought before the file starts. These sells are left out of every number until you say what the shares cost.</p>
      {orphans.length === 0 ? <><p className="note good"><Icon n="check" /> Every sell now has a buy.</p><footer><button className="btn main" onClick={onClose}>Done</button></footer></>
        : <ul className="orphans">{orphans.map((o) => <OrphanRow key={o.tradeId + o.qty} o={o} ipo={ipos.find((i) => i.symbol === o.symbol && i.listed <= o.date)} px={prices[ticker(o.symbol)]} update={update} />)}</ul>}
    </Dialog>
  )
}
function OrphanRow({ o, ipo, px, update }: { o: Orphan; ipo?: Ipo; px?: Price | null; update: Update }) {
  const [d, setD] = useState(ipo?.close || ''), [p, setP] = useState(ipo ? String(ipo.price) : '')
  const qty = d ? (o.qty * shareFactor(px, o.date, o.price)) / shareFactor(px, d, +p || undefined) : o.qty
  return (
    <li>
      <form onSubmit={(e) => { e.preventDefault(); update((b) => ({ trades: [...b.trades, { id: uid(), date: d, symbol: o.symbol, side: 'buy', qty, price: +p, segment: ipo ? 'IPO' : 'EQ', exchange: 'NSE' }] })) }}>
        <p><b>{o.symbol}</b> {num(o.qty)} sold at {price(o.price)} on {day(o.date)}</p>
        {ipo && <p className="hint">{ipo.name} listed on {day(ipo.listed)}. Filled in with the IPO price.</p>}
        <div className="fields">
          <label>Bought on<input type="date" required max={o.date} min="2013-01-02" value={d} onChange={(e) => setD(e.target.value)} /></label>
          <label>Price each<input type="number" required min="0" step="any" value={p} onChange={(e) => setP(e.target.value)} /></label>
          <button className="btn">{ipo ? 'Add as IPO allotment' : 'Add buy'}</button>
        </div>
      </form>
    </li>
  )
}

export function SettingsDialog({ book, fund, update, onClose }: { book: Book; fund: Fund; update: Update; onClose: () => void }) {
  const [sure, setSure] = useState(false)
  const backup = () => save('boring-twin-backup.json', JSON.stringify(book), 'application/json')
  return (
    <Dialog title="Settings" onClose={onClose}>
      <div className="form">
        <label>Margin for futures and sold options: {book.marginPct}% of contract value
          <input type="range" min="8" max="40" value={book.marginPct} onChange={(e) => update({ marginPct: +e.target.value })} />
          <small>Tradebooks do not say how much margin was blocked, so the twin needs an estimate of the cash you tied up. Bought options use the premium you paid.</small>
        </label>
        <div><h3>The twin's fund</h3><p>{fund.name}. NAV {price(fund.d.at(-1)![1])} on {day(fund.d.at(-1)![0])}.</p></div>
        <div><h3>Your data</h3><p>Trades, ratings and guesses are stored only in this browser. To move them, save a backup and drop it into Add trades on the other device.</p>
          <div className="row">{!PREVIEW && <button className="btn" onClick={backup}>Save backup</button>}
            {sure ? <button className="btn danger" onClick={() => { update(EMPTY); onClose() }}>Yes, delete everything</button> : <button className="btn" onClick={() => setSure(true)}>Delete everything</button>}</div>
        </div>
      </div>
    </Dialog>
  )
}
export function save(name: string, body: string, type: string) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([body], { type })); a.download = name; a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 2000)
}
