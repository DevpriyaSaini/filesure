/**
 * The pipeline: unknown input in, processed company data (or a readable error) out.
 *
 *   read → dedupe & sort → financial years → cross-record checks → events → summary
 *
 * The original data is never modified: every step returns new objects.
 */
import { checkAnnualReturns, checkBoard, checkCapital, checkFiledBeforeYearEnd, checkLoans, checkShareholders } from './checks'
import { dedupeAndSort } from './clean'
import { buildEvents } from './events'
import { pushTo } from './collections'
import { buildFinancials } from './financials'
import { formatDate, joinNames, plural } from './format'
import { parseJsonText, readDataset } from './read'
import { buildSummary } from './summary'
import type { DataIssue, ProcessResult, Severity } from './types'

const SEVERITY_ORDER: Record<Severity, number> = { high: 0, medium: 1, low: 2, info: 3 }

export function processJsonText(text: string): ProcessResult {
  const parsed = parseJsonText(text)
  return parsed.ok ? processFilings(parsed.value) : parsed
}

export function processFilings(input: unknown): ProcessResult {
  const read = readDataset(input)
  if (!read.ok) return read
  const r = read.value
  const issues: DataIssue[] = []

  // --- problems found while reading ---
  if (r.skipped.length > 0) {
    issues.push({
      code: 'invalid-records',
      severity: 'high',
      category: 'invalid',
      title: `${plural(r.skipped.length, 'record')} could not be used`,
      found: r.skipped
        .slice(0, 5)
        .map((s) => `${s.id ?? `Record ${s.index + 1}`} was skipped because ${s.reason}`)
        .join('. ') + (r.skipped.length > 5 ? `. And ${r.skipped.length - 5} more.` : '.'),
      action: 'Left these out. Everything else in the file is shown.',
      recordIds: r.skipped.map((s) => s.id).filter((x): x is string => !!x),
      changesFigures: false,
    })
  }
  if (!r.company) {
    issues.push({
      code: 'missing-company-name',
      severity: 'low',
      category: 'missing',
      title: 'The company name is missing',
      found: 'The file does not include a company name.',
      action: 'Shown as “Unnamed company”.',
      recordIds: [],
      changesFigures: false,
    })
  }

  // --- duplicates and order ---
  const clean = dedupeAndSort(r.filings)
  issues.push(...clean.issues)
  const filings = clean.filings

  // --- inconsistent formats (on the records we kept) ---
  const dateFixes = filings.filter((f) => f.filedAsWritten !== f.filedOn)
  const otherFixes = r.fixes.filter((x) => x.field !== 'filed')
  if (dateFixes.length > 0 || otherFixes.length > 0) {
    const ambiguousIds = new Set(r.ambiguousDates)
    const ambiguous = dateFixes.filter((f) => ambiguousIds.has(f.id))
    const examples = [
      ...dateFixes.slice(0, 3).map((f) => `${f.id} has the date “${f.filedAsWritten}”, read as ${formatDate(f.filedOn)}`),
      ...otherFixes.slice(0, 3).map((x) => `${x.id} has ${x.field} “${x.written}”, read as ${x.read}`),
    ]
    issues.push({
      code: 'inconsistent-format',
      severity: 'low',
      category: 'format',
      title: 'Some values are written in a non-standard format',
      found: `${examples.join('; ')}.${ambiguous.length ? ` ${joinNames(ambiguous.map((f) => f.id))} could be read either way round; day-first (the Indian convention) was used.` : ''}`,
      action: 'Converted dates to one format and read numbers written as text.',
      recordIds: [...dateFixes.map((f) => f.id), ...otherFixes.map((x) => x.id)],
      changesFigures: false,
    })
  }

  // --- unknown filing types ---
  const unknown = [...new Set(filings.filter((f) => f.kind === 'other').map((f) => f.form))]
  if (unknown.length > 0) {
    issues.push({
      code: 'unknown-form',
      severity: 'info',
      category: 'observation',
      title: `${plural(unknown.length, 'filing type')} not recognised`,
      found: `The file contains ${joinNames(unknown.map((u) => `“${u}”`))}.`,
      action: 'Shown on the timeline as recorded, without interpretation.',
      recordIds: filings.filter((f) => f.kind === 'other').map((f) => f.id),
      changesFigures: false,
    })
  }

  // --- incorporation ---
  const incs = filings.filter((f) => f.kind === 'incorporation')
  if (incs.length > 1) {
    issues.push({
      code: 'multiple-incorporations',
      severity: 'medium',
      category: 'consistency',
      title: 'More than one incorporation record',
      found: `${joinNames(incs.map((f) => `${f.id} (${formatDate(f.filedOn)})`))} all record the company being incorporated.`,
      action: 'Used the earliest one as the incorporation date.',
      recordIds: incs.map((f) => f.id),
      changesFigures: false,
    })
  }
  const incorporatedOn = incs[0]?.filedOn ?? null

  // --- money, year by year ---
  const missingDetails = new Map(r.missing.filter((m) => m.detail).map((m) => [`${m.id}:${m.field}`, m.detail!]))
  const fin = buildFinancials(filings, incorporatedOn, missingDetails)
  issues.push(...fin.issues)

  // --- missing values (figures already explained by a figure-missing issue are not repeated) ---
  const coveredSet = new Set(fin.covered)
  const stillMissing = r.missing.filter((m) => !coveredSet.has(`${m.id}:${m.field}`))
  if (stillMissing.length > 0) {
    const byId = new Map<string, string[]>()
    for (const m of stillMissing) pushTo(byId, m.id, m.detail ? `${m.field} (${m.detail})` : m.field)
    const list = [...byId.entries()].slice(0, 5).map(([id, fields]) => `${id}: ${fields.join(', ')}`)
    issues.push({
      code: 'missing-values',
      severity: 'medium',
      category: 'missing',
      title: `${plural(byId.size, 'record')} ${byId.size === 1 ? 'is' : 'are'} missing values`,
      found: `${list.join('; ')}${byId.size > 5 ? `; and ${byId.size - 5} more` : ''}.`,
      action: 'Only the missing values are left out. Everything else in each record is still used; accounts with neither revenue nor profit are left out of the charts.',
      recordIds: [...byId.keys()],
      changesFigures: false,
    })
  }

  // --- checks across records ---
  const loans = checkLoans(filings)
  const board = checkBoard(filings)
  issues.push(
    ...loans.issues,
    ...board.issues,
    ...checkFiledBeforeYearEnd(filings),
    ...checkAnnualReturns(filings, fin.rows),
    ...checkShareholders(filings),
    ...checkCapital(filings),
  )

  const events = buildEvents({ filings, rows: fin.rows, adjustments: loans.adjustments, initialDirectors: board.initial, loanMatches: loans.matches })
  const summary = buildSummary({
    name: r.company ?? 'Unnamed company',
    filings,
    rows: fin.rows,
    initialDirectors: board.initial,
    currentDirectors: board.current,
    loanMatches: loans.matches,
  })

  // Most serious first; problems that changed figures before those that did not.
  const sorted = issues
    .map((issue, i) => ({ issue, i }))
    .sort((a, b) =>
      SEVERITY_ORDER[a.issue.severity] - SEVERITY_ORDER[b.issue.severity] ||
      Number(b.issue.changesFigures) - Number(a.issue.changesFigures) ||
      a.i - b.i,
    )
    .map((x) => x.issue)

  return {
    ok: true,
    data: {
      summary,
      filings,
      financials: fin.rows,
      events,
      issues: sorted,
      note: r.note,
      stats: {
        recordsInFile: r.recordsInFile,
        recordsUsed: filings.length,
        recordsSkipped: r.skipped.length,
        duplicatesRemoved: clean.duplicatesRemoved,
        revisionsMerged: fin.revisionsMerged,
        valuesCorrected: fin.valuesCorrected,
      },
    },
  }
}
