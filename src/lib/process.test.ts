import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { processFilings, processJsonText } from './process'
import type { CompanyData, ProcessResult } from './types'

const SAMPLE_TEXT = readFileSync(new URL('../../filings.json', import.meta.url), 'utf8')
const sample = () => JSON.parse(SAMPLE_TEXT) as { company: string; filings: Array<Record<string, unknown>> }

function ok(result: ProcessResult): CompanyData {
  if (!result.ok) throw new Error(`Expected success, got: ${result.error.title}`)
  return result.data
}

const codes = (d: CompanyData) => d.issues.map((i) => i.code)
const row = (d: CompanyData, label: string) => d.financials.find((r) => r.fy.label === label)!

describe('the sample file', () => {
  const data = ok(processJsonText(SAMPLE_TEXT))

  it('does not modify the input', () => {
    const input = sample()
    const before = JSON.stringify(input)
    processFilings(input)
    expect(JSON.stringify(input)).toBe(before)
  })

  it('counts records and removes the duplicate', () => {
    expect(data.stats).toEqual({
      recordsInFile: 19, recordsUsed: 18, recordsSkipped: 0, duplicatesRemoved: 1, revisionsMerged: 1, valuesCorrected: 1,
    })
    expect(data.filings.filter((f) => f.id === 'S1081')).toHaveLength(1)
    expect(data.filings.find((f) => f.id === 'S1081')!.filedOn).toBe('2019-10-29')
  })

  it('sorts filings by date', () => {
    const dates = data.filings.map((f) => f.filedOn)
    expect(dates).toEqual([...dates].sort())
  })

  it('produces verified yearly figures in rupees', () => {
    const table = data.financials.map((r) => [r.fy.label, r.status, r.revenue, r.profit, r.sourceId])
    expect(table).toEqual([
      ['2016-17', 'reported', 1_840_000, -310_000, 'S1014'],
      ['2017-18', 'reported', 9_640_000, 410_000, 'S1042'],
      ['2018-19', 'reported', 21_470_000, 1_820_000, 'S1081'],
      ['2019-20', 'reported', 19_830_000, -2_260_000, 'S1129'],
      ['2020-21', 'missing', null, null, null],
      ['2021-22', 'reported', 41_290_000, 2_980_000, 'S1171'],
      ['2022-23', 'reported', 63_800_000, 5_400_000, 'S1204'],
      ['2023-24', 'reported', 89_100_000, 7_700_000, 'S1239'],
      ['2024-25', 'reported', 112_460_000, 10_230_000, 'S1266'],
    ])
  })

  it('computes margins and growth, labelling the change across the gap', () => {
    expect(row(data, '2017-18').revenueChange).toBeCloseTo(4.2391, 4)
    expect(row(data, '2019-20').revenueChange).toBeCloseTo(-0.0764, 4)
    expect(row(data, '2021-22').revenueChange).toBeCloseTo(1.0822, 4)
    expect(row(data, '2021-22').changeSpanYears).toBe(2)
    expect(row(data, '2024-25').margin).toBeCloseTo(0.091, 3)
  })

  it('corrects FY 2023-24 from lakhs to crores and keeps the as-filed values', () => {
    expect(row(data, '2023-24').correction).toEqual({ fromUnit: 'lakhs', toUnit: 'crores', revenueAsFiled: 8.91, profitAsFiled: 0.77 })
    const issue = data.issues.find((i) => i.code === 'unit-corrected')!
    expect(issue.severity).toBe('high')
    expect(issue.changesFigures).toBe(true)
    expect(issue.found).toContain('8.6%')
  })

  it('uses the revised FY 2021-22 filing and records the original', () => {
    expect(row(data, '2021-22').revision).toEqual({
      originalId: 'S1166', originalFiledOn: '2022-10-27', originalRevenue: 40_290_000, originalProfit: 3_150_000,
    })
  })

  it('marks the part-year and the late filing', () => {
    expect(row(data, '2016-17').partialYearMonths).toBe(8.7)
    expect(row(data, '2019-20').filedLate).toBe(true)
    expect(data.financials.filter((r) => r.filedLate)).toHaveLength(1)
  })

  it('records every issue found in the analysis', () => {
    expect(codes(data)).toEqual([
      'mixed-units',
      'unit-corrected',
      'loan-date-conflict',
      // figure-changing issues sort first within a severity; removing an identical duplicate changes no figure
      'revised-accounts',
      'duplicate-record',
      'missing-accounts',
      'missing-annual-returns',
      'out-of-order',
      'filed-late',
      'partial-first-year',
      'shareholder-change-undated',
      'capital-detail-unknown',
    ])
    for (const i of data.issues) {
      expect(i.found.length).toBeGreaterThan(20)
      expect(i.action.length).toBeGreaterThan(10)
    }
  })

  it('flags the loan repaid before it was taken and places it by its ID', () => {
    const issue = data.issues.find((i) => i.code === 'loan-date-conflict')!
    expect(issue.title).toBe('Loan repaid 204 days before it was taken')
    expect(issue.found).toContain('S1171')
    expect(issue.found).toContain('41 days')
    const ev = data.events.find((e) => e.kind === 'loan_repaid')!
    expect(ev.dateUncertain).toBe(true)
    expect(ev.dateLabel).toBe('Between Dec 2022 and Oct 2023 (estimated)')
    const loanTaken = data.events.findIndex((e) => e.kind === 'loan_taken')
    expect(data.events.indexOf(ev)).toBeGreaterThan(loanTaken)
  })

  it('lists the missing annual returns without calling them unfiled', () => {
    const issue = data.issues.find((i) => i.code === 'missing-annual-returns')!
    expect(issue.title).toBe('Annual returns for 6 of 9 years are not in the file')
    expect(issue.found).toContain('FY 2020-21')
  })

  it('builds the summary from processed data', () => {
    const s = data.summary
    expect(s.name).toBe('Tarangini Packaging Private Limited')
    expect(s.incorporatedOn).toBe('2016-07-11')
    expect(s.currentDirectors).toEqual(['Meera Joshi', 'Farah Khan'])
    expect(s.shareholders).toEqual({ count: 5, fy: { label: '2022-23', startYear: 2022 } })
    expect(s.equityRaised).toBe(4_500_000)
    expect(s.loans).toEqual({ taken: 12_000_000, repaid: 12_000_000, outstanding: 0 })
    expect(s.profitableYears).toBe(6)
    expect(s.lossYears.map((y) => y.label)).toEqual(['2016-17', '2019-20'])
    expect(s.growthStreak).toBe(4)
    expect(s.story).toEqual([
      'Revenue grew from ₹18.4 L in FY 2016-17 to ₹11.25 Cr in FY 2024-25.',
      'The setback came in FY 2019-20: revenue fell 7.6% and it made a loss of ₹22.6 L.',
      'Since then revenue has grown in every reported year, with profit margins between 7% and 9%.',
    ])
  })

  it('writes events in business language and merges the same-day board change', () => {
    expect(data.events).toHaveLength(17)
    const board = data.events.filter((e) => e.kind === 'board_change')
    expect(board).toHaveLength(1)
    expect(board[0]!.title).toBe('Board change: Farah Khan replaced Arvind Rao')
    expect(board[0]!.detail).toContain('stayed at 2 directors')
    expect(data.events.find((e) => e.kind === 'funding')!.detail).toBe('15,000 new shares at ₹300 each.')
  })
})

