import { useMemo, useState } from 'react'
import type { Lot } from '../lib/types'
import { Chip, Icon, Pills } from '../ui/bits'
import { day, num, price, signed, inr, signedPct } from '../lib/format'

type Key = 'symbol' | 'open' | 'put' | 'pnl' | 'twinPnl' | 'gap'
type Filter = 'All' | 'Ahead' | 'Behind' | 'Open' | 'Closed'
export function LotTable({ lots, title, size = 8, onRemove }: { lots: Lot[]; title: string; size?: number; onRemove?: (l: Lot) => void }) {
  const [f, setF] = useState<Filter>('All'), [q, setQ] = useState(''), [page, setPage] = useState(0)
  const [sort, setSort] = useState<{ k: Key; up: boolean }>({ k: 'open', up: false })
  const rows = useMemo(() => {
    const s = q.trim().toLowerCase()
    return lots.filter((l) => (f === 'All' || (f === 'Ahead' ? l.gap > 0 : f === 'Behind' ? l.gap < 0 : f === 'Open' ? !l.close : !!l.close)) && (!s || l.symbol.toLowerCase().includes(s) || l.name.toLowerCase().includes(s)))
      .sort((a, b) => { const x = a[sort.k], y = b[sort.k]; return (x < y ? -1 : x > y ? 1 : 0) * (sort.up ? 1 : -1) })
  }, [lots, f, q, sort])
  const pages = Math.max(1, Math.ceil(rows.length / size)), p = Math.min(page, pages - 1)
  const H = ({ k, children, n }: { k: Key; children: string; n?: boolean }) => (
    <th className={n ? 'n' : ''} aria-sort={sort.k === k ? (sort.up ? 'ascending' : 'descending') : 'none'}>
      <button type="button" onClick={() => setSort({ k, up: sort.k === k ? !sort.up : k === 'symbol' })}>{children}<Icon n="sort" s={13} /></button>
    </th>
  )
  return (
    <section className="positions">
      <header>
        <h2>{title}</h2>
        <Pills label="Show" value={f} onChange={(v) => { setF(v); setPage(0) }} options={[['All', 'All'], ['Ahead', 'Ahead of twin'], ['Behind', 'Behind twin'], ['Open', 'Still held'], ['Closed', 'Sold']]} />
        <label className="search"><Icon n="search" s={16} /><input value={q} onChange={(e) => { setQ(e.target.value); setPage(0) }} placeholder="Find a symbol" aria-label="Find a symbol" /></label>
        <span className="pager">{rows.length ? `${p * size + 1} to ${Math.min(rows.length, (p + 1) * size)} of ${num(rows.length)}` : 'None'}
          <button type="button" aria-label="Previous page" disabled={p === 0} onClick={() => setPage(p - 1)}><Icon n="left" /></button><button type="button" aria-label="Next page" disabled={p >= pages - 1} onClick={() => setPage(p + 1)}><Icon n="right" /></button></span>
      </header>
      <div className="scroll">
        <table>
          <thead><tr><H k="symbol">Symbol</H><H k="open">Bought</H><th>Sold</th><th className="n">Quantity</th><H k="put" n>Money used</H><H k="pnl" n>You made</H><H k="twinPnl" n>Twin made, same days</H><H k="gap" n>Gap</H><th>Result</th>{onRemove && <th><span className="sr">Remove</span></th>}</tr></thead>
          <tbody>
            {rows.slice(p * size, (p + 1) * size).map((l, i) => (
              <tr key={l.key + l.close + l.qty + i}>
                <td><b>{l.symbol}</b><small>{l.segment === 'FO' ? (l.short ? 'F&O, sold first' : 'F&O') : l.segment === 'IPO' ? 'IPO allotment' : l.name !== l.symbol ? l.name : 'Shares'}</small></td>
                <td>{day(l.open)}<small>at {price(l.entry)}</small></td>
                <td>{l.close ? day(l.close) : 'Still held'}<small>{l.settled ? 'expired at' : l.close ? 'at' : l.unpriced ? 'no price, at cost' : 'now'} {!l.unpriced || l.close ? price(l.exit) : ''}</small></td>
                <td className="n">{num(l.qty)}</td><td className="n">{inr(l.put)}</td>
                <td className="n">{signed(l.pnl)}<small>{signedPct(l.pnl / (l.put || 1))}</small></td>
                <td className="n">{signed(l.twinPnl)}<small>{signedPct(l.twinPnl / (l.put || 1))}</small></td>
                <td className="n"><b>{signed(l.gap)}</b></td><td><Chip gap={l.gap} /></td>
                {onRemove && <td><button type="button" className="round sm" aria-label={`Remove ${l.symbol} bought ${day(l.open)}`} onClick={() => onRemove(l)}><Icon n="trash" s={15} /></button></td>}
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={10} className="none">Nothing matches. Clear the search or choose All.</td></tr>}
          </tbody>
        </table>
      </div>
    </section>
  )
}
