/**
 * Step 1 of the pipeline: turn unknown input into typed filings.
 * Never throws. Records that cannot be used are reported, not silently dropped.
 */
import { parseDate, parseFinancialYear } from './dates'
import { kindForForm } from './forms'
import { parseAmount, parseUnit } from './money'
import type { Filing, FinancialYear, LoadError } from './types'

export interface SkippedRecord {
  index: number
  id: string | null
  reason: string
}

/** A value that had to be read from a non-standard format. */
export interface FormatFix {
  id: string
  field: string
  written: string
  read: string
}

export interface MissingValue {
  id: string
  form: string
  field: string
  /** Why it counts as missing when a value was present, e.g. 'unreadable "N/A"'. */
  detail?: string
}

export interface ReadResult {
  company: string | null
  note: string | null
  recordsInFile: number
  filings: Filing[]
  skipped: SkippedRecord[]
  fixes: FormatFix[]
  missing: MissingValue[]
  ambiguousDates: string[]
}

export type ReadOutcome = { ok: true; value: ReadResult } | { ok: false; error: LoadError }

export const MAX_FILE_BYTES = 5 * 1024 * 1024

/** Parses JSON text, turning syntax errors into a message a person can act on. */
export function parseJsonText(text: string): { ok: true; value: unknown } | { ok: false; error: LoadError } {
  // Files saved by some Windows editors start with a byte-order mark, which JSON.parse rejects.
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1)
  if (text.trim() === '') {
    return { ok: false, error: { title: 'This file is empty', message: 'There is nothing in it to read. Choose a filings file in JSON format.' } }
  }
  try {
    return { ok: true, value: JSON.parse(text) }
  } catch (e) {
    const raw = e instanceof Error ? e.message : String(e)
    let where = ''
    const lc = /line (\d+) column (\d+)/i.exec(raw)
    const pos = /position (\d+)/i.exec(raw)
    if (lc) where = ` near line ${lc[1]}, column ${lc[2]}`
    else if (pos) {
      const before = text.slice(0, Number(pos[1]))
      const line = before.split('\n').length
      const col = before.length - before.lastIndexOf('\n')
      where = ` near line ${line}, column ${col}`
    }
    return {
      ok: false,
      error: {
        title: 'This file isn’t valid JSON',
        message: `The file could not be read${where}. Check for a missing comma, bracket or quote.`,
      },
    }
  }
}

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

const cleanText = (v: unknown): string | null => {
  if (typeof v !== 'string') return null
  const t = v.trim().replace(/\s+/g, ' ')
  return t === '' ? null : t
}

const REQUIRED_FIELDS: Partial<Record<Filing['kind'], string[]>> = {
  accounts: ['financial_year', 'unit', 'revenue', 'profit'],
  annual_return: ['financial_year', 'shareholders'],
  share_allotment: ['shares', 'raised_inr'],
  loan_registered: ['lender', 'amount_inr'],
  loan_repaid: ['lender', 'amount_inr'],
  director_left: ['name'],
  director_joined: ['name'],
}

/** Checks the overall shape, then reads each record. */
export function readDataset(input: unknown): ReadOutcome {
  if (!isObject(input)) {
    return {
      ok: false,
      error: {
        title: 'This isn’t a filings file',
        message: Array.isArray(input)
          ? 'The file is a bare list. Expected an object with a "company" name and a "filings" list.'
          : 'Expected an object with a "company" name and a "filings" list.',
      },
    }
  }
  if (!('filings' in input)) {
    return { ok: false, error: { title: 'No filings found', message: 'The file has no "filings" list, so there is nothing to show.' } }
  }
  if (!Array.isArray(input.filings)) {
    return { ok: false, error: { title: 'Filings are in the wrong format', message: '"filings" should be a list of records.' } }
  }

  const result: ReadResult = {
    company: cleanText(input.company),
    note: cleanText(input.note),
    recordsInFile: input.filings.length,
    filings: [],
    skipped: [],
    fixes: [],
    missing: [],
    ambiguousDates: [],
  }

  input.filings.forEach((raw, index) => {
    const filing = readRecord(raw, index, result)
    if (filing) result.filings.push(filing)
  })
  return { ok: true, value: result }
}

