/**
 * Step 3: one financial row per year, in rupees, with every adjustment recorded.
 */
import { daysBetween, fyEndDate, fyForDate, fyFromStart } from './dates'
import { formatChange, formatDate, formatINR, formatPercent, fyLabel, joinNames } from './format'
import { pushTo } from './collections'
import { toRupees, UNIT_MULTIPLIER } from './money'
import type { AccountsFiling, DataIssue, Filing, Unit, YearFinancials } from './types'

/** Revenue more than this many times off BOTH neighbouring years is treated as a likely unit error. */
export const OUTLIER_FACTOR = 20
/** A corrected value must land within this factor of the neighbours' range. */
const FIT_FACTOR = 2
/** Filing this many days later than the company's usual lag counts as late. */
const LATE_MARGIN_DAYS = 45

type Usable = AccountsFiling & { unit: Unit; financialYear: NonNullable<AccountsFiling['financialYear']> }

/**
 * An Accounts record is usable when it has a year, a unit and at least one figure.
 * Revenue and profit are validated independently: a missing profit never removes a valid revenue.
 */
const isUsable = (f: Filing): f is Usable =>
  f.kind === 'accounts' && f.unit !== null && f.financialYear !== null && (f.revenue !== null || f.profit !== null)

const rupeesOrNull = (v: number | null, unit: Unit): number | null => (v === null ? null : toRupees(v, unit))
const fmt = (v: number | null): string => (v === null ? 'not given' : formatINR(v))

export interface FinancialsResult {
  rows: YearFinancials[]
  issues: DataIssue[]
  revisionsMerged: number
  valuesCorrected: number
  /** "id:field" pairs for missing figures already explained by a figure-missing issue. */
  covered: string[]
}

interface Working {
  current: Usable
  original: Usable
  filingCount: number
  revenue: number | null
  profit: number | null
  unit: Unit
  correction: YearFinancials['correction']
  codes: string[]
}

