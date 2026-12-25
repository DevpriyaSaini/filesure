import { describe, expect, it } from 'vitest'
import { daysBetween, fyForDate, parseDate, parseFinancialYear } from './dates'
import { formatChange, formatDate, formatINR, formatINRFull, formatPercent, fyShort, joinNames } from './format'
import { parseAmount, parseUnit, toRupees } from './money'

describe('parseDate', () => {
  it('reads ISO dates as they are', () => {
    expect(parseDate('2019-10-29')).toEqual({ iso: '2019-10-29', wasIso: true, ambiguous: false })
  })
  it('reads day-first dates, the Indian convention', () => {
    expect(parseDate('29/10/2019')).toEqual({ iso: '2019-10-29', wasIso: false, ambiguous: false })
    expect(parseDate('29-10-2019')?.iso).toBe('2019-10-29')
    expect(parseDate('29.10.2019')?.iso).toBe('2019-10-29')
  })
  it('marks day-first dates that could be read either way', () => {
    expect(parseDate('05/06/2019')).toEqual({ iso: '2019-06-05', wasIso: false, ambiguous: true })
    expect(parseDate('06/06/2019')?.ambiguous).toBe(false)
  })
  it('rejects impossible or unreadable dates', () => {
    expect(parseDate('31/02/2020')).toBeNull()
    expect(parseDate('2020-13-01')).toBeNull()
    expect(parseDate('last Tuesday')).toBeNull()
    expect(parseDate(20191029)).toBeNull()
    expect(parseDate(null)).toBeNull()
  })
})

describe('financial years', () => {
  it('reads common labels', () => {
    expect(parseFinancialYear('2016-17')).toEqual({ label: '2016-17', startYear: 2016 })
    expect(parseFinancialYear('FY 2016-17')?.label).toBe('2016-17')
    expect(parseFinancialYear('2016-2017')?.label).toBe('2016-17')
    expect(parseFinancialYear('1999-00')?.label).toBe('1999-00')
  })
  it('rejects years that do not follow on', () => {
    expect(parseFinancialYear('2016-18')).toBeNull()
    expect(parseFinancialYear('2016')).toBeNull()
  })
  it('maps dates to April–March years', () => {
    expect(fyForDate('2016-07-11').label).toBe('2016-17')
    expect(fyForDate('2017-03-31').label).toBe('2016-17')
    expect(fyForDate('2017-04-01').label).toBe('2017-18')
  })
  it('counts days', () => {
    expect(daysBetween('2019-06-30', '2020-01-20')).toBe(204)
  })
})

describe('money', () => {
  it('reads units in common spellings', () => {
    expect(parseUnit('lakhs')).toBe('lakhs')
    expect(parseUnit('Lacs')).toBe('lakhs')
    expect(parseUnit('Cr.')).toBe('crores')
    expect(parseUnit('INR')).toBe('rupees')
    expect(parseUnit('millions')).toBeNull()
  })
  it('converts to whole rupees without floating-point noise', () => {
    expect(toRupees(1124.6, 'lakhs')).toBe(112_460_000)
    expect(toRupees(0.54, 'crores')).toBe(5_400_000)
    expect(toRupees(1_840_000, 'rupees')).toBe(1_840_000)
  })
  it('reads numbers written as text', () => {
    expect(parseAmount('18,40,000')).toEqual({ value: 1_840_000, fromText: true })
    expect(parseAmount('₹ 4,500')).toEqual({ value: 4500, fromText: true })
    expect(parseAmount(96.4)).toEqual({ value: 96.4, fromText: false })
    expect(parseAmount('about 5')).toBeNull()
    expect(parseAmount(Number.NaN)).toBeNull()
  })
})

describe('formatting', () => {
  it('uses lakh and crore', () => {
    expect(formatINR(1_840_000)).toBe('₹18.4 L')
    expect(formatINR(21_470_000)).toBe('₹2.15 Cr')
    expect(formatINR(112_460_000)).toBe('₹11.25 Cr')
    expect(formatINR(7_700_000)).toBe('₹77 L')
    expect(formatINR(-2_260_000)).toBe('−₹22.6 L')
    expect(formatINR(77_000)).toBe('₹77,000')
    expect(formatINRFull(112_460_000)).toBe('₹11,24,60,000')
  })
  it('formats percentages, changes, dates and years', () => {
    expect(formatPercent(0.0425)).toBe('4.3%')
    expect(formatPercent(-0.114)).toBe('−11.4%')
    expect(formatChange(4.239)).toBe('+424%')
    expect(formatChange(-0.076)).toBe('−7.6%')
    expect(formatDate('2019-10-29')).toBe('29 Oct 2019')
    expect(fyShort({ label: '2016-17', startYear: 2016 })).toBe('FY17')
    expect(joinNames(['A', 'B', 'C'])).toBe('A, B and C')
  })
})