function readRecord(raw: unknown, index: number, out: ReadResult): Filing | null {
  if (!isObject(raw)) {
    out.skipped.push({ index, id: null, reason: 'the record is not an object' })
    return null
  }
  const idRaw = raw.id
  const id = typeof idRaw === 'string' && idRaw.trim() ? idRaw.trim() : typeof idRaw === 'number' ? String(idRaw) : null
  const form = cleanText(raw.form)
  if (!form) {
    out.skipped.push({ index, id, reason: 'it has no form type' })
    return null
  }
  const date = parseDate(raw.filed)
  if (!date) {
    const written = typeof raw.filed === 'string' ? `"${raw.filed}"` : 'missing'
    out.skipped.push({ index, id, reason: `its filing date is ${written === 'missing' ? 'missing' : `unreadable (${written})`}` })
    return null
  }
  const safeId = id ?? `row ${index + 1}`
  if (!id) out.missing.push({ id: safeId, form, field: 'id' })
  if (!date.wasIso) out.fixes.push({ id: safeId, field: 'filed', written: String(raw.filed), read: date.iso })
  if (date.ambiguous) out.ambiguousDates.push(safeId)

  const kind = kindForForm(form)
  let financialYear: FinancialYear | null = null
  if (raw.financial_year !== null && raw.financial_year !== undefined) {
    financialYear = parseFinancialYear(raw.financial_year)
    if (financialYear && financialYear.label !== raw.financial_year) {
      out.fixes.push({ id: safeId, field: 'financial_year', written: String(raw.financial_year), read: financialYear.label })
    }
  }

  for (const field of REQUIRED_FIELDS[kind] ?? []) {
    const v = raw[field]
    if (v === undefined || v === null || v === '') out.missing.push({ id: safeId, form, field })
  }
  if (financialYear === null && raw.financial_year && (kind === 'accounts' || kind === 'annual_return')) {
    out.missing.push({ id: safeId, form, field: 'financial_year', detail: `unreadable "${String(raw.financial_year)}"` })
  }

  const amount = (field: string): number | null => {
    const v = raw[field]
    const parsed = parseAmount(v)
    if (!parsed) {
      // Present but unreadable (e.g. "N/A"): record it, so it is never silently dropped.
      if (v !== undefined && v !== null && v !== '') out.missing.push({ id: safeId, form, field, detail: `unreadable "${String(v)}"` })
      return null
    }
    if (parsed.fromText) out.fixes.push({ id: safeId, field, written: String(raw[field]), read: String(parsed.value) })
    return parsed.value
  }

  const base = { id: safeId, form, filedOn: date.iso, filedAsWritten: String(raw.filed), financialYear, index }

  switch (kind) {
    case 'incorporation':
      return {
        ...base,
        kind,
        directors: Array.isArray(raw.directors) ? raw.directors.map(cleanText).filter((n): n is string => n !== null) : [],
        capitalInr: amount('capital_inr'),
      }
    case 'accounts': {
      const unit = parseUnit(raw.unit)
      if (raw.unit !== undefined && raw.unit !== null && !unit) out.missing.push({ id: safeId, form, field: 'unit', detail: `unrecognised "${String(raw.unit)}"` })
      return { ...base, kind, unit, revenue: amount('revenue'), profit: amount('profit'), note: cleanText(raw.note) }
    }
    case 'annual_return':
      return { ...base, kind, shareholders: amount('shareholders') }
    case 'share_allotment':
      return { ...base, kind, shares: amount('shares'), raisedInr: amount('raised_inr') }
    case 'loan_registered':
    case 'loan_repaid':
      return { ...base, kind, lender: cleanText(raw.lender), amountInr: amount('amount_inr') }
    case 'director_left':
    case 'director_joined':
      return { ...base, kind, name: cleanText(raw.name) }
    default: {
      const { id: _i, form: _f, filed: _d, financial_year: _y, ...fields } = raw
      return { ...base, kind: 'other', fields }
    }
  }
}