/** `missingDetails` maps "id:field" to how the value was written, e.g. 'unreadable "N/A"'. */
export function buildFinancials(filings: Filing[], incorporatedOn: string | null, missingDetails: Map<string, string> = new Map()): FinancialsResult {
  const issues: DataIssue[] = []
  const byYear = new Map<number, Usable[]>()
  for (const f of filings) {
    if (!isUsable(f)) continue
    const k = f.financialYear.startYear
    pushTo(byYear, k, f)
  }
  if (byYear.size === 0) return { rows: [], issues, revisionsMerged: 0, valuesCorrected: 0, covered: [] }

  // --- one filing per year: the latest filing wins (revisions) ---
  let revisionsMerged = 0
  const years = [...byYear.keys()].sort((a, b) => a - b)
  const work = new Map<number, Working>()
  for (const y of years) {
    const list = [...byYear.get(y)!].sort((a, b) => (a.filedOn < b.filedOn ? -1 : a.filedOn > b.filedOn ? 1 : 0))
    const current = list[list.length - 1]!
    const original = list[0]!
    work.set(y, {
      current,
      original,
      filingCount: list.length,
      revenue: rupeesOrNull(current.revenue, current.unit),
      profit: rupeesOrNull(current.profit, current.unit),
      unit: current.unit,
      correction: null,
      codes: [],
    })
    if (list.length > 1) {
      revisionsMerged += list.length - 1
      const w = work.get(y)!
      const oRev = rupeesOrNull(original.revenue, original.unit)
      const oPro = rupeesOrNull(original.profit, original.unit)
      const same = oRev === w.revenue && oPro === w.profit
      const gap = daysBetween(original.filedOn, current.filedOn)
      const marked = current.note && /revis/i.test(current.note) ? ', marked “Revised”' : ''
      w.codes.push('revised-accounts')
      issues.push({
        code: 'revised-accounts',
        severity: same ? 'low' : 'medium',
        category: 'revision',
        title: `${fyLabel(current.financialYear)} accounts were filed ${list.length} times`,
        found: same
          ? `${original.id} and ${current.id} report the same figures.`
          : `${original.id} (filed ${formatDate(original.filedOn)}) shows revenue ${fmt(oRev)} and profit ${fmt(oPro)}. ` +
            `${current.id} (filed ${formatDate(current.filedOn)}, ${gap} days later${marked}) shows ${fmt(w.revenue)} and ${fmt(w.profit)}. ` +
            `Revenue ${describeDelta(w.revenue, oRev)}, profit ${describeDelta(w.profit, oPro)}.`,
        action: same
          ? 'Counted the year once.'
          : `Used the later filing (${current.id}) and kept the original figures alongside it, so the change is visible.`,
        recordIds: list.map((f) => f.id),
        changesFigures: !same,
      })
    }
  }

  // --- a figure missing from a year that is otherwise usable ---
  const covered: string[] = []
  for (const y of years) {
    const w = work.get(y)!
    const missingFields = (['revenue', 'profit'] as const).filter((k) => w[k] === null)
    if (missingFields.length === 0) continue
    const gone = missingFields[0]!
    const kept = gone === 'revenue' ? 'profit' : 'revenue'
    covered.push(`${w.current.id}:${gone}`)
    w.codes.push(`${gone}-missing`)
    issues.push({
      code: 'figure-missing',
      severity: 'medium',
      category: 'missing',
      title: `${fyLabel(w.current.financialYear)} ${gone} is not given`,
      found: `Record ${w.current.id} gives ${kept} (${fmt(w[kept])}) but its ${gone} is ${missingDetails.get(`${w.current.id}:${gone}`) ?? 'missing'}.`,
      action:
        `Kept the ${kept} and used it as normal. ${gone === 'profit' ? 'Profit and margin' : 'Revenue, growth and margin'} for this year are shown as “not given”, never as zero.`,
      recordIds: [w.current.id],
      changesFigures: false,
    })
  }

  // --- units as filed ---
  const unitsUsed = new Map<Unit, number[]>()
  for (const y of years) pushTo(unitsUsed, work.get(y)!.unit, y)
  if (unitsUsed.size > 1) {
    const parts = [...unitsUsed.entries()]
      .sort((a, b) => a[1].length - b[1].length)
      .map(([unit, ys]) => {
        const sample = work.get(ys[0]!)!.current
        const fyNames = joinNames(ys.map((y) => fyLabel(fyFromStart(y))))
        const example = sample.revenue !== null ? `revenue ${sample.revenue.toLocaleString('en-IN')}` : `profit ${sample.profit!.toLocaleString('en-IN')}`
        return ys.length <= 2 ? `${fyNames} in ${unit} (e.g. ${example})` : `${ys.length} years in ${unit}`
      })
    issues.push({
      code: 'mixed-units',
      severity: 'high',
      category: 'units',
      title: `Accounts use ${unitsUsed.size} different units`,
      found: `The yearly figures are written in different units: ${joinNames(parts)}. Compared as written, the numbers would be meaningless.`,
      action: 'Converted every figure to rupees before comparing (1 lakh = ₹1,00,000; 1 crore = 100 lakh), then shown in lakh and crore.',
      recordIds: years.filter((y) => unitsUsed.size > 1 && work.get(y)!.unit !== mostCommon(unitsUsed)).map((y) => work.get(y)!.current.id),
      changesFigures: true,
    })
  }

  // --- likely unit errors: compare each year with its neighbours ---
  let valuesCorrected = 0
  const revYears = years.filter((y) => work.get(y)!.revenue !== null)
  for (let i = 1; i < revYears.length - 1; i++) {
    const w = work.get(revYears[i]!)!
    const a = work.get(revYears[i - 1]!)!.revenue!
    const b = work.get(revYears[i + 1]!)!.revenue!
    if (w.revenue! <= 0 || a <= 0 || b <= 0) continue
    const lo = Math.min(a, b)
    const hi = Math.max(a, b)
    if (w.revenue! >= lo / OUTLIER_FACTOR && w.revenue! <= hi * OUTLIER_FACTOR) continue

    const target = Math.sqrt(a * b)
    const fit = (Object.keys(UNIT_MULTIPLIER) as Unit[])
      .filter((u) => u !== w.unit)
      .map((u) => ({ u, v: toRupees(w.current.revenue!, u) }))
      .filter(({ v }) => v >= lo / FIT_FACTOR && v <= hi * FIT_FACTOR)
      .sort((x, y) => Math.abs(Math.log(x.v / target)) - Math.abs(Math.log(y.v / target)))[0]

    const fy = w.current.financialYear
    const asFiledRevenue = w.revenue!
    const prevW = work.get(revYears[i - 1]!)!
    const nextW = work.get(revYears[i + 1]!)!
    const marginNote = (pw: Working, nw: Working) => {
      if (w.current.profit === null || pw.profit === null || nw.profit === null) return ''
      const m = w.current.profit / w.current.revenue!
      const pm = pw.profit / pw.revenue!
      const nm = nw.profit / nw.revenue!
      return ` The profit margin, which does not depend on the unit, is ${formatPercent(m)}, against ${formatPercent(pm)} and ${formatPercent(nm)} in the years either side.`
    }
    const story =
      `Record ${w.current.id} says “${w.unit}”. Read that way, revenue goes ${formatINR(a)} → ${formatINR(asFiledRevenue)} → ${formatINR(b)}: ` +
      `${describeJump(asFiledRevenue / a)} followed by ${describeJump(b / asFiledRevenue)}.`

    if (fit) {
      const newRevenue = fit.v
      const newProfit = rupeesOrNull(w.current.profit, fit.u)
      w.correction = { fromUnit: w.unit, toUnit: fit.u, revenueAsFiled: w.current.revenue!, profitAsFiled: w.current.profit }
      w.revenue = newRevenue
      w.profit = newProfit
      w.codes.push('unit-corrected')
      valuesCorrected++
      issues.push({
        code: 'unit-corrected',
        severity: 'high',
        category: 'units',
        title: `${fyLabel(fy)} figures are almost certainly in ${fit.u}, not ${w.correction.fromUnit}`,
        found: `${story} Read as ${fit.u}, it goes ${formatINR(a)} → ${formatINR(newRevenue)} → ${formatINR(b)}.${marginNote(prevW, nextW)}`,
        action: `Treated the figures as ${fit.u} (revenue ${formatINR(newRevenue)}${newProfit !== null ? `, profit ${formatINR(newProfit)}` : ''}) and marked the year as corrected. The figures as filed are shown with it.`,
        recordIds: [w.current.id],
        changesFigures: true,
      })
    } else {
      w.codes.push('unit-suspect')
      issues.push({
        code: 'unit-suspect',
        severity: 'medium',
        category: 'units',
        title: `${fyLabel(fy)} revenue is far out of line with the years around it`,
        found: `${story} No other unit makes it fit.`,
        action: 'Left the figures as filed and marked the year. Check the original filing.',
        recordIds: [w.current.id],
        changesFigures: false,
      })
    }
  }
  // First and last years only have one neighbour: flag, never correct.
  const edges: Array<[number, number]> =
    revYears.length > 2 ? [[0, 1], [revYears.length - 1, revYears.length - 2]] : revYears.length === 2 ? [[1, 0]] : []
  for (const [i, j] of edges) {
    const w = work.get(revYears[i]!)!
    const n = work.get(revYears[j]!)!
    if (w.revenue! <= 0 || n.revenue! <= 0) continue
    const ratio = w.revenue! / n.revenue!
    if (ratio > 1 / OUTLIER_FACTOR && ratio < OUTLIER_FACTOR) continue
    w.codes.push('unit-suspect')
    issues.push({
      code: 'unit-suspect',
      severity: 'medium',
      category: 'units',
      title: `${fyLabel(w.current.financialYear)} revenue is far out of line with ${fyLabel(n.current.financialYear)}`,
      found: `Revenue is ${formatINR(w.revenue!)} against ${formatINR(n.revenue!)}, a factor of ${(ratio >= 1 ? ratio : 1 / ratio).toFixed(0)}. With a neighbouring year on one side only, a unit error cannot be confirmed.`,
      action: 'Left the figures as filed and marked the year. Check the original filing.',
      recordIds: [w.current.id],
      changesFigures: false,
    })
  }

  // --- filing lag: which years were filed later than the company's habit ---
  const lags = years
    .map((y) => {
      const o = work.get(y)!.original
      return { y, lag: daysBetween(fyEndDate(o.financialYear), o.filedOn), filedOn: o.filedOn }
    })
    .filter((l) => l.lag > 0)
  const lateYears = new Set<number>()
  if (lags.length >= 3) {
    const sorted = lags.map((l) => l.lag).sort((a, b) => a - b)
    const median = sorted[Math.floor(sorted.length / 2)]!
    const onTime = lags.filter((l) => l.lag <= median + LATE_MARGIN_DAYS)
    for (const l of lags) {
      if (l.lag <= median + LATE_MARGIN_DAYS) continue
      lateYears.add(l.y)
      const w = work.get(l.y)!
      w.codes.push('filed-late')
      const extraMonths = Math.round(((l.lag - median) / 30.44) * 2) / 2
      issues.push({
        code: 'filed-late',
        severity: 'info',
        category: 'observation',
        title: `${fyLabel(w.original.financialYear)} accounts were filed later than usual`,
        found: `Accounts are usually filed ${usualWindow(onTime.map((o) => o.filedOn))}. ${fyLabel(w.original.financialYear)} was filed on ${formatDate(l.filedOn)}, about ${extraMonths} months later than usual.`,
        action: 'Marked it on the timeline. The data cannot show whether a deadline extension applied, so it is not called a breach.',
        recordIds: [w.original.id],
        changesFigures: false,
      })
    }
  }

  // --- rows from the first year to the last, gaps included ---
  const rows: YearFinancials[] = []
  const missing: number[] = []
  let prevWithRevenue: YearFinancials | null = null
  for (let y = years[0]!; y <= years[years.length - 1]!; y++) {
    const w = work.get(y)
    const fy = fyFromStart(y)
    if (!w) {
      missing.push(y)
      rows.push({
        fy, status: 'missing', revenue: null, profit: null, margin: null, revenueChange: null, changeSpanYears: null,
        sourceId: null, filedOn: null, unitAsFiled: null, correction: null, revision: null, partialYearMonths: null,
        filedLate: false, issueCodes: ['missing-accounts'],
      })
      continue
    }
    const revision: YearFinancials['revision'] =
      w.filingCount > 1
        ? {
            originalId: w.original.id,
            originalFiledOn: w.original.filedOn,
            originalRevenue: rupeesOrNull(w.original.revenue, w.original.unit),
            originalProfit: rupeesOrNull(w.original.profit, w.original.unit),
          }
        : null
    const row: YearFinancials = {
      fy,
      status: 'reported',
      revenue: w.revenue,
      profit: w.profit,
      margin: w.revenue !== null && w.profit !== null && w.revenue > 0 ? w.profit / w.revenue : null,
      revenueChange:
        w.revenue !== null && prevWithRevenue?.revenue && prevWithRevenue.revenue > 0 ? w.revenue / prevWithRevenue.revenue - 1 : null,
      changeSpanYears: w.revenue !== null && prevWithRevenue ? y - prevWithRevenue.fy.startYear : null,
      sourceId: w.current.id,
      filedOn: w.current.filedOn,
      unitAsFiled: w.unit,
      correction: w.correction,
      revision,
      partialYearMonths: null,
      filedLate: lateYears.has(y),
      issueCodes: w.codes,
    }
    if (w.revenue !== null && w.revenue < 0) {
      row.issueCodes.push('negative-revenue')
      issues.push({
        code: 'negative-revenue',
        severity: 'medium',
        category: 'consistency',
        title: `${fyLabel(fy)} revenue is negative`,
        found: `Record ${w.current.id} gives revenue of ${formatINR(w.revenue)}. Revenue cannot be below zero; this is likely a sign or data-entry error.`,
        action: 'Shown as filed and marked. Margin is not calculated for this year.',
        recordIds: [w.current.id],
        changesFigures: false,
      })
    }
    if (w.revenue !== null && w.profit !== null && w.revenue > 0 && w.profit > w.revenue) {
      row.issueCodes.push('profit-exceeds-revenue')
      issues.push({
        code: 'profit-exceeds-revenue',
        severity: 'low',
        category: 'consistency',
        title: `${fyLabel(fy)} profit is higher than revenue`,
        found: `Profit ${formatINR(w.profit)} is more than revenue ${formatINR(w.revenue)}. That is unusual unless there was large other income.`,
        action: 'Shown as filed and marked.',
        recordIds: [w.current.id],
        changesFigures: false,
      })
    }
    rows.push(row)
    if (row.revenue !== null) prevWithRevenue = row
  }

  // --- first year shorter than twelve months ---
  const first = rows[0]!
  if (incorporatedOn && fyForDate(incorporatedOn).startYear === first.fy.startYear && !incorporatedOn.endsWith('-04-01')) {
    const months = Math.round(((daysBetween(incorporatedOn, fyEndDate(first.fy)) + 1) / 30.44) * 10) / 10
    first.partialYearMonths = months
    first.issueCodes.push('partial-first-year')
    const next = rows.find((r) => r.status === 'reported' && r !== first)
    issues.push({
      code: 'partial-first-year',
      severity: 'info',
      category: 'observation',
      title: 'The first financial year is a part-year',
      found: `The company was incorporated on ${formatDate(incorporatedOn)}, so ${fyLabel(first.fy)} covers about ${months} months, not 12.`,
      action:
        next?.revenueChange != null
          ? `Marked it as a part-year. Part of the ${formatChange(next.revenueChange)} growth into ${fyLabel(next.fy)} comes from the short first year.`
          : 'Marked it as a part-year.',
      recordIds: first.sourceId ? [first.sourceId] : [],
      changesFigures: false,
    })
  }

  // --- missing years ---
  if (missing.length > 0) {
    const silence = longestSilence(filings)
    issues.push({
      code: 'missing-accounts',
      severity: 'medium',
      category: 'missing',
      title: `Accounts for ${joinNames(missing.map((y) => fyLabel(fyFromStart(y))))} are missing`,
      found:
        `The file has accounts for ${years.length} of the ${rows.length} years from ${fyLabel(rows[0]!.fy)} to ${fyLabel(rows[rows.length - 1]!.fy)}.` +
        (silence && silence.days > 455
          ? ` No filing of any kind was made between ${formatDate(silence.from)} and ${formatDate(silence.to)} (${Math.round(silence.days / 30.44)} months).`
          : ''),
      action: 'Left the year empty rather than estimating it. Charts show a gap, and growth across the gap is labelled as a multi-year change.',
      recordIds: [],
      changesFigures: false,
    })
  }

  return { rows, issues, revisionsMerged, valuesCorrected, covered }
}

