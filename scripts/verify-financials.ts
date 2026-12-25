/**
 * Prints processed financial values next to the raw records, so they can be
 * checked by hand against filings.json. Run: npm run verify [path/to/file.json]
 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { formatChange, formatDate, formatINR, formatPercent, fyLabel } from '../src/lib/format'
import { processJsonText } from '../src/lib/process'

const file = resolve(process.argv[2] ?? 'filings.json')
const text = readFileSync(file, 'utf8')
const raw = JSON.parse(text) as { filings: Array<Record<string, unknown>> }
const result = processJsonText(text)
if (!result.ok) {
  console.error(`${result.error.title}: ${result.error.message}`)
  process.exit(1)
}
const { financials, issues, stats, summary, events } = result.data

const pad = (s: string, n: number) => s.padEnd(n)
const lpad = (s: string, n: number) => s.padStart(n)

console.log(`\nFile: ${file}`)
console.log(`Records in file ${stats.recordsInFile} · used ${stats.recordsUsed} · duplicates removed ${stats.duplicatesRemoved} · revisions merged ${stats.revisionsMerged} · values corrected ${stats.valuesCorrected}\n`)

console.log('AS FILED (every Accounts record in the file)')
console.log(`${pad('ID', 7)}${pad('FY', 9)}${pad('Filed', 13)}${pad('Unit', 8)}${lpad('Revenue', 11)}${lpad('Profit', 10)}  Note`)
for (const f of raw.filings.filter((x) => x.form === 'Accounts')) {
  console.log(
    `${pad(String(f.id), 7)}${pad(String(f.financial_year), 9)}${pad(String(f.filed), 13)}${pad(String(f.unit), 8)}${lpad(String(f.revenue), 11)}${lpad(String(f.profit), 10)}  ${f.note ?? ''}`,
  )
}

console.log('\nPROCESSED (one row per financial year, money in rupees)')
console.log(
  `${pad('FY', 12)}${pad('Source', 8)}${lpad('Revenue ₹', 14)}${lpad('Profit ₹', 13)}${lpad('Revenue', 12)}${lpad('Profit', 11)}${lpad('Margin', 9)}${lpad('Change', 16)}  Notes`,
)
for (const r of financials) {
  if (r.status === 'missing') {
    console.log(`${pad(fyLabel(r.fy), 12)}${pad('—', 8)}${lpad('—', 14)}${lpad('—', 13)}${lpad('—', 12)}${lpad('—', 11)}${lpad('—', 9)}${lpad('—', 16)}  no accounts in file`)
    continue
  }
  const notes = [
    r.correction ? `unit corrected (${r.correction.revenueAsFiled} ${r.correction.fromUnit} → ${r.correction.toUnit})` : '',
    r.revision ? `revised; original ${r.revision.originalId}: ${r.revision.originalRevenue === null ? 'not given' : formatINR(r.revision.originalRevenue)} / ${r.revision.originalProfit === null ? 'not given' : formatINR(r.revision.originalProfit)}` : '',
    r.partialYearMonths ? `part-year (${r.partialYearMonths} months)` : '',
    r.filedLate ? 'filed late' : '',
    r.unitAsFiled !== 'lakhs' && !r.correction ? `filed in ${r.unitAsFiled}` : '',
  ].filter(Boolean)
  const change = r.revenueChange === null ? '—' : `${formatChange(r.revenueChange)}${r.changeSpanYears! > 1 ? ` (${r.changeSpanYears} yrs)` : ''}`
  const full = (v: number | null) => (v === null ? 'not given' : v.toLocaleString('en-IN'))
  const short = (v: number | null) => (v === null ? 'not given' : formatINR(v))
  console.log(
    `${pad(fyLabel(r.fy), 12)}${pad(r.sourceId!, 8)}${lpad(full(r.revenue), 14)}${lpad(full(r.profit), 13)}` +
      `${lpad(short(r.revenue), 12)}${lpad(short(r.profit), 11)}${lpad(r.margin === null ? '—' : formatPercent(r.margin), 9)}${lpad(change, 16)}  ${notes.join('; ')}`,
  )
}

console.log('\nSTORY')
for (const s of summary.story) console.log(`  ${s}`)

console.log(`\nDATA ISSUES (${issues.length})`)
for (const i of issues) console.log(`  [${i.severity.toUpperCase().padEnd(6)}] ${i.code.padEnd(28)} ${i.title}`)

console.log(`\nTIMELINE (${events.length} events)`)
for (const e of events) console.log(`  ${pad(e.dateLabel ?? formatDate(e.date), 44)} ${e.title}${e.flags.length ? `  ⚑ ${e.flags.map((f) => f.text).join(' | ')}` : ''}`)
console.log()
