import { ChartColumn, Table2 } from 'lucide-react'
import { useState } from 'react'
import type { CompanyData } from '../../lib/types'
import { Card, cx, Section } from '../ui'
import { BarChartCard, isAdjusted } from './BarChartCard'
import { FinancialsTable } from './FinancialsTable'

type View = 'chart' | 'table'

function ViewSwitch({ view, onChange }: { view: View; onChange: (v: View) => void }) {
  const options: Array<{ v: View; label: string; Icon: typeof ChartColumn }> = [
    { v: 'chart', label: 'Chart', Icon: ChartColumn },
    { v: 'table', label: 'Table', Icon: Table2 },
  ]
  return (
    <div role="group" aria-label="Show figures as" className="inline-flex rounded-lg border border-line-strong bg-white p-0.5">
      {options.map(({ v, label, Icon }) => (
        <button
          key={v}
          type="button"
          aria-pressed={view === v}
          onClick={() => onChange(v)}
          className={cx(
            'inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-sm font-medium transition-colors',
            view === v ? 'bg-slate-100 text-ink' : 'text-muted hover:text-ink',
          )}
        >
          <Icon className="size-4" aria-hidden />
          {label}
        </button>
      ))}
    </div>
  )
}

export function FinancialsSection({ data }: { data: CompanyData }) {
  const [view, setView] = useState<View>('chart')
  const rows = data.financials
  const hasMissing = rows.some((r) => r.status === 'missing')
  const hasNotGiven = rows.some((r) => r.status === 'reported' && (r.revenue === null || r.profit === null))
  const hasAdjusted = rows.some(isAdjusted)
  const hasLoss = rows.some((r) => (r.profit ?? 0) < 0)

  return (
    <Section
      id="financials"
      title="Revenue and profit"
      description="Each year’s figures from its annual accounts, converted to rupees. Hover or tap a bar for details."
      action={rows.length > 0 ? <ViewSwitch view={view} onChange={setView} /> : undefined}
    >
      {rows.length === 0 ? (
        <Card className="px-6 py-10 text-center">
          <p className="font-medium text-ink">No annual accounts in this file</p>
          <p className="mt-1 text-sm text-muted">Revenue and profit appear here once accounts with complete figures are included.</p>
        </Card>
      ) : view === 'chart' ? (
        <>
          <div className="grid gap-4 lg:grid-cols-2">
            <BarChartCard id="chart-revenue" metric="revenue" rows={rows} title="Revenue" />
            <BarChartCard id="chart-profit" metric="profit" rows={rows} title="Net profit" />
          </div>
          {(hasMissing || hasNotGiven || hasAdjusted || hasLoss) && (
            <ul className="mt-3 flex flex-wrap gap-x-6 gap-y-2 text-[13px] text-muted" aria-label="Chart key">
              {hasAdjusted && (
                <li className="flex items-center gap-2">
                  <span className="size-2.5 rounded-full bg-amber-600" aria-hidden />
                  Adjusted figure: unit corrected or filing revised
                </li>
              )}
              {hasLoss && (
                <li className="flex items-center gap-2">
                  <span className="h-2.5 w-3 rounded-sm bg-loss" aria-hidden />
                  Loss
                </li>
              )}
              {(hasMissing || hasNotGiven) && (
                <li className="flex items-center gap-2">
                  <span className="h-2.5 w-3 rounded-sm bg-slate-200" aria-hidden />
                  {hasMissing && hasNotGiven
                    ? 'No accounts, or figure not given (left blank, not estimated)'
                    : hasMissing
                      ? 'No accounts in the file (left blank, not estimated)'
                      : 'Figure not given in the filing (left blank, not estimated)'}
                </li>
              )}
            </ul>
          )}
        </>
      ) : (
        <FinancialsTable rows={rows} />
      )}
    </Section>
  )
}
