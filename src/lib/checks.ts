/**
 * Step 4: checks that compare records with each other.
 */
import { idNumber } from './clean'
import { daysBetween, fyEndDate, fyForDate, fyFromStart, midpoint } from './dates'
import { formatDate, formatINR, formatMonth, fyLabel, joinNames, plural } from './format'
import type {
  AnnualReturnFiling, DataIssue, DirectorFiling, Filing, IncorporationFiling, LoanFiling, ShareAllotmentFiling, YearFinancials,
} from './types'

/** A record whose filing date cannot be trusted, with our estimate for ordering. */
export interface DateAdjustment {
  estimate: string
  label: string
  flag: string
}

export interface LoanMatch {
  loanId: string
  /** True only when both amounts are known and equal. */
  settled: boolean
  /** Why the loan cannot be called settled, for the timeline. */
  reason: string | null
}

export interface LoanCheck {
  issues: DataIssue[]
  /** repayment id → the loan it repays */
  matches: Map<string, LoanMatch>
  adjustments: Map<string, DateAdjustment>
}

const sameText = (a: string | null, b: string | null) => (a ?? '').toLowerCase() === (b ?? '').toLowerCase()

export function checkLoans(filings: Filing[]): LoanCheck {
  const issues: DataIssue[] = []
  const matches = new Map<string, LoanMatch>()
  const adjustments = new Map<string, DateAdjustment>()
  const registered = filings.filter((f): f is LoanFiling => f.kind === 'loan_registered')
  const repaid = filings.filter((f): f is LoanFiling => f.kind === 'loan_repaid')
  const used = new Set<string>()

  for (const r of repaid) {
    const candidates = registered.filter((g) => !used.has(g.id) && sameText(g.lender, r.lender))
    const reg = candidates.find((g) => g.amountInr === r.amountInr) ?? candidates[0]
    if (!reg) {
      issues.push({
        code: 'repayment-without-loan',
        severity: 'medium',
        category: 'consistency',
        title: `Repayment ${r.id} has no matching loan`,
        found: `${r.id} records a repayment${r.amountInr ? ` of ${formatINR(r.amountInr)}` : ''}${r.lender ? ` to ${r.lender}` : ''}, but no matching loan is registered in this file.`,
        action: 'Shown on the timeline as recorded.',
        recordIds: [r.id],
        changesFigures: false,
      })
      continue
    }
    used.add(reg.id)
    const amountsKnown = r.amountInr !== null && reg.amountInr !== null
    const settled = amountsKnown && r.amountInr === reg.amountInr
    const reason = settled
      ? null
      : amountsKnown
        ? `Amount differs from the ${formatINR(reg.amountInr!)} loan (${reg.id}), so whether it is fully repaid is uncertain`
        : 'The amount is not given, so whether the loan is fully repaid is uncertain'
    matches.set(r.id, { loanId: reg.id, settled, reason })
    if (!settled) {
      const diff = amountsKnown ? r.amountInr! - reg.amountInr! : 0
      issues.push({
        code: 'loan-amount-mismatch',
        severity: 'high',
        category: 'consistency',
        title: amountsKnown
          ? `Repayment of ${formatINR(r.amountInr!)} does not match the ${formatINR(reg.amountInr!)} loan`
          : `Repayment ${r.id} cannot be checked against its loan`,
        found:
          `${reg.id} registers a ${reg.amountInr !== null ? `${formatINR(reg.amountInr)} ` : ''}loan${reg.lender ? ` from ${reg.lender}` : ''} on ${formatDate(reg.filedOn)}. ` +
          `${r.id} records a repayment${r.amountInr !== null ? ` of ${formatINR(r.amountInr)}` : ' with no amount'}${r.lender ? ` to the same lender` : ''} on ${formatDate(r.filedOn)}.` +
          (amountsKnown ? ` The repayment is ${formatINR(Math.abs(diff))} ${diff > 0 ? 'more' : 'less'} than the loan.` : ''),
        action: 'Not treated as settled. The repayment is shown as recorded, and the loan’s status is marked uncertain until the original filings are checked.',
        recordIds: [reg.id, r.id],
        changesFigures: false,
      })
    }
    if (r.filedOn >= reg.filedOn) continue

    const days = daysBetween(r.filedOn, reg.filedOn)
    const others = filings.filter((f) => f.id !== r.id)
    const pos = neighboursById(r, others)
    const regPos = neighboursById(reg, others.filter((f) => f.id !== reg.id))
    const regFits = regPos && regPos.prev.filedOn <= reg.filedOn && reg.filedOn <= regPos.next.filedOn
    const maxSlip = largestIdSlip(others)

    let estimate = reg.filedOn
    let label = `Date unknown (after ${formatDate(reg.filedOn)})`
    let clue = ''
    if (pos && pos.prev.filedOn <= pos.next.filedOn && pos.prev.filedOn >= reg.filedOn) {
      estimate = midpoint(pos.prev.filedOn, pos.next.filedOn)
      label = `Between ${formatMonth(pos.prev.filedOn)} and ${formatMonth(pos.next.filedOn)} (estimated)`
      clue =
        ` IDs otherwise run almost in date order. ${r.id} sits between ${pos.prev.id} (${formatDate(pos.prev.filedOn)}) and ${pos.next.id} (${formatDate(pos.next.filedOn)}), so it was probably filed in that window.` +
        (regFits ? ` The loan’s own date fits its ID, so the repayment date is the one that looks wrong.` : '') +
        (maxSlip > 0 ? ` This is a clue, not proof: elsewhere in the file IDs are up to ${maxSlip} days out of date order.` : '')
    }
    adjustments.set(r.id, { estimate, label, flag: `Date in the filing (${formatDate(r.filedOn)}) is before the loan was taken` })
    issues.push({
      code: 'loan-date-conflict',
      severity: 'high',
      category: 'chronology',
      title: `Loan repaid ${days} days before it was taken`,
      found:
        `${reg.id} registers a ${reg.amountInr ? formatINR(reg.amountInr) : ''} loan${reg.lender ? ` from ${reg.lender}` : ''} on ${formatDate(reg.filedOn)}. ` +
        (settled
          ? `${r.id} records the same loan, for the same amount, as repaid on ${formatDate(r.filedOn)}.`
          : `${r.id} records a repayment to the same lender on ${formatDate(r.filedOn)}.`) + clue,
      action:
        `Kept the repayment, since ${settled ? 'both records agree on lender and amount' : 'the lender matches'}, but did not trust its date. It is placed after the loan on the timeline` +
        `${label.startsWith('Between') ? ` (${label.replace(' (estimated)', '').replace(/^Between/, 'between')})` : ''}, marked as uncertain, and the loan’s length is not calculated.`,
      recordIds: [reg.id, r.id],
      changesFigures: false,
    })
  }
  return { issues, matches, adjustments }
}

