/**
 * Step 6: headline facts and a short story, built only from processed data.
 *
 * Profit is read three ways: above zero is a profit, below zero a loss, exactly zero is break-even.
 * A year whose profit (or revenue) is not given is left out of the statements about that figure.
 */
import type { LoanMatch } from './checks'
import { formatChange, formatINR, fyLabel } from './format'
import type {
  AnnualReturnFiling, CompanySummary, Filing, IncorporationFiling, LoanFiling, ShareAllotmentFiling, YearFinancials,
} from './types'

export interface SummaryInputs {
  name: string
  filings: Filing[]
  rows: YearFinancials[]
  initialDirectors: string[]
  currentDirectors: string[]
  loanMatches: Map<string, LoanMatch>
}

export function buildSummary({ name, filings, rows, initialDirectors, currentDirectors, loanMatches }: SummaryInputs): CompanySummary {
  const inc = filings.find((f): f is IncorporationFiling => f.kind === 'incorporation')
  const returns = filings
    .filter((f): f is AnnualReturnFiling => f.kind === 'annual_return' && f.shareholders !== null && f.financialYear !== null)
    .sort((a, b) => a.financialYear!.startYear - b.financialYear!.startYear)
  const lastReturn = returns[returns.length - 1]

  const equityRaised = filings
    .filter((f): f is ShareAllotmentFiling => f.kind === 'share_allotment')
    .reduce((sum, f) => sum + (f.raisedInr ?? 0), 0)

  // A loan counts as repaid only when a repayment matches it exactly.
  const loans = filings.filter((f): f is LoanFiling => f.kind === 'loan_registered')
  const taken = loans.reduce((s, f) => s + (f.amountInr ?? 0), 0)
  const matched = [...loanMatches.values()]
  const settledIds = new Set(matched.filter((m) => m.settled).map((m) => m.loanId))
  const repaid = loans.filter((l) => settledIds.has(l.id)).reduce((s, f) => s + (f.amountInr ?? 0), 0)
  const outstanding = Math.max(0, taken - repaid)
  const loanStatus: CompanySummary['loanStatus'] =
    loans.length === 0 ? 'none' : matched.some((m) => !m.settled) ? 'uncertain' : outstanding > 0 ? 'outstanding' : 'repaid'

  const reported = rows.filter((r) => r.status === 'reported')
  const withRevenue = reported.filter((r) => r.revenue !== null)
  const withProfit = reported.filter((r) => r.profit !== null)
  const latest = reported[reported.length - 1] ?? null
  // The year the latest revenue change is measured against.
  const previous = latest ? ([...withRevenue].reverse().find((r) => r.fy.startYear < latest.fy.startYear) ?? null) : null
  const first = reported[0] ?? null

  let growthStreak = 0
  for (let i = withRevenue.length - 1; i > 0; i--) {
    if (withRevenue[i]!.revenue! > withRevenue[i - 1]!.revenue!) growthStreak++
    else break
  }

  const dates = filings.map((f) => f.filedOn).sort()

  return {
    name,
    incorporatedOn: inc?.filedOn ?? null,
    initialDirectors,
    currentDirectors,
    shareholders: lastReturn ? { count: lastReturn.shareholders!, fy: lastReturn.financialYear! } : null,
    startingCapital: inc?.capitalInr ?? null,
    equityRaised,
    loans: { taken, repaid, outstanding },
    loanStatus,
    filingsCount: filings.length,
    firstFiledOn: dates[0] ?? null,
    lastFiledOn: dates[dates.length - 1] ?? null,
    latest,
    previous,
    first,
    reportedYears: reported.length,
    yearsWithProfit: withProfit.length,
    profitableYears: withProfit.filter((r) => r.profit! > 0).length,
    lossYears: withProfit.filter((r) => r.profit! < 0).map((r) => r.fy),
    breakEvenYears: withProfit.filter((r) => r.profit === 0).map((r) => r.fy),
    missingYears: rows.filter((r) => r.status === 'missing').map((r) => r.fy),
    growthStreak,
    growthSince: growthStreak > 0 ? withRevenue[withRevenue.length - 1 - growthStreak]!.fy : null,
    story: buildStory(reported),
  }
}

/** "a profit of ₹4.1 L", "a loss of ₹3.1 L", "no profit or loss (break-even)". */
function outcome(p: number): string {
  if (p > 0) return `a profit of ${formatINR(p)}`
  if (p < 0) return `a loss of ${formatINR(-p)}`
  return 'no profit or loss (break-even)'
}

