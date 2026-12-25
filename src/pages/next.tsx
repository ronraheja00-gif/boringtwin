import { useMemo, useState, type FormEvent } from 'react'
import { api, type Model } from '../state'
import type { Book, Plan, Segment } from '../lib/types'
import { valueAt, type Market } from '../lib/engine'
import { cleanSymbol, parseContract, ticker } from '../lib/contracts'
import { fundWindows, recordFor } from '../lib/next'
import { Icon, Pills, Sure } from '../ui/bits'
import { SymbolBox } from './dialogs'
import { day, FELT, inr, pct, plural, signed, SURE } from '../lib/format'

type Update = (p: Partial<Book> | ((b: Book) => Partial<Book>)) => void
const KIND: Record<Segment, string> = { EQ: 'share', FO: 'F&O', IPO: 'IPO' }
const span = (d: number) => (d < 60 ? plural(d, 'day') : d < 700 ? plural(Math.round(d / 30.4), 'month') : `${(d / 365.25).toFixed(1)} years`)

export function Next({ m, book, market, update }: { m: Model | null; book: Book; market: Market; update: Update }) {
  const [kind, setKind] = useState<Segment>('EQ'), [sym, setSym] = useState(''), [amount, setAmount] = useState('25000')
  const [sure, setSure] = useState(0), [why, setWhy] = useState(''), [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null), [busy, setBusy] = useState(false)
  const nav = market.fund.d, today = nav[nav.length - 1][0]
  const rec = useMemo(() => (m ? recordFor(m.lots, kind, book.ratings, sure, today) : null), [m, kind, book.ratings, sure, today])
  const days = rec?.days ?? 365
  const fund = useMemo(() => fundWindows(nav, days), [nav, days])
  const amt = +amount > 0 ? +amount : 0
  const save = async (e: FormEvent) => {
    e.preventDefault()
    const s = cleanSymbol(sym).replace(/\.NS$/, '')
    setMsg(null)
    if (kind === 'FO' && !parseContract(s)) return setMsg({ ok: false, t: 'Write the contract the way your broker does, like NIFTY27JAN25000CE.' })
    if (kind === 'EQ') {
      setBusy(true)
      try { await api('/api/price?symbol=' + encodeURIComponent(ticker(s))) } catch (x: any) { return setMsg({ ok: false, t: x.status === 404 || x.status === 400 ? `No NSE or BSE share called ${s}. Pick one from the list.` : x.message }) } finally { setBusy(false) }
    }
    const plan: Plan = { id: crypto.randomUUID?.() ?? String(Math.random()), date: new Date(Date.now() + 19800e3).toISOString().slice(0, 10), kind, symbol: s, amount: amt, sure, why: why.trim() }
    update((b) => ({ plans: [plan, ...(b.plans || [])] }))
    setMsg({ ok: true, t: `Saved ${s}. Come back to see how it did.` }); setSym(''); setWhy(''); setSure(0)
  }
  const top = Math.max(1, ...(rec?.buckets.map((b) => b.n) || []))
  return <>
    <div className="deck next">
      <form className="card plan" onSubmit={save}>
        <header><h2>What are you about to do?</h2><span className="beta">Beta</span></header>
        <Pills label="What is it" value={kind} onChange={(v) => { setKind(v); setMsg(null) }} options={[['EQ', 'Buy shares'], ['FO', 'Trade F&O'], ['IPO', 'Apply for an IPO']]} />
        <div className="two-up"><SymbolBox value={sym} onChange={setSym} kind={kind} />
        <label>{kind === 'FO' ? 'Premium or margin' : 'Money you will put in'}<input type="number" required min="1" step="any" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} /></label></div>
        <div className="ask"><p>How sure are you that it will beat the index fund?</p><Sure value={sure} labels={SURE} onPick={setSure} /></div>
        <label>Why now?<input value={why} maxLength={140} onChange={(e) => setWhy(e.target.value)} placeholder="One line for your later self" /></label>
        {msg && <p role="status" className={'note ' + (msg.ok ? 'good' : 'bad')}><Icon n={msg.ok ? 'check' : 'warn'} /> {msg.t}</p>}
        <button className="btn main" disabled={!sure || !amt || busy}>{busy ? 'Checking the symbol' : 'Save this plan'}</button>
        <p className="hint">Nothing is bought or blocked. Place the trade with your broker as usual.</p>
      </form>
      <section className="card" aria-live="polite"><header><h2>Your past {KIND[kind]} trades</h2></header>
        {rec ? <>
          <p className="big">{rec.beat} of {rec.n}</p><p>beat the index fund over the same days.</p>
          <ul className="calib plain">{rec.buckets.map((b) => <li key={b.label}><span>{b.label}</span><div className="track">{b.n > 0 && <i style={{ width: `max(3px, ${(b.n / top) * 100}%)` }} />}</div><b>{b.n}</b></li>)}</ul>
          <dl className="record"><div><dt>Your middle result on {inr(amt)}</dt><dd>{signed(rec.mid * amt)}</dd></div><div><dt>Your worst result on {inr(amt)}</dt><dd>{signed(rec.worst * amt)}</dd></div></dl>
          <p className="foot">{!sure ? 'Pick how sure you are to see how that feeling did before.' : rec.sureN ? `When you were ${FELT[sure - 1]} before, ${rec.sureBeat} of ${rec.sureN} beat the fund.` : `You have not rated a past ${KIND[kind]} trade as ${FELT[sure - 1]} yet.`}</p>
        </> : <><p>You have no {KIND[kind]} trades here yet, so there is no record to show.</p><p className="hint">Import your tradebook to see how trades like this went for you.</p></>}
      </section>
      <section className="card"><header><h2>The same money in the fund</h2></header>
        {fund && <><p className="big">{pct(fund.up, 0)}</p><p>of all stretches of {span(days)} since {nav[0][0].slice(0, 4)} ended higher.</p>
          <dl className="record"><div><dt>Poor stretch</dt><dd>{signed(fund.low * amt)}</dd></div><div><dt>Middle stretch</dt><dd>{signed(fund.mid * amt)}</dd></div><div><dt>Good stretch</dt><dd>{signed(fund.high * amt)}</dd></div></dl>
          <p className="hint">{rec ? `${span(days)[0].toUpperCase() + span(days).slice(1)} is how long you usually hold ${KIND[kind]} trades.` : 'Shown for one year.'} One in ten stretches was worse than the poor one, and one in ten better than the good one.</p></>}
        <p className="foot">This is the past, not a prediction.</p>
      </section>
    </div>
    <Plans book={book} market={market} update={update} />
  </>
}

