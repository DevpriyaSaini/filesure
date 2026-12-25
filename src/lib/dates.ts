import type { FinancialYear } from './types'

export interface ParsedDate {
  iso: string
  /** True when the input was already a strict ISO date (yyyy-mm-dd). */
  wasIso: boolean
  /** True for day-first dates like 05/06/2019, where day and month could be swapped. */
  ambiguous: boolean
}

const pad2 = (n: number) => String(n).padStart(2, '0')

function isRealDate(y: number, m: number, d: number): boolean {
  if (y < 1800 || y > 2200 || m < 1 || m > 12 || d < 1) return false
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate()
  return d <= daysInMonth
}

function build(y: number, m: number, d: number, input: string, ambiguous = false): ParsedDate | null {
  if (!isRealDate(y, m, d)) return null
  const iso = `${y}-${pad2(m)}-${pad2(d)}`
  return { iso, wasIso: iso === input, ambiguous }
}

/**
 * Reads a filing date. Accepts ISO (2019-10-29), day-first as used in India
 * (29/10/2019, 29-10-2019, 29.10.2019) and year-first with slashes (2019/10/29).
 * Returns null for anything else, including impossible dates like 31/02/2020.
 */
export function parseDate(input: unknown): ParsedDate | null {
  if (typeof input !== 'string') return null
  const s = input.trim()

  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s) ?? /^(\d{4})\/(\d{1,2})\/(\d{1,2})$/.exec(s)
  if (m) return build(Number(m[1]), Number(m[2]), Number(m[3]), s)

  // ISO date-time, as exported by many systems: the filing date is the date as written (no time-zone shift).
  m = /^(\d{4})-(\d{2})-(\d{2})[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?$/.exec(s)
  if (m) return build(Number(m[1]), Number(m[2]), Number(m[3]), s)

  m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(s)
  if (m) {
    const d = Number(m[1])
    const mo = Number(m[2])
    return build(Number(m[3]), mo, d, s, d <= 12 && mo <= 12 && d !== mo)
  }
  return null
}

const toUtc = (iso: string) => Date.parse(`${iso}T00:00:00Z`)

/** Whole days from a to b (negative when b is earlier). */
export function daysBetween(a: string, b: string): number {
  return Math.round((toUtc(b) - toUtc(a)) / 86_400_000)
}

export function midpoint(a: string, b: string): string {
  return new Date((toUtc(a) + toUtc(b)) / 2).toISOString().slice(0, 10)
}

export function fyFromStart(startYear: number): FinancialYear {
  return { startYear, label: `${startYear}-${pad2((startYear + 1) % 100)}` }
}

/**
 * Reads a financial-year label such as "2016-17", "FY 2016-17" or "2016-2017".
 * The second year must follow the first.
 */
export function parseFinancialYear(input: unknown): FinancialYear | null {
  if (typeof input !== 'string') return null
  const m = /^(?:FY\s*)?(\d{4})\s*[-–/]\s*(\d{2}|\d{4})$/i.exec(input.trim())
  if (!m) return null
  const start = Number(m[1])
  const endRaw = m[2]!
  const end = endRaw.length === 2 ? Math.floor(start / 100) * 100 + Number(endRaw) : Number(endRaw)
  const expected = start + 1
  // "1999-00" style labels roll over the century
  if (end !== expected && !(endRaw.length === 2 && end + 100 === expected)) return null
  return fyFromStart(start)
}

/** The financial year (April to March) a date falls in. */
export function fyForDate(iso: string): FinancialYear {
  const [y, m] = iso.split('-').map(Number) as [number, number]
  return fyFromStart(m >= 4 ? y : y - 1)
}

/** Last day of a financial year, e.g. 2017-03-31 for 2016-17. */
export function fyEndDate(fy: FinancialYear): string {
  return `${fy.startYear + 1}-03-31`
}
