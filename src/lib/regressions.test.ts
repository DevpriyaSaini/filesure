/**
 * Regression tests for three issues found in manual testing.
 * Each case starts from the real sample file and changes only the field named in the report.
 */
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { processFilings, processJsonText } from './process'
import type { CompanyData, ProcessResult } from './types'

const SAMPLE_TEXT = readFileSync(new URL('../../filings.json', import.meta.url), 'utf8')

function ok(result: ProcessResult): CompanyData {
  if (!result.ok) throw new Error(`Expected success, got: ${result.error.title}`)
  return result.data
}

/** The sample with one record's field replaced. Never touches the original file. */
function sampleWith(id: string, field: string, value: unknown): CompanyData {
  const json = JSON.parse(SAMPLE_TEXT) as { filings: Array<Record<string, unknown>> }
  for (const f of json.filings) if (f.id === id) f[field] = value
  return ok(processFilings(json))
}

const codes = (d: CompanyData) => d.issues.map((i) => i.code)
const row = (d: CompanyData, label: string) => d.financials.find((r) => r.fy.label === label)!

describe('regression 1: revenue and profit are validated independently', () => {
  const d = sampleWith('S1266', 'profit', 'N/A')

  it('keeps FY 2024-25 revenue when its profit is "N/A"', () => {
    expect(row(d, '2024-25')).toMatchObject({ status: 'reported', revenue: 112_460_000, profit: null, margin: null, sourceId: 'S1266' })
    expect(row(d, '2024-25').revenueChange).toBeCloseTo(0.2622, 4)
  })

  it('still corrects FY 2023-24, because FY 2024-25 revenue is still a neighbour', () => {
    expect(d.stats.valuesCorrected).toBe(1)
    expect(row(d, '2023-24')).toMatchObject({ revenue: 89_100_000, profit: 7_700_000 })
    expect(row(d, '2023-24').correction?.toUnit).toBe('crores')
    expect(codes(d)).not.toContain('unit-suspect')
  })

  it('keeps the revenue trend and story intact', () => {
    expect(d.summary.growthStreak).toBe(4)
    expect(d.summary.story[0]).toBe('Revenue grew from ₹18.4 L in FY 2016-17 to ₹11.25 Cr in FY 2024-25.')
    expect(d.summary.yearsWithProfit).toBe(7)
  })

  it('records the missing profit once, quoting what was written', () => {
    const issue = d.issues.find((i) => i.code === 'figure-missing')!
    expect(issue.title).toBe('FY 2024-25 profit is not given')
    expect(issue.found).toContain('unreadable "N/A"')
    expect(issue.found).toContain('₹11.25 Cr')
    expect(codes(d)).not.toContain('missing-values')
  })

  it('shows the event with revenue and a clear "not given" for profit', () => {
    const ev = d.events.find((e) => e.key === 'S1266')!
    expect(ev.detail).toBe('Revenue ₹11.25 Cr (up 26.2% on the year before), profit not given.')
    expect(ev.flags.map((f) => f.text)).toContain('Profit not given in this filing')
  })

  it('works the other way round: an unreadable revenue keeps the profit', () => {
    const r = sampleWith('S1266', 'revenue', 'N/A')
    expect(row(r, '2024-25')).toMatchObject({ status: 'reported', revenue: null, profit: 10_230_000, revenueChange: null })
    expect(r.summary.profitableYears).toBe(6)
  })
})

