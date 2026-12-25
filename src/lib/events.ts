/**
 * Step 5: turn filings into timeline events written in business language.
 */
import { byDateThenId } from './clean'
import type { DateAdjustment, LoanMatch } from './checks'
import { fyEndDate } from './dates'
import { formatChange, formatDate, formatINR, fyLabel, joinNames } from './format'
import { toRupees } from './money'
import type { AccountsFiling, CompanyEvent, DirectorFiling, EventFlag, Filing, YearFinancials } from './types'

export interface EventInputs {
  filings: Filing[]
  rows: YearFinancials[]
  adjustments: Map<string, DateAdjustment>
  initialDirectors: string[]
  /** repayment id → matched loan; absent for repayments with no matching loan */
  loanMatches?: Map<string, LoanMatch>
}

export function buildEvents({ filings, rows, adjustments, initialDirectors, loanMatches = new Map() }: EventInputs): CompanyEvent[] {
  const events: CompanyEvent[] = []
  const rowByYear = new Map(rows.map((r) => [r.fy.startYear, r]))
  const reported = rows.filter((r) => r.status === 'reported')
  const board = new Set(initialDirectors.map((n) => n.toLowerCase()))
  // Tracked by record, not ID: two different records can share an ID.
  const consumed = new Set<Filing>()
  let lastShareholders: number | null = null

  const ordered = [...filings].sort(byDateThenId)
  // Keys must be unique for the UI; records sharing an ID get their position in the file appended.
  const idCount = new Map<string, number>()
  for (const f of filings) idCount.set(f.id, (idCount.get(f.id) ?? 0) + 1)
  const keyOf = (f: Filing) => (idCount.get(f.id)! > 1 ? `${f.id}#${f.index + 1}` : f.id)

  // Same-day director changes, queued by date and direction, so pairing is linear rather than quadratic.
  const directorQueues = new Map<string, { list: DirectorFiling[]; next: number }>()
  for (const f of ordered) {
    if (f.kind !== 'director_left' && f.kind !== 'director_joined') continue
    const k = `${f.filedOn}|${f.kind}`
    const q = directorQueues.get(k)
    if (q) q.list.push(f)
    else directorQueues.set(k, { list: [f], next: 0 })
  }
  const takePartner = (f: DirectorFiling): DirectorFiling | undefined => {
    const q = directorQueues.get(`${f.filedOn}|${f.kind === 'director_left' ? 'director_joined' : 'director_left'}`)
    if (!q) return undefined
    while (q.next < q.list.length && consumed.has(q.list[q.next]!)) q.next++
    return q.list[q.next]
  }

  for (const f of ordered) {
    if (consumed.has(f)) continue
    consumed.add(f)
    const adj = adjustments.get(f.id)
    const early =
      (f.kind === 'accounts' || f.kind === 'annual_return') && f.financialYear !== null && f.filedOn <= fyEndDate(f.financialYear)
    const flags: EventFlag[] = []
    if (adj) flags.push({ tone: 'warning', text: adj.flag })
    if (early) flags.push({ tone: 'warning', text: `Dated before ${fyLabel(f.financialYear!)} ended, so the date or year is wrong` })
    const base = {
      key: keyOf(f),
      filingKind: f.kind,
      date: adj?.estimate ?? f.filedOn,
      dateLabel: adj?.label ?? null,
      dateUncertain: !!adj,
      sourceIds: [f.id],
      flags,
    }

    switch (f.kind) {
      case 'incorporation': {
        const bits = [
          f.capitalInr ? `Registered with ${formatINR(f.capitalInr)} of starting capital.` : 'Registered with the Registrar of Companies.',
          f.directors.length ? `First directors: ${joinNames(f.directors)}.` : '',
        ]
        events.push({ ...base, kind: 'incorporation', title: 'Company incorporated', detail: bits.filter(Boolean).join(' ') })
        break
      }
      case 'accounts':
        events.push(accountsEvent(f, base, rowByYear, reported))
        break
      case 'annual_return': {
        const n = f.shareholders
        const fy = f.financialYear ? ` for ${fyLabel(f.financialYear)}` : ''
        let detail = `Yearly snapshot of ownership and management${fy}.`
        if (n !== null && lastShareholders !== null && n !== lastShareholders) {
          detail += ` ${n > lastShareholders ? 'Up' : 'Down'} from ${lastShareholders} in the previous return on file.`
        }
        if (n !== null) lastShareholders = n
        events.push({
          ...base,
          kind: 'annual_return',
          title: n !== null ? `Annual return: ${n} ${n === 1 ? 'shareholder' : 'shareholders'}` : 'Annual return filed',
          detail,
        })
        break
      }
      case 'share_allotment': {
        const { shares, raisedInr } = f
        events.push({
          ...base,
          kind: 'funding',
          title: raisedInr ? `Raised ${formatINR(raisedInr)} by issuing new shares` : 'Issued new shares',
          detail:
            shares && raisedInr
              ? `${shares.toLocaleString('en-IN')} new shares at ${formatINR(raisedInr / shares)} each.`
              : shares
                ? `${shares.toLocaleString('en-IN')} new shares issued.`
                : 'The number of shares is not in the file.',
        })
        break
      }
      case 'loan_registered':
        events.push({
          ...base,
          kind: 'loan_taken',
          title: f.amountInr ? `Took a ${formatINR(f.amountInr)} secured loan` : 'Took a secured loan',
          detail: `${f.lender ? `From ${f.lender}. ` : ''}The lender holds a registered charge on company assets until it is repaid.`,
        })
        break
      case 'loan_repaid': {
        const match = loanMatches.get(f.id)
        if (match && !match.settled) {
          events.push({
            ...base,
            kind: 'loan_repaid',
            flags: [...base.flags, { tone: 'warning', text: match.reason! }],
            title: `Loan repayment recorded${f.amountInr ? `: ${formatINR(f.amountInr)}` : ''}${f.lender ? ` to ${f.lender}` : ''}`,
            detail: 'The repayment does not match the loan on record, so it is not clear whether the loan is fully repaid.',
          })
          break
        }
        events.push({
          ...base,
          kind: 'loan_repaid',
          title: `Repaid the ${f.amountInr ? `${formatINR(f.amountInr)} ` : ''}${f.lender ? `${f.lender} ` : ''}loan`,
          detail: 'The lender’s charge on company assets was cleared from the public record.',
        })
        break
      }
      case 'director_left':
      case 'director_joined': {
        // A departure and an appointment on the same day read as one handover.
        const partner = takePartner(f)
        const left = f.kind === 'director_left' ? f : partner
        const joined = f.kind === 'director_joined' ? f : partner
        if (left?.name) board.delete(left.name.toLowerCase())
        if (joined?.name) board.add(joined.name.toLowerCase())
        if (partner) {
          consumed.add(partner)
          events.push({
            ...base,
            kind: 'board_change',
            sourceIds: [f.id, partner.id],
            title: `Board change: ${joined?.name ?? 'a new director'} replaced ${left?.name ?? 'a director'}`,
            detail: `${left?.name ?? 'A director'} stepped down and ${joined?.name ?? 'a new director'} was appointed the same day, so the board stayed at ${board.size} ${board.size === 1 ? 'director' : 'directors'}.`,
          })
        } else {
          events.push({
            ...base,
            kind: 'board_change',
            title: f.kind === 'director_left' ? `${f.name ?? 'A director'} left the board` : `${f.name ?? 'A new director'} joined the board`,
            detail: `The board now has ${board.size} ${board.size === 1 ? 'director' : 'directors'} on record.`,
          })
        }
        break
      }
      default:
        events.push({
          ...base,
          kind: 'other',
          title: f.form,
          detail: `Recorded in the file as “${f.form}”. This page does not interpret this filing type.`,
        })
    }
  }

  return events.sort((a, b) => (a.date !== b.date ? (a.date < b.date ? -1 : 1) : a.key.localeCompare(b.key, 'en', { numeric: true })))
}

