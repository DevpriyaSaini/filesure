/**
 * Shared types for the data-processing layer.
 * Nothing in src/lib imports React: the UI consumes these types, never the raw JSON.
 */

export type Unit = 'rupees' | 'lakhs' | 'crores'

export type FilingKind =
  | 'incorporation'
  | 'accounts'
  | 'annual_return'
  | 'share_allotment'
  | 'loan_registered'
  | 'loan_repaid'
  | 'director_left'
  | 'director_joined'
  | 'other'

/** An Indian financial year, April to March. "2016-17" has startYear 2016. */
export interface FinancialYear {
  label: string
  startYear: number
}

interface FilingBase {
  id: string
  /** The form name exactly as written in the file. */
  form: string
  kind: FilingKind
  /** Normalised ISO date (yyyy-mm-dd). */
  filedOn: string
  /** The date exactly as written in the file. */
  filedAsWritten: string
  financialYear: FinancialYear | null
  /** Position of the record in the original file (0-based). */
  index: number
}

export interface IncorporationFiling extends FilingBase {
  kind: 'incorporation'
  directors: string[]
  capitalInr: number | null
}

export interface AccountsFiling extends FilingBase {
  kind: 'accounts'
  unit: Unit | null
  revenue: number | null
  profit: number | null
  note: string | null
}

export interface AnnualReturnFiling extends FilingBase {
  kind: 'annual_return'
  shareholders: number | null
}

export interface ShareAllotmentFiling extends FilingBase {
  kind: 'share_allotment'
  shares: number | null
  raisedInr: number | null
}

export interface LoanFiling extends FilingBase {
  kind: 'loan_registered' | 'loan_repaid'
  lender: string | null
  amountInr: number | null
}

export interface DirectorFiling extends FilingBase {
  kind: 'director_left' | 'director_joined'
  name: string | null
}

export interface OtherFiling extends FilingBase {
  kind: 'other'
  fields: Record<string, unknown>
}

export type Filing =
  | IncorporationFiling
  | AccountsFiling
  | AnnualReturnFiling
  | ShareAllotmentFiling
  | LoanFiling
  | DirectorFiling
  | OtherFiling

/** high/medium/low are problems in the data; info is an observation worth knowing. */
export type Severity = 'high' | 'medium' | 'low' | 'info'

export type IssueCategory =
  | 'invalid'
  | 'duplicate'
  | 'format'
  | 'units'
  | 'revision'
  | 'missing'
  | 'chronology'
  | 'consistency'
  | 'observation'

/** One entry in the record of data problems and how each was handled. */
export interface DataIssue {
  /** Stable machine-readable code, e.g. "unit-corrected". */
  code: string
  severity: Severity
  category: IssueCategory
  title: string
  /** What we found, with evidence from the file. */
  found: string
  /** What we did about it. */
  action: string
  recordIds: string[]
  /** True when handling this issue changed a figure shown to the reader. */
  changesFigures: boolean
}

export interface YearFinancials {
  fy: FinancialYear
  status: 'reported' | 'missing'
  /** All money in whole rupees. */
  revenue: number | null
  profit: number | null
  /** profit / revenue, as a fraction. */
  margin: number | null
  /** Revenue change versus the previous reported year, as a fraction. */
  revenueChange: number | null
  /** Years between this and the previous reported year (2 when a year is missing). */
  changeSpanYears: number | null
  sourceId: string | null
  filedOn: string | null
  unitAsFiled: Unit | null
  /** Set when the unit was corrected; values are as written in the file. */
  correction: {
    fromUnit: Unit
    toUnit: Unit
    revenueAsFiled: number
    profitAsFiled: number | null
  } | null
  /** Set when a later filing replaced an earlier one for the same year. */
  revision: {
    originalId: string
    originalFiledOn: string
    originalRevenue: number | null
    originalProfit: number | null
  } | null
  /** Months covered when the year is shorter than twelve (first year). */
  partialYearMonths: number | null
  /** Filed well after the company's usual filing date. */
  filedLate: boolean
  issueCodes: string[]
}

export type EventKind =
  | 'incorporation'
  | 'accounts'
  | 'accounts_revised'
  | 'annual_return'
  | 'funding'
  | 'loan_taken'
  | 'loan_repaid'
  | 'board_change'
  | 'other'

export interface EventFlag {
  tone: 'warning' | 'info'
  text: string
}

export interface CompanyEvent {
  key: string
  kind: EventKind
  /** The filing type behind the event, for plain-language explanations. */
  filingKind: FilingKind
  /** ISO date used for ordering. For uncertain dates this is our best estimate. */
  date: string
  /** Replaces the formatted date when the date is uncertain. */
  dateLabel: string | null
  dateUncertain: boolean
  title: string
  detail: string
  sourceIds: string[]
  flags: EventFlag[]
}

export interface CompanySummary {
  name: string
  incorporatedOn: string | null
  initialDirectors: string[]
  currentDirectors: string[]
  shareholders: { count: number; fy: FinancialYear } | null
  startingCapital: number | null
  equityRaised: number
  loans: { taken: number; repaid: number; outstanding: number }
  /** 'uncertain' when a repayment does not match its loan exactly. */
  loanStatus: 'none' | 'outstanding' | 'repaid' | 'uncertain'
  filingsCount: number
  firstFiledOn: string | null
  lastFiledOn: string | null
  latest: YearFinancials | null
  previous: YearFinancials | null
  first: YearFinancials | null
  reportedYears: number
  /** Reported years whose profit is known (the denominator for profitable years). */
  yearsWithProfit: number
  /** Profit above zero. */
  profitableYears: number
  /** Profit below zero. */
  lossYears: FinancialYear[]
  /** Profit exactly zero. */
  breakEvenYears: FinancialYear[]
  missingYears: FinancialYear[]
  /** Consecutive revenue increases ending at the latest reported year. */
  growthStreak: number
  /** The year the growth streak is measured from. */
  growthSince: FinancialYear | null
  /** Two or three plain-English sentences built from the data. */
  story: string[]
}

export interface ProcessingStats {
  recordsInFile: number
  recordsUsed: number
  recordsSkipped: number
  duplicatesRemoved: number
  revisionsMerged: number
  valuesCorrected: number
}

export interface CompanyData {
  summary: CompanySummary
  /** Cleaned filings: deduplicated, normalised, sorted by date. */
  filings: Filing[]
  /** One row per financial year from the first to the last, gaps included. */
  financials: YearFinancials[]
  /** Timeline events, oldest first. */
  events: CompanyEvent[]
  issues: DataIssue[]
  stats: ProcessingStats
  note: string | null
}

export interface LoadError {
  title: string
  message: string
}

export type ProcessResult = { ok: true; data: CompanyData } | { ok: false; error: LoadError }