describe('regression 2: a repayment that does not match its loan is not settled', () => {
  const d = sampleWith('S1190', 'amount_inr', 15_000_000)

  it('marks the loan status as uncertain, not repaid', () => {
    expect(d.summary.loanStatus).toBe('uncertain')
    expect(d.summary.loans).toEqual({ taken: 12_000_000, repaid: 0, outstanding: 12_000_000 })
  })

  it('flags the amount mismatch with evidence', () => {
    const issue = d.issues.find((i) => i.code === 'loan-amount-mismatch')!
    expect(issue.severity).toBe('high')
    expect(issue.title).toBe('Repayment of ₹1.5 Cr does not match the ₹1.2 Cr loan')
    expect(issue.found).toContain('₹30 L more than the loan')
    expect(issue.recordIds).toEqual(['S1102', 'S1190'])
  })

  it('does not claim the amounts agree in the date-conflict note', () => {
    const conflict = d.issues.find((i) => i.code === 'loan-date-conflict')!
    expect(conflict.found).not.toContain('same amount')
    expect(conflict.action).toContain('the lender matches')
  })

  it('describes the timeline event as a recorded repayment with uncertain status', () => {
    const ev = d.events.find((e) => e.kind === 'loan_repaid')!
    expect(ev.title).toBe('Loan repayment recorded: ₹1.5 Cr to Sample Bank')
    expect(ev.flags.some((f) => f.tone === 'warning' && f.text.includes('uncertain'))).toBe(true)
  })

  it('treats a repayment with no amount as uncertain too', () => {
    const n = sampleWith('S1190', 'amount_inr', null)
    expect(n.summary.loanStatus).toBe('uncertain')
    expect(codes(n)).toContain('loan-amount-mismatch')
  })

  it('still settles the loan when the amounts match (the original sample)', () => {
    const s = ok(processJsonText(SAMPLE_TEXT))
    expect(s.summary.loanStatus).toBe('repaid')
    expect(codes(s)).not.toContain('loan-amount-mismatch')
    expect(s.events.find((e) => e.kind === 'loan_repaid')!.title).toBe('Repaid the ₹1.2 Cr Sample Bank loan')
  })
})

describe('regression 3: zero profit is break-even, not profit', () => {
  const company = (profits: number[]) =>
    ok(
      processFilings({
        company: 'Zero Co',
        filings: profits.map((profit, i) => ({
          id: `Z${i}`, form: 'Accounts', filed: `${2021 + i}-10-30`, financial_year: `${2020 + i}-${21 + i}`,
          unit: 'lakhs', revenue: 100 + i * 10, profit,
        })),
      }),
    )

  it('never calls an all-zero history profitable', () => {
    const d = company([0, 0, 0, 0])
    expect(d.summary.profitableYears).toBe(0)
    expect(d.summary.yearsWithProfit).toBe(4)
    expect(d.summary.lossYears).toEqual([])
    expect(d.summary.breakEvenYears.map((y) => y.label)).toEqual(['2020-21', '2021-22', '2022-23', '2023-24'])
    expect(d.summary.story.join(' ')).not.toMatch(/made a profit/)
    expect(d.summary.story[1]).toBe('It broke even, with no profit or loss, in every year on file.')
  })

  it('describes break-even years in plain words on the timeline', () => {
    const d = company([0, 0, 0, 0])
    expect(d.events.every((e) => e.detail.endsWith('broke even (no profit or loss).'))).toBe(true)
    expect(d.events.some((e) => e.title.startsWith('Turned profitable'))).toBe(false)
  })

  it('keeps the story consistent with the profitable-years count when mixed', () => {
    const d = company([10, 0, 20])
    expect(d.summary.profitableYears).toBe(2)
    expect(d.summary.story[1]).toBe('It made a profit in 2 of 3 years and broke even in the other one.')
  })

  it('does not say "profit in every year since" a loss followed by break-even years', () => {
    const d = company([-5, 0, 0])
    expect(d.summary.profitableYears).toBe(0)
    expect(d.summary.story[1]).toBe('After a loss in its first year, it has not made a loss since.')
    expect(d.events.some((e) => e.title.startsWith('Turned profitable'))).toBe(false)
  })

  it('still says "every year" when every year really was profitable', () => {
    const d = company([5, 6, 7])
    expect(d.summary.profitableYears).toBe(d.summary.yearsWithProfit)
    expect(d.summary.story[1]).toBe('It made a profit in every year on file.')
  })
})