type Base = Omit<CompanyEvent, 'kind' | 'title' | 'detail'>

function accountsEvent(f: AccountsFiling, base: Base, rowByYear: Map<number, YearFinancials>, reported: YearFinancials[]): CompanyEvent {
  const fy = f.financialYear
  const row = fy ? rowByYear.get(fy.startYear) : undefined
  const flags: EventFlag[] = [...base.flags]

  if (!fy || f.unit === null || (f.revenue === null && f.profit === null) || !row || row.status !== 'reported') {
    return {
      ...base,
      kind: 'accounts',
      flags: [...flags, { tone: 'warning', text: 'Figures incomplete in the file, so left out of the charts' }],
      title: fy ? `${fyLabel(fy)} accounts filed` : 'Annual accounts filed',
      detail: 'Some figures are missing from this record.',
    }
  }

  // Revised year: the earlier filing shows its own figures; the later one explains the change.
  const isRevision = row.revision !== null && row.sourceId === f.id
  const isSuperseded = row.revision !== null && row.sourceId !== f.id
  if (isRevision) {
    const r = row.revision!
    if (row.correction) flags.push(correctionFlag(row))
    return {
      ...base,
      kind: 'accounts_revised',
      flags,
      title: `${fyLabel(fy)} results revised`,
      detail: `Revenue restated from ${money(r.originalRevenue)} to ${money(row.revenue)}; profit from ${money(r.originalProfit)} to ${money(row.profit)}. The revised figures are the ones used on this page.`,
    }
  }

  const revenue = isSuperseded ? (f.revenue === null ? null : toRupees(f.revenue, f.unit)) : row.revenue
  const profit = isSuperseded ? (f.profit === null ? null : toRupees(f.profit, f.unit)) : row.profit
  const idx = reported.indexOf(row)
  // Compare with the most recent earlier year whose profit is known.
  const prevProfit = reported.slice(0, idx).reverse().find((r) => r.profit !== null)?.profit ?? null

  let title = `${fyLabel(fy)} results filed`
  if (idx === 0) title = `First accounts filed (${fyLabel(fy)})`
  else if (profit !== null && prevProfit !== null && prevProfit <= 0 && profit > 0) title = `Turned profitable in ${fyLabel(fy)}`
  else if (profit !== null && prevProfit !== null && prevProfit >= 0 && profit < 0) title = `Fell to a loss in ${fyLabel(fy)}`

  let change = ''
  if (!isSuperseded && row.revenueChange !== null) {
    const dir = row.revenueChange >= 0 ? 'up' : 'down'
    const pct = formatChange(row.revenueChange).replace(/^[+\u2212]/, '')
    change = row.changeSpanYears && row.changeSpanYears > 1 ? ` (${dir} ${pct} over ${row.changeSpanYears} years)` : ` (${dir} ${pct} on the year before)`
  }

  if (isSuperseded) flags.push({ tone: 'info', text: `Later revised (${row.sourceId}, ${formatDate(row.filedOn!)})` })
  if (!isSuperseded && row.correction) flags.push(correctionFlag(row))
  if (row.partialYearMonths !== null) flags.push({ tone: 'info', text: `Part-year: about ${row.partialYearMonths} months of trading` })
  // Lateness is measured on the first filing for the year, which is this one (revisions returned above).
  if (row.filedLate) flags.push({ tone: 'info', text: 'Filed later than the company’s usual date' })
  if (revenue === null) flags.push({ tone: 'warning', text: 'Revenue not given in this filing' })
  if (profit === null) flags.push({ tone: 'warning', text: 'Profit not given in this filing' })

  return {
    ...base,
    kind: 'accounts',
    flags,
    title,
    detail: `${revenue === null ? 'Revenue not given' : `Revenue ${formatINR(revenue)}${change}`}, ${profitText(profit)}.`,
  }
}

/** "profit ₹4.1 L", "loss of ₹3.1 L", "broke even (no profit or loss)". */
export function profitText(profit: number | null): string {
  if (profit === null) return 'profit not given'
  if (profit > 0) return `profit ${formatINR(profit)}`
  if (profit < 0) return `loss of ${formatINR(-profit)}`
  return 'broke even (no profit or loss)'
}

const money = (v: number | null) => (v === null ? 'not given' : formatINR(v))

function correctionFlag(row: YearFinancials): EventFlag {
  const c = row.correction!
  return { tone: 'warning', text: `Unit corrected: filed as ${c.revenueAsFiled} ${c.fromUnit}, read as ${c.toUnit}` }
}
