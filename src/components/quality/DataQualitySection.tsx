import { ChevronDown, CircleCheck } from 'lucide-react'
import { plural } from '../../lib/format'
import type { CompanyData, DataIssue } from '../../lib/types'
import { Badge, Card, RecordId, Section, SEVERITY } from '../ui'

export function DataQualitySection({ data }: { data: CompanyData }) {
  const problems = data.issues.filter((i) => i.severity !== 'info')
  const notes = data.issues.filter((i) => i.severity === 'info')
  const changed = problems.filter((i) => i.changesFigures).length
  const s = data.stats

  const steps = [
    `${plural(s.recordsInFile, 'record')} in the file`,
    s.recordsSkipped > 0 && `${s.recordsSkipped} unusable`,
    s.duplicatesRemoved > 0 && `${plural(s.duplicatesRemoved, 'duplicate')} removed`,
    `${plural(s.recordsUsed, 'filing')} used`,
    s.revisionsMerged > 0 && `${plural(s.revisionsMerged, 'revision')} applied`,
    s.valuesCorrected > 0 && `${plural(s.valuesCorrected, 'unit error')} corrected`,
  ].filter((x): x is string => !!x)

  return (
    <Section
      id="data-notes"
      title="Data notes"
      description={
        problems.length === 0
          ? 'We checked every record for duplicates, conflicting figures, gaps and format errors.'
          : `The raw filings had ${plural(problems.length, 'problem')}${changed ? `, and ${changed} of the fixes change figures on this page` : ''}. Here is each problem, the evidence, and what we did.`
      }
    >
      <Card className="px-4 py-3 sm:px-6">
        <h3 className="sr-only">How the data was processed</h3>
        <ol className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink-2">
          {steps.map((step, i) => (
            <li key={step} className="flex items-center gap-2">
              {i > 0 && <span className="text-slate-300" aria-hidden>→</span>}
              <span className="tabular-nums">{step}</span>
            </li>
          ))}
        </ol>
        <p className="mt-1.5 text-[13px] leading-5 text-muted">
          All money converted to rupees, dates written one way, records sorted by filing date. The original file is never changed.
        </p>
      </Card>

      {problems.length === 0 ? (
        <Card className="mt-4 flex items-center gap-3 px-4 py-4 sm:px-6">
          <CircleCheck className="size-5 shrink-0 text-emerald-600" aria-hidden />
          <p className="text-sm text-ink-2">No problems found. Every figure is shown exactly as filed, converted to rupees.</p>
        </Card>
      ) : (
        <div className="mt-4 space-y-3">
          <h3 className="sr-only">Problems found</h3>
          {problems.map((issue, i) => (
            <IssueCard key={`${issue.code}-${i}`} issue={issue} defaultOpen={issue.severity === 'high'} />
          ))}
        </div>
      )}

      {notes.length > 0 && (
        <>
          <h3 className="mt-8 mb-1 text-base font-semibold tracking-tight text-ink">Worth knowing</h3>
          <p className="mb-3 text-sm text-muted">Not errors, but things that affect how the figures should be read.</p>
          <div className="space-y-3">
            {notes.map((issue, i) => (
              <IssueCard key={`${issue.code}-${i}`} issue={issue} />
            ))}
          </div>
        </>
      )}
    </Section>
  )
}

function IssueCard({ issue, defaultOpen = false }: { issue: DataIssue; defaultOpen?: boolean }) {
  const sev = SEVERITY[issue.severity]
  return (
    <details open={defaultOpen} className="group rounded-xl border border-line bg-white">
      <summary className="flex cursor-pointer items-start gap-3 px-4 py-3.5 sm:px-6">
        <Badge tone={sev.tone} className="mt-0.5 w-16 shrink-0 justify-center">
          {sev.label}
        </Badge>
        <span className="min-w-0 flex-1">
          <span className="block font-medium text-pretty break-words text-ink">{issue.title}</span>
          {issue.changesFigures && <span className="mt-0.5 block text-[13px] text-amber-800">Changes figures on this page</span>}
        </span>
        <ChevronDown className="mt-1 size-4 shrink-0 text-muted transition-transform group-open:rotate-180" aria-hidden />
      </summary>
      <div className="grid gap-4 border-t border-line px-4 py-4 text-[15px] leading-6 sm:grid-cols-2 sm:gap-8 sm:px-6">
        <div>
          <h4 className="text-[12px] font-semibold tracking-wide text-muted uppercase">What we found</h4>
          <p className="mt-1 text-pretty break-words text-ink-2">{issue.found}</p>
        </div>
        <div>
          <h4 className="text-[12px] font-semibold tracking-wide text-muted uppercase">What we did</h4>
          <p className="mt-1 text-pretty break-words text-ink-2">{issue.action}</p>
          {issue.recordIds.length > 0 && (
            <p className="mt-2 text-[13px] text-muted">
              {issue.recordIds.length === 1 ? 'Record' : 'Records'}:{' '}
              {issue.recordIds.slice(0, 12).map((id, i) => (
                <span key={`${id}-${i}`}>
                  {i > 0 && ', '}
                  <RecordId id={id} />
                </span>
              ))}
              {issue.recordIds.length > 12 && ` and ${issue.recordIds.length - 12} more`}
            </p>
          )}
        </div>
      </div>
    </details>
  )
}