describe('invalid input', () => {
  it('explains empty text', () => {
    const r = processJsonText('   ')
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.error.title).toBe('This file is empty')
  })
  it('points to the line of a JSON syntax error', () => {
    const r = processJsonText('{\n  "company": "X",\n  "filings": [ { "id": 1, } ]\n}')
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.error.message).toMatch(/line 3/)
  })
  it('rejects the wrong shape', () => {
    for (const input of [null, 42, 'text', [], { company: 'X' }, { filings: 'nope' }]) {
      expect(processFilings(input).ok).toBe(false)
    }
  })
  it('skips unusable records and reports them', () => {
    const d = ok(
      processFilings({
        company: 'X',
        filings: [
          'not a record',
          { id: 'A1', form: 'Accounts', filed: 'someday', financial_year: '2020-21', unit: 'lakhs', revenue: 1, profit: 1 },
          { id: 'A2', form: 'Accounts', filed: '2021-10-30', financial_year: '2020-21', unit: 'lakhs', revenue: 10 },
        ],
      }),
    )
    expect(d.stats.recordsSkipped).toBe(2)
    expect(codes(d)).toContain('invalid-records')
    // A2 has revenue but no profit: since the figures are validated independently, its revenue is kept.
    expect(codes(d)).toContain('figure-missing')
    expect(d.financials).toHaveLength(1)
    expect(d.financials[0]).toMatchObject({ revenue: 1_000_000, profit: null, margin: null })
  })
})

