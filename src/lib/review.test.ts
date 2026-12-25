/**
 * Findings from the senior review. Each test reproduces a defect that existed before the fix.
 */
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { formatChange, formatINR, formatINRAxis } from './format'
import { processFilings, processJsonText } from './process'
import type { CompanyData, ProcessResult } from './types'

const SAMPLE_TEXT = readFileSync(new URL('../../filings.json', import.meta.url), 'utf8')
function ok(result: ProcessResult): CompanyData {
  if (!result.ok) throw new Error(`Expected success, got: ${result.error.title}: ${result.error.message}`)
  return result.data
}
const codes = (d: CompanyData) => d.issues.map((i) => i.code)
const acc = (id: string, fy: string, filed: string, revenue: number, profit: number, unit = 'lakhs') => ({
  id, form: 'Accounts', filed, financial_year: fy, unit, revenue, profit,
})

describe('number formatting at unit boundaries', () => {
  it('rolls ₹99.97 L up to ₹1 Cr instead of printing "₹100 L"', () => {
    expect(formatINR(9_997_000)).toBe('₹1 Cr')
    expect(formatINR(-9_996_000)).toBe('−₹1 Cr')
    expect(formatINR(99_999)).toBe('₹99,999')
    expect(formatINR(99_999.6)).toBe('₹1 L')
    expect(formatINRAxis(9_960_000)).toBe('₹1 Cr')
  })
  it('does not print "+100.0%" next to "+100%"', () => {
    expect(formatChange(0.9996)).toBe('+100%')
    expect(formatChange(0.9994)).toBe('+99.9%')
  })
})

describe('input robustness', () => {
  it('reads a file saved with a byte-order mark (common from Windows editors)', () => {
    expect(processJsonText(`\uFEFF${SAMPLE_TEXT}`).ok).toBe(true)
  })
  it('reads ISO dates that carry a time, as APIs often export', () => {
    const d = ok(processFilings({ company: 'X', filings: [acc('A1', '2020-21', '2021-10-30T10:15:00Z', 10, 1)] }))
    expect(d.filings[0]!.filedOn).toBe('2021-10-30')
    expect(d.stats.recordsSkipped).toBe(0)
  })
})

describe('timeline integrity', () => {
  it('gives every event a unique key even when records share an ID', () => {
    const d = ok(
      processFilings({
        company: 'X',
        filings: [
          { id: 'S1', form: 'Annual return', filed: '2020-11-01', financial_year: '2019-20', shareholders: 2 },
          { id: 'S1', form: 'Annual return', filed: '2020-11-01', financial_year: '2019-20', shareholders: 3 },
        ],
      }),
    )
    const keys = d.events.map((e) => e.key)
    expect(new Set(keys).size).toBe(keys.length)
  })
})

describe('claims made to the reader', () => {
  it('does not say removing an identical duplicate changed any figure', () => {
    const d = ok(processJsonText(SAMPLE_TEXT))
    const dup = d.issues.find((i) => i.code === 'duplicate-record')!
    expect(dup.changesFigures).toBe(false)
    // the overview counts fixes that change figures: units converted, unit corrected, revision applied
    expect(d.issues.filter((i) => i.changesFigures).map((i) => i.code)).toEqual(['mixed-units', 'unit-corrected', 'revised-accounts'])
  })
})

describe('financial-year mapping', () => {
  it('flags accounts filed before their financial year ended', () => {
    const d = ok(
      processFilings({
        company: 'X',
        filings: [acc('A1', '2019-20', '2020-10-30', 100, 10), acc('A2', '2020-21', '2020-06-15', 110, 11), acc('A3', '2021-22', '2022-10-30', 120, 12)],
      }),
    )
    const issue = d.issues.find((i) => i.code === 'filed-before-year-end')
    expect(issue?.recordIds).toEqual(['A2'])
    expect(issue?.found).toContain('31 Mar 2021')
  })
  it('flags negative revenue', () => {
    const d = ok(processFilings({ company: 'X', filings: [acc('A1', '2019-20', '2020-10-30', -5, -1)] }))
    expect(codes(d)).toContain('negative-revenue')
  })
})

describe('performance at the 5 MB limit', () => {
  it('processes ~25,000 filings, many on the same day, in well under a second', () => {
    const filings: unknown[] = [{ id: 'P0', form: 'Incorporation', filed: '1990-05-01', financial_year: null, directors: ['A', 'B'], capital_inr: 100000 }]
    for (let i = 0; i < 12_000; i++) {
      filings.push({ id: `D${i}j`, form: 'Director joined', filed: '2001-01-01', financial_year: null, name: `P${i}` })
      filings.push({ id: `D${i}l`, form: 'Director left', filed: '2001-01-01', financial_year: null, name: `P${i}` })
    }
    for (let y = 1990; y < 2025; y++) filings.push(acc(`A${y}`, `${y}-${String((y + 1) % 100).padStart(2, '0')}`, `${y + 1}-10-30`, 100 + y - 1990, 5))
    const text = JSON.stringify({ company: 'Big', filings })
    expect(text.length).toBeLessThan(5 * 1024 * 1024)
    const t0 = performance.now()
    const d = ok(processJsonText(text))
    const ms = performance.now() - t0
    expect(d.filings.length).toBe(filings.length)
    expect(ms).toBeLessThan(800)
  })
})

describe('the original data stays unchanged', () => {
  it('filings.json matches its published checksum', async () => {
    const { createHash } = await import('node:crypto')
    const bytes = readFileSync(new URL('../../filings.json', import.meta.url))
    expect(createHash('sha256').update(bytes).digest('hex')).toBe('ba2e47f2f4185975d3f34483f1397baf8e0a6db06c57d84d1baddd862dadff1c')
  })

  it('processing does not mutate the parsed input', () => {
    const input = JSON.parse(SAMPLE_TEXT) as unknown
    const before = JSON.stringify(input)
    ok(processFilings(input))
    expect(JSON.stringify(input)).toBe(before)
  })
})
