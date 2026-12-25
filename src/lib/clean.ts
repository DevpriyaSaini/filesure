/**
 * Step 2: remove duplicate records and put everything in date order.
 */
import { pushTo } from './collections'
import { formatDate } from './format'
import type { DataIssue, Filing } from './types'

/** The parts of a filing that carry meaning (ignores how the date was written and file position). */
function substance(f: Filing): string {
  const { filedAsWritten: _w, index: _i, ...rest } = f
  return canonical(rest)
}

/** JSON with object keys sorted at every level, so key order never matters. */
function canonical(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonical).join(',')}]`
  if (v && typeof v === 'object') {
    const obj = v as Record<string, unknown>
    return `{${Object.keys(obj).sort().map((k) => `${JSON.stringify(k)}:${canonical(obj[k])}`).join(',')}}`
  }
  return JSON.stringify(v) ?? 'null'
}

/** Numeric part of an ID like "S1081"; null when there is none. */
export function idNumber(id: string): number | null {
  const m = /(\d+)\s*$/.exec(id)
  return m ? Number(m[1]) : null
}

export function byDateThenId(a: Filing, b: Filing): number {
  if (a.filedOn !== b.filedOn) return a.filedOn < b.filedOn ? -1 : 1
  const na = idNumber(a.id)
  const nb = idNumber(b.id)
  if (na !== null && nb !== null && na !== nb) return na - nb
  return a.index - b.index
}

export interface CleanResult {
  filings: Filing[]
  duplicatesRemoved: number
  issues: DataIssue[]
}

export function dedupeAndSort(input: Filing[]): CleanResult {
  const issues: DataIssue[] = []
  const groups = new Map<string, Filing[]>()
  for (const f of input) pushTo(groups, f.id, f)

  const kept: Filing[] = []
  let duplicatesRemoved = 0

  for (const [id, group] of groups) {
    if (group.length === 1) {
      kept.push(group[0]!)
      continue
    }
    const distinct = new Map<string, Filing[]>()
    for (const f of group) pushTo(distinct, substance(f), f)

    for (const copies of distinct.values()) {
      // Prefer the copy whose date was written in the standard format.
      const best = copies.find((c) => c.filedAsWritten === c.filedOn) ?? copies[0]!
      kept.push(best)
      duplicatesRemoved += copies.length - 1
      if (copies.length > 1) {
        const formats = [...new Set(copies.map((c) => c.filedAsWritten))]
        issues.push({
          code: 'duplicate-record',
          severity: 'medium',
          category: 'duplicate',
          title: `Record ${id} appears ${copies.length} times`,
          found:
            formats.length > 1
              ? `The copies are identical except that the date is written two ways (${formats.join(' and ')}), which both mean ${formatDate(best.filedOn)}.`
              : `The copies are identical in every field.`,
          action: `Kept one copy, so this ${best.form.toLowerCase()} filing is counted once.`,
          recordIds: [id],
          changesFigures: false,
        })
      }
    }
    if (distinct.size > 1) {
      issues.push({
        code: 'conflicting-id',
        severity: 'high',
        category: 'duplicate',
        title: `${distinct.size} different records share the ID ${id}`,
        found: `Records with the same ID ${id} contain different details, so they cannot all be correct.`,
        action: 'Kept all of them and marked them. Check the original filings to see which is right.',
        recordIds: [id],
        changesFigures: false,
      })
    }
  }

  const sorted = [...kept].sort(byDateThenId)

  // Records out of date order in the file (compared after removing duplicates).
  const fileOrder = [...kept].sort((a, b) => a.index - b.index)
  const inversions: string[] = []
  for (let i = 1; i < fileOrder.length; i++) {
    const prev = fileOrder[i - 1]!
    const cur = fileOrder[i]!
    if (cur.filedOn < prev.filedOn) inversions.push(`${cur.id} (${formatDate(cur.filedOn)}) comes after ${prev.id} (${formatDate(prev.filedOn)})`)
  }
  if (inversions.length > 0) {
    issues.push({
      code: 'out-of-order',
      severity: 'low',
      category: 'format',
      title: 'Records are not in date order',
      found: `In the file, ${inversions.slice(0, 3).join('; ')}${inversions.length > 3 ? `; and ${inversions.length - 3} more` : ''}.`,
      action: 'Sorted every record by its filing date. Nothing on this page depends on the order in the file.',
      recordIds: [],
      changesFigures: false,
    })
  }

  return { filings: sorted, duplicatesRemoved, issues }
}
