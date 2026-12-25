import { Info } from 'lucide-react'
import { formatDate, plural } from '../lib/format'
import type { CompanyData } from '../lib/types'
import { CONTAINER } from './ui'

export function companyType(name: string): string | null {
  if (/\b(private limited|pvt\.? ltd\.?)\b/i.test(name)) return 'Private limited company'
  if (/\b(limited|ltd\.?)\s*$/i.test(name)) return 'Limited company'
  if (/\bLLP\b/.test(name)) return 'Limited liability partnership'
  return null
}

export function CompanyHeader({ data }: { data: CompanyData }) {
  const { summary, note } = data
  const type = companyType(summary.name)
  const facts = [
    summary.incorporatedOn && { label: 'Incorporated', value: formatDate(summary.incorporatedOn) },
    { label: 'On record', value: plural(summary.filingsCount, 'filing') },
    summary.lastFiledOn && { label: 'Latest filing', value: formatDate(summary.lastFiledOn) },
  ].filter((f): f is { label: string; value: string } => !!f)

  return (
    <div className="border-b border-line bg-white">
      <div className={`${CONTAINER} py-7 sm:py-9`}>
        <p className="text-[13px] font-medium text-muted">{type ?? 'Company'} · MCA filings</p>
        <h1 className="mt-1.5 text-[26px] leading-[1.15] font-semibold tracking-tight text-balance break-words text-ink sm:text-[32px]">
          {summary.name}
        </h1>
        <dl className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-sm">
          {facts.map((f) => (
            <div key={f.label} className="flex gap-1.5">
              <dt className="text-muted">{f.label}</dt>
              <dd className="font-medium text-ink-2 tabular-nums">{f.value}</dd>
            </div>
          ))}
        </dl>
        {note && (
          <p className="mt-4 inline-flex max-w-full items-start gap-2 rounded-lg bg-slate-50 px-3 py-2 text-[13px] leading-5 text-muted ring-1 ring-line ring-inset">
            <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
            <span className="break-words">
              <span className="font-medium text-ink-2">Note from the file:</span> {note}
            </span>
          </p>
        )}
      </div>
    </div>
  )
}