/** Two or three sentences a business owner can read in seconds. */
export function buildStory(reportedRows: YearFinancials[]): string[] {
  const reported = reportedRows.filter((r) => r.status === 'reported')
  if (reported.length === 0) return ['This file has no annual accounts, so revenue and profit cannot be shown.']

  if (reported.length === 1) {
    const r = reported[0]!
    const rev = r.revenue !== null ? `revenue was ${formatINR(r.revenue)}` : 'revenue was not given'
    const pro = r.profit !== null ? `with ${outcome(r.profit)}` : 'and profit was not given'
    return [`In ${fyLabel(r.fy)}, the only year on file, ${rev} ${pro}.`]
  }

  const story: string[] = []
  const withRevenue = reported.filter((r) => r.revenue !== null)
  if (withRevenue.length >= 2) {
    const a = withRevenue[0]!
    const b = withRevenue[withRevenue.length - 1]!
    story.push(`Revenue ${b.revenue! >= a.revenue! ? 'grew' : 'fell'} from ${formatINR(a.revenue!)} in ${fyLabel(a.fy)} to ${formatINR(b.revenue!)} in ${fyLabel(b.fy)}.`)
  } else if (withRevenue.length === 1) {
    story.push(`Revenue was ${formatINR(withRevenue[0]!.revenue!)} in ${fyLabel(withRevenue[0]!.fy)}, the only year where it is given.`)
  }

  const withProfit = reported.filter((r) => r.profit !== null)
  if (withProfit.length === 0) {
    story.push('Profit is not given for any year on file.')
    return story
  }
  const scope = withProfit.length === reported.length ? 'every year on file' : 'every year where profit is given'
  const losses = withProfit.filter((r) => r.profit! < 0)
  const lastLoss = losses[losses.length - 1]

  if (!lastLoss) {
    const profitable = withProfit.filter((r) => r.profit! > 0).length
    const breakEven = withProfit.length - profitable
    if (breakEven === 0) story.push(scope === 'every year on file' ? 'It made a profit in every year on file.' : `It made a profit in ${scope}.`)
    else if (profitable === 0) story.push(`It broke even, with no profit or loss, in ${scope}.`)
    else story.push(`It made a profit in ${profitable} of ${withProfit.length} years and broke even in the other ${breakEven === 1 ? 'one' : breakEven}.`)
    return story
  }

  const latestWithProfit = withProfit[withProfit.length - 1]!
  if (lastLoss === latestWithProfit) {
    story.push(`It made ${outcome(lastLoss.profit!)} in ${lastLoss === reported[reported.length - 1] ? 'the latest year' : fyLabel(lastLoss.fy)}.`)
    return story
  }

  const after = withProfit.slice(withProfit.indexOf(lastLoss) + 1)
  const allProfitableAfter = after.every((r) => r.profit! > 0)
  if (lastLoss === withProfit[0]) {
    story.push(
      allProfitableAfter
        ? 'After a loss in its first year, it has made a profit in every year since.'
        : 'After a loss in its first year, it has not made a loss since.',
    )
  } else {
    const fell = lastLoss.revenueChange !== null && lastLoss.revenueChange < 0
    story.push(
      `The setback came in ${fyLabel(lastLoss.fy)}: ${fell ? `revenue fell ${formatChange(lastLoss.revenueChange!).slice(1)} and ` : ''}it made ${outcome(lastLoss.profit!)}.`,
    )
  }

  if (after.length >= 2) {
    const margins = after.map((r) => r.margin).filter((m): m is number => m !== null)
    let marginText = ''
    if (margins.length > 0) {
      const lo = Math.round(Math.min(...margins) * 100)
      const hi = Math.round(Math.max(...margins) * 100)
      marginText = `, with profit margins ${lo === hi ? `around ${lo}%` : `between ${lo}% and ${hi}%`}`
    }
    // Revenue growth is judged on every later year that has revenue, even if its profit is missing.
    const revSeq = [lastLoss, ...reported.slice(reported.indexOf(lastLoss) + 1)].filter((r) => r.revenue !== null)
    const grewEveryYear = revSeq.length >= 2 && revSeq.every((r, i) => i === 0 || r.revenue! > revSeq[i - 1]!.revenue!)
    const state = allProfitableAfter ? 'profitable' : after.every((r) => r.profit! >= 0) ? 'at or above break-even' : 'mixed'
    story.push(grewEveryYear ? `Since then revenue has grown in every reported year${marginText}.` : `Since then it has stayed ${state}${marginText}.`)
  }
  return story
}