function Plans({ book, market, update }: { book: Book; market: Market; update: Update }) {
  const plans = book.plans || [], nav = market.fund.d, end = nav[nav.length - 1]
  const set = (id: string, did: Plan['did']) => update((b) => ({ plans: (b.plans || []).map((p) => (p.id === id ? { ...p, did } : p)) }))
  return (
    <section className="positions"><header><h2>Saved plans</h2><span className="pager">{plans.length ? plural(plans.length, 'plan') : ''}</span></header>
      {!plans.length ? <p className="hint">Save a plan and it stays here, next to what the fund has done since that day.</p> :
        <div className="scroll"><table><thead><tr><th>Plan</th><th>Saved</th><th>How sure</th><th className="n">Money</th><th className="n">The trade since</th><th className="n">The fund since</th><th>What you did</th><th><span className="sr">Delete</span></th></tr></thead>
          <tbody>{plans.map((p) => {
            const fresh = p.date >= end[0], a = valueAt(nav, p.date)
            const c = p.kind === 'EQ' ? market.prices[ticker(p.symbol)]?.c : null, s = c?.length ? valueAt(c, p.date) : null
            const none = <small>{fresh ? 'After the next close' : 'No price'}</small>
            return <tr key={p.id}><td><b>{p.symbol}</b><small className="why" title={p.why}>{p.why || KIND[p.kind]}</small></td><td>{day(p.date)}</td><td>{SURE[p.sure - 1]}</td><td className="n">{inr(p.amount)}</td>
              <td className="n">{p.kind !== 'EQ' ? <small>Not tracked for {KIND[p.kind]}</small> : fresh || !s ? none : signed(p.amount * (c![c!.length - 1][1] / s - 1))}</td>
              <td className="n">{fresh || !a ? none : signed(p.amount * (end[1] / a - 1))}</td>
              <td><Pills label={`What you did about ${p.symbol}`} value={p.did || ''} onChange={(v) => set(p.id, v as Plan['did'])} options={[['bought', 'Went ahead'], ['skipped', 'Skipped it']]} /></td>
              <td><button type="button" className="round sm" aria-label={`Delete plan for ${p.symbol}`} onClick={() => update((b) => ({ plans: (b.plans || []).filter((x) => x.id !== p.id) }))}><Icon n="trash" s={15} /></button></td></tr>
          })}</tbody></table></div>}
    </section>
  )
}
