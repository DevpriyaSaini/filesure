import { ArrowDownRight, ArrowUpRight, TriangleAlert } from 'lucide-react'
import type { ReactNode } from 'react'
import { formatChange, formatDate, formatINR, formatPercent, fyLabel, fyShort, joinNames } from '../lib/format'
import type { CompanyData } from '../lib/types'
import { Card, cx, Section } from './ui'

function StatTile({ label, value, sub, tone }: { label: string; value: string; sub?: ReactNode; tone?: 'loss' }) {
  return (
    <div className="min-w-0 bg-white px-4 py-4 sm:px-5">
      <p className="text-[13px] text-muted">{label}</p>
      <p className={cx('mt-1 text-[22px] leading-7 font-semibold tracking-tight sm:text-2xl', tone === 'loss' ? 'text-loss-text' : 'text-ink')}>{value}</p>
      {sub && <p className="mt-1 text-[13px] leading-5 text-muted">{sub}</p>}
    </div>
  )
}

function Change({ value, suffix }: { value: number; suffix: string }) {
  const up = value >= 0
  const Icon = up ? ArrowUpRight : ArrowDownRight
  return (
    <span className="inline-flex flex-wrap items-center gap-x-1">
      <span className={cx('inline-flex items-center font-medium', up ? 'text-emerald-700' : 'text-loss-text')}>
        <Icon className="size-3.5" aria-hidden />
        {formatChange(value)}
      </span>
      {suffix}
    </span>
  )
}

export function Overview({ data }: { data: CompanyData }) {
  const { summary: s, issues } = data
  const latest = s.latest
  const adjusted = issues.filter((i) => i.changesFigures)
  const [headline, ...rest] = s.story

  const facts: Array<{ label: string; value: ReactNode }> = []
  if (s.incorporatedOn) facts.push({ label: 'Incorporated', value: formatDate(s.incorporatedOn) })
  if (s.currentDirectors.length) {
    facts.push({
      label: s.currentDirectors.length === 1 ? 'Director' : 'Directors',
      value: <span className="break-words">{joinNames(s.currentDirectors)}</span>,
    })
  }
  if (s.shareholders) facts.push({ label: 'Shareholders', value: <>{s.shareholders.count} <span className="text-muted">(as of {fyLabel(s.shareholders.fy)})</span></> })
  if (s.startingCapital) facts.push({ label: 'Starting capital', value: formatINR(s.startingCapital) })
  if (s.equityRaised > 0) facts.push({ label: 'Raised from shares', value: formatINR(s.equityRaised) })
  if (s.loans.taken > 0) {
    facts.push({
      label: 'Secured loans',
      value:
        s.loanStatus === 'uncertain' ? (
          <>{formatINR(s.loans.taken)} <span className="text-amber-800">· repayment uncertain</span></>
        ) : s.loans.outstanding === 0 ? (
          <>{formatINR(s.loans.taken)} <span className="text-muted">· repaid</span></>
        ) : (
          <>{formatINR(s.loans.outstanding)} <span className="text-muted">outstanding</span></>
        ),
    })
  }

  return (
    <Section id="overview" title="Overview" description="The company’s story in brief, built only from the figures that passed our checks.">
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className={cx('min-w-0 p-5 sm:p-7', facts.length > 0 ? 'lg:col-span-2' : 'lg:col-span-3')}>
          <p className="text-xl leading-8 font-semibold tracking-tight text-pretty text-ink sm:text-[22px]">{headline}</p>
          {rest.length > 0 && <p className="mt-3 text-base leading-7 text-pretty text-ink-2 sm:text-[17px]">{rest.join(' ')}</p>}
          {adjusted.length > 0 && (
            <p className="mt-5 flex items-start gap-2 border-t border-line pt-4 text-sm leading-6 text-muted">
              <TriangleAlert className="mt-1 size-4 shrink-0 text-amber-600" aria-hidden />
              <span>
                The raw filings contain errors. {adjusted.length} {adjusted.length === 1 ? 'fix changes' : 'fixes change'} the figures shown here, and each one is
                explained in{' '}
                <a href="#data-notes" className="font-medium text-brand-600 underline-offset-2 hover:underline">
                  Data notes
                </a>
                .
              </span>
            </p>
          )}
        </Card>

        {facts.length > 0 && (
        <Card className="min-w-0 p-5 sm:p-6">
          <h3 className="text-sm font-semibold text-ink">Key facts</h3>
          <dl className="mt-3 divide-y divide-line text-sm">
            {facts.map((f) => (
              <div key={f.label} className="flex justify-between gap-4 py-2.5 first:pt-0 last:pb-0">
                <dt className="shrink-0 text-muted">{f.label}</dt>
                <dd className="min-w-0 text-right font-medium text-ink-2">{f.value}</dd>
              </div>
            ))}
          </dl>
        </Card>
        )}
      </div>

      {latest && (
        <div className="mt-4 grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-line bg-line lg:grid-cols-4">
          <StatTile
            label={`Revenue, ${fyLabel(latest.fy)}`}
            value={latest.revenue === null ? 'Not given' : formatINR(latest.revenue)}
            sub={
              latest.revenue === null
                ? 'Not in this filing'
                : latest.revenueChange !== null && s.previous
                  ? <Change value={latest.revenueChange} suffix={`vs ${fyShort(s.previous.fy)}`} />
                  : 'First year on file'
            }
          />
          <StatTile
            label={`${latest.profit !== null && latest.profit < 0 ? 'Loss' : 'Profit'}, ${fyLabel(latest.fy)}`}
            value={latest.profit === null ? 'Not given' : formatINR(latest.profit)}
            tone={latest.profit !== null && latest.profit < 0 ? 'loss' : undefined}
            sub={
              latest.profit === null
                ? 'Not in this filing'
                : latest.profit === 0
                  ? 'Break-even'
                  : latest.margin !== null
                    ? `${formatPercent(latest.margin)} of revenue`
                    : undefined
            }
          />
          <StatTile
            label="Profitable years"
            value={`${s.profitableYears} of ${s.yearsWithProfit}`}
            sub={
              [
                s.lossYears.length ? `Loss in ${joinNames(s.lossYears.map(fyShort))}` : '',
                s.breakEvenYears.length ? `break-even in ${joinNames(s.breakEvenYears.map(fyShort))}` : '',
              ]
                .filter(Boolean)
                .join('; ')
                .replace(/^b/, 'B') || 'No losses on file'
            }
          />
          <StatTile
            label="Growth streak"
            value={s.growthStreak > 0 ? `${s.growthStreak} ${s.growthStreak === 1 ? 'year' : 'years'}` : 'None'}
            sub={
              s.growthStreak > 0 && s.growthSince
                ? `Revenue up every reported year since ${fyShort(s.growthSince)}`
                : latest.revenueChange === null
                  ? 'Needs revenue for two years'
                  : latest.revenueChange < 0
                    ? 'Revenue fell in the latest year'
                    : 'Revenue unchanged in the latest year'
            }
          />
        </div>
      )}
    </Section>
  )
}