describe('edge cases', () => {
  it('handles an empty filings list', () => {
    const d = ok(processFilings({ company: 'Empty Co', filings: [] }))
    expect(d.filings).toHaveLength(0)
    expect(d.financials).toHaveLength(0)
    expect(d.events).toHaveLength(0)
    expect(d.summary.story[0]).toMatch(/no annual accounts/)
  })

  it('names a company with no name', () => {
    const d = ok(processFilings({ filings: [] }))
    expect(d.summary.name).toBe('Unnamed company')
    expect(codes(d)).toContain('missing-company-name')
  })

  it('keeps records that share an ID but disagree, and flags them', () => {
    const d = ok(
      processFilings({
        company: 'X',
        filings: [
          { id: 'S1', form: 'Annual return', filed: '2020-11-01', financial_year: '2019-20', shareholders: 2 },
          { id: 'S1', form: 'Annual return', filed: '2020-11-01', financial_year: '2019-20', shareholders: 3 },
        ],
      }),
    )
    expect(d.filings).toHaveLength(2)
    expect(codes(d)).toContain('conflicting-id')
  })

  it('does not correct a suspicious first or last year, only flags it', () => {
    const acc = (y: number, revenue: number) => ({
      id: `A${y}`, form: 'Accounts', filed: `${y + 1}-10-30`, financial_year: `${y}-${String((y + 1) % 100).padStart(2, '0')}`, unit: 'lakhs', revenue, profit: revenue / 10,
    })
    const d = ok(processFilings({ company: 'X', filings: [acc(2019, 500), acc(2020, 520), acc(2021, 5.4)] }))
    expect(d.stats.valuesCorrected).toBe(0)
    expect(codes(d)).toContain('unit-suspect')
    expect(row(d, '2021-22').revenue).toBe(540_000)
  })

  it('reads text numbers and unknown forms without losing them', () => {
    const d = ok(
      processFilings({
        company: 'X',
        filings: [
          { id: 'B1', form: 'Accounts', filed: '2021-10-30', financial_year: 'FY 2020-21', unit: 'Rs', revenue: '18,40,000', profit: '1,00,000' },
          { id: 'B2', form: 'Registered office moved', filed: '2021-12-01', financial_year: null, city: 'Pune' },
        ],
      }),
    )
    expect(row(d, '2020-21').revenue).toBe(1_840_000)
    expect(codes(d)).toEqual(expect.arrayContaining(['inconsistent-format', 'unknown-form']))
    expect(d.events.find((e) => e.kind === 'other')!.title).toBe('Registered office moved')
  })

  it('stays correct and fast with a very long history', () => {
    const filings: unknown[] = [{ id: 'X0', form: 'Incorporation', filed: '1960-05-01', financial_year: null, directors: ['A', 'B'], capital_inr: 100000 }]
    let revenue = 10
    for (let y = 1960; y < 2025; y++) {
      revenue = Math.round(revenue * 1.08 * 10) / 10
      const fy = `${y}-${String((y + 1) % 100).padStart(2, '0')}`
      filings.push({ id: `X${y}a`, form: 'Accounts', filed: `${y + 1}-10-28`, financial_year: fy, unit: 'lakhs', revenue, profit: revenue / 12 })
      filings.push({ id: `X${y}r`, form: 'Annual return', filed: `${y + 1}-11-28`, financial_year: fy, shareholders: 4 })
      for (let k = 0; k < 6; k++) filings.push({ id: `X${y}e${k}`, form: 'Director joined', filed: `${y + 1}-0${k + 1}-15`, financial_year: null, name: `Person ${y}-${k}` })
    }
    const t0 = performance.now()
    const d = ok(processFilings({ company: 'Long History Ltd', filings }))
    const ms = performance.now() - t0
    expect(d.filings).toHaveLength(filings.length)
    expect(d.financials).toHaveLength(65)
    expect(d.financials.every((r) => r.status === 'reported')).toBe(true)
    expect(d.stats.valuesCorrected).toBe(0)
    expect(codes(d)).not.toContain('missing-annual-returns')
    expect(ms).toBeLessThan(1000)
  })
})