/** The records with the nearest lower and higher numeric IDs. */
function neighboursById(f: Filing, others: Filing[]): { prev: Filing; next: Filing } | null {
  const n = idNumber(f.id)
  if (n === null) return null
  let prev: Filing | null = null
  let next: Filing | null = null
  for (const o of others) {
    const m = idNumber(o.id)
    if (m === null) continue
    if (m < n && (!prev || m > idNumber(prev.id)!)) prev = o
    if (m > n && (!next || m < idNumber(next.id)!)) next = o
  }
  return prev && next ? { prev, next } : null
}

/** Largest number of days by which a higher ID is dated before the ID just below it. */
function largestIdSlip(filings: Filing[]): number {
  const withIds = filings.filter((f) => idNumber(f.id) !== null).sort((a, b) => idNumber(a.id)! - idNumber(b.id)!)
  let max = 0
  for (let i = 1; i < withIds.length; i++) {
    const slip = daysBetween(withIds[i]!.filedOn, withIds[i - 1]!.filedOn)
    if (slip > max) max = slip
  }
  return max
}

export interface BoardCheck {
  initial: string[]
  current: string[]
  issues: DataIssue[]
}

/** Walks director changes from incorporation onwards. */
export function checkBoard(filings: Filing[]): BoardCheck {
  const issues: DataIssue[] = []
  const inc = filings.find((f): f is IncorporationFiling => f.kind === 'incorporation')
  const initial = inc?.directors ?? []
  const board = new Map(initial.map((n) => [n.toLowerCase(), n]))
  for (const f of filings) {
    if (f.kind !== 'director_left' && f.kind !== 'director_joined') continue
    const d = f as DirectorFiling
    if (!d.name) continue
    const key = d.name.toLowerCase()
    if (d.kind === 'director_left') {
      if (!board.has(key) && inc) {
        issues.push({
          code: 'director-not-on-board',
          severity: 'low',
          category: 'consistency',
          title: `${d.name} left the board without a record of joining`,
          found: `${d.id} records ${d.name} leaving on ${formatDate(d.filedOn)}, but no earlier record shows them joining.`,
          action: 'Shown on the timeline as recorded.',
          recordIds: [d.id],
          changesFigures: false,
        })
      }
      board.delete(key)
    } else {
      if (board.has(key)) {
        issues.push({
          code: 'director-already-on-board',
          severity: 'low',
          category: 'consistency',
          title: `${d.name} joined the board twice`,
          found: `${d.id} records ${d.name} joining on ${formatDate(d.filedOn)}, but they were already a director.`,
          action: 'Shown on the timeline as recorded; counted once on the board.',
          recordIds: [d.id],
          changesFigures: false,
        })
      }
      board.set(key, d.name)
    }
  }
  return { initial, current: [...board.values()], issues }
}

