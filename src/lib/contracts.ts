// Reads NSE/BSE contract names: NIFTY24JAN21500CE, BANKNIFTY2410347000PE, RELIANCE24JANFUT.
const MON = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC']
const M = MON.join('|')
export interface Contract { under: string; kind: 'CE' | 'PE' | 'FUT'; strike: number; expiry: string }

/** Last weekday of a month. NSE moved monthly expiry from Thursday to Tuesday in September 2025. */
export function monthlyExpiry(y: number, m: number, bse = false): string {
  const dow = bse ? (y > 2025 || (y === 2025 && m >= 8) ? 4 : 5) : (y > 2025 || (y === 2025 && m >= 8) ? 2 : 4)
  const d = new Date(Date.UTC(y, m + 1, 0))
  while (d.getUTCDay() !== dow) d.setUTCDate(d.getUTCDate() - 1)
  return d.toISOString().slice(0, 10)
}
export function parseContract(symbol: string, expiry?: string): Contract | null {
  const s = symbol.toUpperCase().replace(/\s+/g, '')
  const bse = /^(SENSEX|BANKEX)/.test(s)
  let r = s.match(new RegExp(`^([A-Z0-9&-]+?)(\\d{2})(${M})(\\d+(?:\\.\\d+)?)(CE|PE)$`))
  if (r) return { under: r[1], kind: r[5] as 'CE', strike: +r[4], expiry: expiry || monthlyExpiry(2000 + +r[2], MON.indexOf(r[3]), bse) }
  r = s.match(new RegExp(`^([A-Z0-9&-]+?)(\\d{2})(${M})FUT$`))
  if (r) return { under: r[1], kind: 'FUT', strike: 0, expiry: expiry || monthlyExpiry(2000 + +r[2], MON.indexOf(r[3]), bse) }
  r = s.match(/^([A-Z&-]+?)(\d{2})([1-9OND])(\d{2})(\d+(?:\.\d+)?)(CE|PE)$/)
  if (r) {
    const m = '123456789OND'.indexOf(r[3]) + 1
    return { under: r[1], kind: r[6] as 'CE', strike: +r[5], expiry: expiry || `20${r[2]}-${String(m).padStart(2, '0')}-${r[4]}` }
  }
  return null
}
const INDEX: Record<string, string> = { NIFTY: '^NSEI', BANKNIFTY: '^NSEBANK', FINNIFTY: 'NIFTY_FIN_SERVICE.NS', MIDCPNIFTY: 'NIFTY_MID_SELECT.NS', SENSEX: '^BSESN', BANKEX: 'BSE-BANK.BO' }
const RENAMED: Record<string, string> = { ZOMATO: 'ETERNAL', MINDTREE: 'LTIM', LTI: 'LTIM', CADILAHC: 'ZYDUSLIFE', MOTHERSUMI: 'MOTHERSON', ADANITRANS: 'ADANIENSOL', SRTRANSFIN: 'SHRIRAMFIN', IBULHSGFIN: 'SAMMAANCAP', INFRATEL: 'INDUSTOWER', LT_TECH: 'LTTS' }
export const cleanSymbol = (s: string) => s.toUpperCase().trim().replace(/^(NSE|BSE):/, '').replace(/-(EQ|BE|BZ|SM|ST|T|B|A)$/, '')
/** Yahoo Finance ticker for an exchange symbol. */
export function ticker(symbol: string, exchange?: string): string {
  const s = cleanSymbol(symbol)
  if (INDEX[s]) return INDEX[s]
  if (/\.(NS|BO)$/.test(s)) return s
  return (RENAMED[s] || s) + (exchange === 'BSE' ? '.BO' : '.NS')
}
