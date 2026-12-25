import {
  BadgeIndianRupee, Building2, ChevronDown, CircleCheck, File, FilePen, FileText, Info, Landmark, TriangleAlert, UserRoundCog, Users,
  type LucideIcon,
} from 'lucide-react'
import { useState } from 'react'
import { pushTo } from '../../lib/collections'
import { formatDate } from '../../lib/format'
import { FORM_GUIDE } from '../../lib/forms'
import type { CompanyEvent, EventKind, FilingKind } from '../../lib/types'
import { Badge, Card, cx, RecordId, Section } from '../ui'

const ICONS: Record<EventKind, LucideIcon> = {
  incorporation: Building2,
  accounts: FileText,
  accounts_revised: FilePen,
  annual_return: Users,
  funding: BadgeIndianRupee,
  loan_taken: Landmark,
  loan_repaid: CircleCheck,
  board_change: UserRoundCog,
  other: File,
}

/** How many calendar years to show before "Show all". */
const INITIAL_YEARS = 6
/** How many events to show in one year before "Show more"; keeps huge files responsive. */
const EVENTS_PER_YEAR = 25

export function TimelineSection({ events }: { events: CompanyEvent[] }) {
  const [showAll, setShowAll] = useState(false)

  const groups = new Map<string, CompanyEvent[]>()
  for (const e of [...events].reverse()) {
    const year = e.date.slice(0, 4)
    pushTo(groups, year, e)
  }
  const years = [...groups.keys()]
  const visible = showAll ? years : years.slice(0, INITIAL_YEARS)
  const kinds = [...new Set(events.map((e) => e.filingKind))]

  return (
    <Section
      id="timeline"
      title="Year by year"
      description="Every filing in date order, newest first, explained in plain language."
    >
      <Glossary kinds={kinds} />
      <Card className="mt-4 divide-y divide-line">
        {visible.map((year) => (
          <YearGroup key={year} year={year} events={groups.get(year)!} />
        ))}
      </Card>
      {years.length > INITIAL_YEARS && (
        <div className="mt-3 flex justify-center">
          <button
            type="button"
            onClick={() => setShowAll((s) => !s)}
            aria-expanded={showAll}
            className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium text-brand-600 hover:bg-brand-50"
          >
            {showAll ? 'Show fewer years' : `Show all ${years.length} years`}
            <ChevronDown className={cx('size-4 transition-transform', showAll && 'rotate-180')} aria-hidden />
          </button>
        </div>
      )}
    </Section>
  )
}

function YearGroup({ year, events }: { year: string; events: CompanyEvent[] }) {
  const [limit, setLimit] = useState(EVENTS_PER_YEAR)
  const shown = events.length > limit ? events.slice(0, limit) : events
  const hidden = events.length - shown.length
  return (
    <div className="grid gap-3 px-4 py-5 sm:grid-cols-[88px_1fr] sm:gap-6 sm:px-6">
      <h3 className="text-lg font-semibold tracking-tight text-ink tabular-nums sm:pt-0.5">{year}</h3>
      <div>
        <ol className="space-y-5">
          {shown.map((e) => (
            <TimelineEvent key={e.key} event={e} />
          ))}
        </ol>
        {hidden > 0 && (
          <button
            type="button"
            onClick={() => setLimit((n) => n + 100)}
            className="mt-4 rounded-lg px-3 py-2 text-sm font-medium text-brand-600 hover:bg-brand-50"
          >
            Show {Math.min(hidden, 100).toLocaleString('en-IN')} more from {year}
            <span className="text-muted"> ({hidden.toLocaleString('en-IN')} not shown)</span>
          </button>
        )}
      </div>
    </div>
  )
}

function TimelineEvent({ event: e }: { event: CompanyEvent }) {
  const Icon = ICONS[e.kind]
  const guide = FORM_GUIDE[e.filingKind]
  return (
    <li className="flex gap-3.5">
      <span
        className={cx(
          'mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full ring-1 ring-inset',
          e.flags.some((f) => f.tone === 'warning') ? 'bg-amber-50 text-amber-700 ring-amber-200' : 'bg-slate-50 text-slate-600 ring-line',
        )}
        aria-hidden
      >
        <Icon className="size-4" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5">
          <p className="font-medium text-pretty break-words text-ink">{e.title}</p>
          <p className={cx('max-w-full text-[13px] text-pretty tabular-nums', e.dateUncertain ? 'font-medium text-amber-800' : 'text-muted')}>
            {e.dateLabel ?? formatDate(e.date)}
          </p>
        </div>
        <p className="mt-0.5 text-[15px] leading-6 text-pretty break-words text-ink-2">{e.detail}</p>
        {e.flags.length > 0 && (
          <ul className="mt-2 flex flex-wrap gap-1.5">
            {e.flags.map((f) => (
              <li key={f.text}>
                <Badge tone={f.tone === 'warning' ? 'warning' : 'neutral'} className="text-left">
                  {f.tone === 'warning' ? <TriangleAlert className="size-3 shrink-0" aria-hidden /> : <Info className="size-3 shrink-0" aria-hidden />}
                  {f.text}
                </Badge>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-1.5 text-[12px] text-muted">
          {guide.name}
          {guide.mcaForm && <> · form {guide.mcaForm}</>} · {e.sourceIds.map((id, i) => (
            <span key={id}>
              {i > 0 && ', '}
              <RecordId id={id} />
            </span>
          ))}
        </p>
      </div>
    </li>
  )
}

function Glossary({ kinds }: { kinds: FilingKind[] }) {
  const order: FilingKind[] = ['incorporation', 'accounts', 'annual_return', 'share_allotment', 'loan_registered', 'loan_repaid', 'director_joined', 'director_left', 'other']
  const present = order.filter((k) => kinds.includes(k))
  return (
    <details className="group rounded-xl border border-line bg-white">
      <summary className="flex cursor-pointer items-center justify-between gap-3 px-4 py-3 text-sm font-medium text-ink sm:px-6">
        <span className="flex items-center gap-2">
          <Info className="size-4 text-brand-600" aria-hidden />
          What do these filings mean?
        </span>
        <ChevronDown className="size-4 text-muted transition-transform group-open:rotate-180" aria-hidden />
      </summary>
      <dl className="grid gap-x-8 gap-y-4 border-t border-line px-4 py-4 text-sm sm:grid-cols-2 sm:px-6">
        {present.map((k) => (
          <div key={k}>
            <dt className="font-medium text-ink">
              {FORM_GUIDE[k].name}
              {FORM_GUIDE[k].mcaForm && <span className="ml-1.5 font-normal text-muted">form {FORM_GUIDE[k].mcaForm}</span>}
            </dt>
            <dd className="mt-0.5 leading-6 text-ink-2">{FORM_GUIDE[k].explains}</dd>
          </div>
        ))}
      </dl>
    </details>
  )
}