/** Years with no annual return, from incorporation to the latest year with any yearly filing. */
export function checkAnnualReturns(filings: Filing[], rows: YearFinancials[]): DataIssue[] {
  const returns = filings.filter((f): f is AnnualReturnFiling => f.kind === 'annual_return' && f.financialYear !== null)
  const inc = filings.find((f) => f.kind === 'incorporation')
  const yearly = [...returns.map((r) => r.financialYear!.startYear), ...rows.filter((r) => r.status === 'reported').map((r) => r.fy.startYear)]
  if (yearly.length === 0) return []
  const start = inc ? fyForDate(inc.filedOn).startYear : Math.min(...yearly)
  const end = Math.max(...yearly)
  const present = new Set(returns.map((r) => r.financialYear!.startYear))
  const missing: number[] = []
  for (let y = start; y <= end; y++) if (!present.has(y)) missing.push(y)
  if (missing.length === 0) return []
  const total = end - start + 1
  return [
    {
      code: 'missing-annual-returns',
      severity: 'medium',
      category: 'missing',
      title: `Annual returns for ${missing.length} of ${total} years are not in the file`,
      found:
        present.size > 0
          ? `The file has annual returns for ${joinNames([...present].sort().map((y) => fyLabel(fyFromStart(y))))}. Not in the file: ${joinNames(missing.map((y) => fyLabel(fyFromStart(y))))}.`
          : `The file has no annual returns for any year from ${fyLabel(fyFromStart(start))} to ${fyLabel(fyFromStart(end))}.`,
      action: 'Described as “not in this file”, never “not filed”. The data cannot tell which, and not filing has legal consequences.',
      recordIds: [],
      changesFigures: false,
    },
  ]
}

