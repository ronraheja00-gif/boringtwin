import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react'

const P: Record<string, string> = {
  wallet: 'M4 7.5A2.5 2.5 0 0 1 6.5 5H18v3M4 7.5V17a2.5 2.5 0 0 0 2.5 2.5H20V8H6.5A2.5 2.5 0 0 1 4 7.5ZM16 13.8h.01',
  twin: 'M8.5 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM15.5 11a3 3 0 1 0 0-6M3 19c.4-3.2 2.4-5 5.5-5s5.100 1.800 5.500 5M16 14.100c2.800.200 4.600 1.900 5 4.900',
  gap: 'M8 19V5M4.500 8.500 8 5l3.500 3.500M16 5v14M12.500 15.500 16 19l3.500-3.500',
  fund: 'M4 19V9M9.300 19V5M14.700 19v-7M20 19V8',
  warn: 'M12 4 2.800 19.500h18.400L12 4ZM12 10v4.500M12 17h.01',
  tune: 'M6 4v7M6 15v5M12 4v3M12 11v9M18 4v9M18 17v3M4 13h4M10 9h4M16 15h4',
  plus: 'M12 5v14M5 12h14', close: 'M6 6l12 12M18 6 6 18', chev: 'M7 10l5 5 5-5', left: 'M14.500 6l-6 6 6 6', right: 'M9.500 6l6 6-6 6',
  up: 'M7 17 17 7M9 7h8v8', down: 'M7 7l10 10M17 9v8H9', file: 'M7 3.500h7l4 4V20.500H7zM14 3.500V8h4M10 13h5M10 16.500h5', search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14ZM20 20l-4-4', trash: 'M5 7h14M10 7V4.500h4V7M7 7l1 13h8l1-13', check: 'M5 12.500l4.500 4.500L19 7.500', out: 'M12 4v11M7.500 10.500 12 15l4.500-4.500M5 19.500h14', sort: 'M8 10l4-4 4 4M8 14l4 4 4-4',
}
export const Icon = ({ n, s = 18 }: { n: keyof typeof P | string; s?: number }) => (
  <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={P[n]} /></svg>
)
export const Logo = () => (
  <svg width="26" height="22" viewBox="0 0 26 22" fill="none" strokeWidth="2.600" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M2 19 24 3" stroke="var(--twin)" /><path d="m2 13 6-7 5 8 5-3 6 5" stroke="var(--you)" />
  </svg>
)
export function Pills<T extends string>({ value, options, onChange, label }: { value: T; options: [T, string][]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="pills" role="group" aria-label={label}>
      {options.map(([v, t]) => <button key={v} type="button" aria-pressed={v === value} onClick={() => onChange(v)}>{t}</button>)}
    </div>
  )
}
export const Delta = ({ v, children }: { v: number; children: ReactNode }) => {
  const flat = Math.abs(v) < 0.5
  return <span className={'delta ' + (flat ? '' : v > 0 ? 'good' : 'bad')}>{children}{!flat && <Icon n={v > 0 ? 'up' : 'down'} s={13} />}</span>
}
export const Chip = ({ gap }: { gap: number }) => Math.abs(gap) < 0.5 ? <span className="chip">Level</span> : gap > 0 ? <span className="chip good">Ahead</span> : <span className="chip bad">Behind</span>

export function Dialog({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { const d = ref.current!; if (!d.open) d.showModal(); return () => d.close() }, [])
  return (
    <dialog ref={ref} className={wide ? 'wide' : ''} aria-label={title} onCancel={(e) => { e.preventDefault(); onClose() }} onMouseDown={(e) => { if (e.target === ref.current) onClose() }}>
      <div className="sheet">
        <header><h2>{title}</h2><button type="button" className="round" aria-label="Close" onClick={onClose}><Icon n="close" /></button></header>
        {children}
      </div>
    </dialog>
  )
}
export const Sure = ({ value, onPick, labels }: { value?: number; onPick: (n: number) => void; labels: string[] }) => (
  <div className="sure" role="group" aria-label="How sure were you?">
    {labels.map((l, i) => <button type="button" key={l} aria-pressed={value === i + 1} onClick={() => onPick(i + 1)}><i style={{ height: 5 + i * 5, '--n': i + 1 } as CSSProperties} />{l}</button>)}
  </div>
)