function mostCommon(m: Map<Unit, number[]>): Unit {
  return [...m.entries()].sort((a, b) => b[1].length - a[1].length)[0]![0]
}

function describeDelta(now: number | null, before: number | null): string {
  if (now === null || before === null) return now === before ? 'not given in either' : 'given in only one of the filings'
  const diff = now - before
  if (diff === 0) return 'unchanged'
  const sign = diff > 0 ? '+' : '\u2212'
  return `${sign}${formatINR(Math.abs(diff)).replace('\u2212', '')} (${formatChange(diff / Math.abs(before))})`
}

function describeJump(ratio: number): string {
  if (ratio < 1) return `a ${formatPercent(1 - ratio)} fall`
  return `a ${ratio >= 10 ? ratio.toFixed(0) : ratio.toFixed(1)}× jump`
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** "between 27 and 30 Oct" for a set of filing dates in different years. */
function usualWindow(dates: string[]): string {
  const md = dates.map((d) => d.slice(5)).sort()
  const [lm, ld] = md[0]!.split('-').map(Number) as [number, number]
  const [hm, hd] = md[md.length - 1]!.split('-').map(Number) as [number, number]
  if (lm === hm) return ld === hd ? `on ${ld} ${MONTHS[lm - 1]}` : `between ${ld} and ${hd} ${MONTHS[lm - 1]}`
  return `between ${ld} ${MONTHS[lm - 1]} and ${hd} ${MONTHS[hm - 1]}`
}

function longestSilence(filings: Filing[]): { from: string; to: string; days: number } | null {
  const dates = [...new Set(filings.map((f) => f.filedOn))].sort()
  let best: { from: string; to: string; days: number } | null = null
  for (let i = 1; i < dates.length; i++) {
    const days = daysBetween(dates[i - 1]!, dates[i]!)
    if (!best || days > best.days) best = { from: dates[i - 1]!, to: dates[i]!, days }
  }
  return best
}