/** Shareholder counts that change across a gap in the returns cannot be dated. */
export function checkShareholders(filings: Filing[]): DataIssue[] {
  const returns = filings
    .filter((f): f is AnnualReturnFiling => f.kind === 'annual_return' && f.financialYear !== null && f.shareholders !== null)
    .sort((a, b) => a.financialYear!.startYear - b.financialYear!.startYear)
  const allotments = filings.filter((f): f is ShareAllotmentFiling => f.kind === 'share_allotment')
  const issues: DataIssue[] = []
  for (let i = 1; i < returns.length; i++) {
    const a = returns[i - 1]!
    const b = returns[i]!
    if (a.shareholders === b.shareholders || b.financialYear!.startYear - a.financialYear!.startYear <= 1) continue
    const between = allotments.filter((s) => s.filedOn > fyEndDate(a.financialYear!) && s.filedOn <= fyEndDate(b.financialYear!))
    issues.push({
      code: 'shareholder-change-undated',
      severity: 'info',
      category: 'observation',
      title: `Shareholders went from ${a.shareholders} to ${b.shareholders}, date unknown`,
      found:
        `There were ${plural(a.shareholders!, 'shareholder')} in the ${fyLabel(a.financialYear!)} return and ${b.shareholders} in ${fyLabel(b.financialYear!)}. The returns in between are not in the file.` +
        (between.length > 0 ? ` The share allotment on ${formatDate(between[0]!.filedOn)} is a likely cause, but the file does not confirm it.` : ''),
      action: `Described as a change between ${fyLabel(a.financialYear!)} and ${fyLabel(b.financialYear!)}, without linking it to any one event.`,
      recordIds: [a.id, b.id],
      changesFigures: false,
    })
  }
  return issues
}

/** Accounts and annual returns can only be filed after their financial year ends. */
export function checkFiledBeforeYearEnd(filings: Filing[]): DataIssue[] {
  const early = filings.filter(
    (f) => (f.kind === 'accounts' || f.kind === 'annual_return') && f.financialYear !== null && f.filedOn <= fyEndDate(f.financialYear),
  )
  if (early.length === 0) return []
  const list = early.slice(0, 4).map((f) => `${f.id} (${f.form.toLowerCase()} for ${fyLabel(f.financialYear!)}) is dated ${formatDate(f.filedOn)}, but that year runs until ${formatDate(fyEndDate(f.financialYear!))}`)
  return [
    {
      code: 'filed-before-year-end',
      severity: 'high',
      category: 'chronology',
      title: `${plural(early.length, 'yearly filing')} ${early.length === 1 ? 'is' : 'are'} dated before the year ended`,
      found: `${list.join('; ')}${early.length > 4 ? `; and ${early.length - 4} more` : ''}. A yearly filing can only be made after the year ends, so either the date or the financial year is wrong.`,
      action: 'Kept the figures but marked the date on the timeline as wrong, and left these filings out of the usual-filing-date comparison.',
      recordIds: early.map((f) => f.id),
      changesFigures: false,
    },
  ]
}

/** Notes on capital figures whose exact meaning the file does not give. */
export function checkCapital(filings: Filing[]): DataIssue[] {
  const inc = filings.find((f): f is IncorporationFiling => f.kind === 'incorporation')
  const allot = filings.find((f): f is ShareAllotmentFiling => f.kind === 'share_allotment' && f.shares !== null && f.raisedInr !== null && f.shares > 0)
  if (!inc?.capitalInr && !allot) return []
  const parts: string[] = []
  if (inc?.capitalInr) parts.push(`The incorporation record gives capital of ${formatINR(inc.capitalInr)} but does not say whether that is authorised or paid-up capital.`)
  if (allot) parts.push(`The share allotment works out to ${formatINR(allot.raisedInr! / allot.shares!)} per share, but no face value is given.`)
  return [
    {
      code: 'capital-detail-unknown',
      severity: 'info',
      category: 'observation',
      title: 'Some capital details are not in the file',
      found: parts.join(' '),
      action: `${inc?.capitalInr ? 'Labelled it “starting capital”.' : ''}${allot ? ' Showed the price per share but did not calculate a share premium.' : ''}`.trim(),
      recordIds: [inc?.id, allot?.id].filter((x): x is string => !!x),
      changesFigures: false,
    },
  ]
}
