import type { FinancialYear } from './types'

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const MINUS = '\u2212'

const inr = (max: number) =>
  new Intl.NumberFormat('en-IN', { maximumFractionDigits: max, minimumFractionDigits: 0 })
const fmt0 = inr(0)
const fmt1 = inr(1)
const fmt2 = inr(2)

/**
 * Formats rupees the way Indian readers expect:
 * ₹77,000 · ₹18.4 L · ₹2.15 Cr · −₹22.6 L
 */
export function formatINR(rupees: number): string {
  const sign = rupees < 0 ? MINUS : ''
  const abs = Math.abs(rupees)
  // Choose the unit after rounding, so ₹99.97 L reads "₹1 Cr", never "₹100 L".
  if (abs >= 10_000_000 || Math.round(abs / 10_000) >= 1000) return `${sign}₹${fmt2.format(abs / 10_000_000)} Cr`
  if (abs >= 100_000 || Math.round(abs) >= 100_000) return `${sign}₹${fmt1.format(abs / 100_000)} L`
  return `${sign}₹${fmt0.format(abs)}`
}

/** Full rupee figure with Indian digit grouping: ₹1,12,46,00,000. */
export function formatINRFull(rupees: number): string {
  return `${rupees < 0 ? MINUS : ''}₹${fmt0.format(Math.abs(rupees))}`
}

/** Short axis label: ₹4 Cr, ₹50 L. */
export function formatINRAxis(rupees: number): string {
  if (rupees === 0) return '₹0'
  const sign = rupees < 0 ? MINUS : ''
  const abs = Math.abs(rupees)
  if (abs >= 10_000_000 || Math.round(abs / 100_000) >= 100) return `${sign}₹${fmt1.format(abs / 10_000_000)} Cr`
  if (abs >= 100_000 || Math.round(abs) >= 100_000) return `${sign}₹${fmt0.format(abs / 100_000)} L`
  return `${sign}₹${fmt0.format(abs)}`
}

/** 0.0425 → "4.3%" */
export function formatPercent(fraction: number, digits = 1): string {
  const s = (Math.abs(fraction) * 100).toFixed(digits)
  return `${fraction < 0 ? MINUS : ''}${s}%`
}

/** 0.262 → "+26.2%", −0.076 → "−7.6%" */
export function formatChange(fraction: number): string {
  // Round first, then pick the precision, so 99.96% reads "100%", never "100.0%".
  const pct = Math.round(Math.abs(fraction) * 1000) / 10
  const s = pct >= 100 ? pct.toFixed(0) : pct.toFixed(1)
  return `${fraction < 0 ? MINUS : '+'}${s}%`
}

/** "2019-10-29" → "29 Oct 2019" */
export function formatDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number) as [number, number, number]
  return `${d} ${MONTHS[m - 1]} ${y}`
}

/** "2019-10-29" → "Oct 2019" */
export function formatMonth(iso: string): string {
  const [y, m] = iso.split('-').map(Number) as [number, number]
  return `${MONTHS[m - 1]} ${y}`
}

/** "FY 2016-17" */
export function fyLabel(fy: FinancialYear): string {
  return `FY ${fy.label}`
}

/** "FY17": the common short form, named after the year the period ends. */
export function fyShort(fy: FinancialYear): string {
  return `FY${String((fy.startYear + 1) % 100).padStart(2, '0')}`
}

/** Joins names as "A", "A and B", "A, B and C". */
export function joinNames(items: string[]): string {
  if (items.length <= 1) return items[0] ?? ''
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`
}

export function plural(n: number, one: string, many = `${one}s`): string {
  return `${fmt0.format(n)} ${n === 1 ? one : many}`
}
