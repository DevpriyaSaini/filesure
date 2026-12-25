import { useEffect, useState } from 'react'
import { Bar, BarChart, CartesianGrid, Cell, LabelList, ReferenceArea, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { formatChange, formatDate, formatINR, formatINRAxis, formatPercent, fyLabel, fyShort } from '../../lib/format'
import type { YearFinancials } from '../../lib/types'
import { Card } from '../ui'

export type Metric = 'revenue' | 'profit'

/** Chart colours: validated series blue, loss red, recessive chrome. */
const C = {
  series: '#257de0',
  loss: '#ec4647',
  flag: '#d97706',
  grid: '#e9edf2',
  axis: '#cfd6df',
  tick: '#5b6475',
  label: '#334155',
  gap: '#f1f4f8',
}

interface Datum {
  /** Unique category key: the full FY label, e.g. "2016-17". */
  key: string
  short: string
  value: number | null
  row: YearFinancials
}

function useNarrow(): boolean {
  const query = '(max-width: 480px)'
  const [narrow, setNarrow] = useState(() => typeof window !== 'undefined' && window.matchMedia(query).matches)
  useEffect(() => {
    const m = window.matchMedia(query)
    const on = () => setNarrow(m.matches)
    m.addEventListener('change', on)
    return () => m.removeEventListener('change', on)
  }, [])
  return narrow
}

export function isAdjusted(r: YearFinancials): boolean {
  return r.correction !== null || r.revision !== null
}

export function BarChartCard({ metric, rows, title, id }: { metric: Metric; rows: YearFinancials[]; title: string; id: string }) {
  const narrow = useNarrow()
  // Short labels ("FY17") repeat every 100 years, so they are only used for display, never as keys.
  const longSpan = rows.length > 0 && rows[rows.length - 1]!.fy.startYear - rows[0]!.fy.startYear >= 99
  const data: Datum[] = rows.map((r) => ({
    key: r.fy.label,
    short: longSpan ? `FY${r.fy.startYear + 1}` : fyShort(r.fy),
    value: r.status === 'reported' ? r[metric] : null,
    row: r,
  }))
  const byKey = new Map(data.map((d) => [d.key, d]))
  const lastIndex = data.map((d) => d.value !== null).lastIndexOf(true)
  // Long histories: every year stays on one axis (thinner bars, thinned ticks), labels only on the latest bar.
  const many = data.length > 14
  const crowded = data.length > 20
  const hasNegative = data.some((d) => (d.value ?? 0) < 0)

  const known = rows.filter((r) => r.status === 'reported' && r[metric] !== null)
  const first = known[0]
  const last = known[known.length - 1]
  const description =
    first && last
      ? `${title} from ${fyLabel(first.fy)} (${formatINR(first[metric]!)}) to ${fyLabel(last.fy)} (${formatINR(last[metric]!)}). ` +
        rows
          .filter((r) => r[metric] === null)
          .map((r) => `${fyLabel(r.fy)} ${r.status === 'missing' ? 'has no accounts' : `has no ${metric} figure`}. `)
          .join('') +
        'Switch to the table view for every figure.'
      : ''

  const renderLabel = (props: { x?: unknown; y?: unknown; width?: unknown; height?: unknown; index?: unknown }) => {
    const x = Number(props.x)
    const y = Number(props.y)
    const w = Number(props.width)
    const h = Number(props.height)
    const d = data[Number(props.index)]
    if (!d || d.value === null || [x, y, w, h].some(Number.isNaN)) return null
    const top = Math.min(y, y + h)
    const bottom = Math.max(y, y + h)
    const cx = x + w / 2
    const negative = d.value < 0
    const isLast = Number(props.index) === lastIndex && Number(props.index) === data.length - 1
    const showValue = Number(props.index) === lastIndex || (negative && !crowded)
    const flagged = isAdjusted(d.row)
    const valueY = negative ? bottom + 14 : top - 7
    const flagY = negative ? top - 9 : top - (showValue ? 24 : 9)
    return (
      <g pointerEvents="none">
        {showValue && (
          <text x={isLast ? x + w : cx} y={valueY} textAnchor={isLast ? 'end' : 'middle'} fontSize={narrow ? 10.5 : 11.5} fontWeight={600} fill={C.label}>
            {formatINR(d.value)}
          </text>
        )}
        {flagged && <circle cx={cx} cy={flagY} r={3.5} fill={C.flag} stroke="#fff" strokeWidth={1.5} />}
      </g>
    )
  }

  return (
    <Card className="min-w-0 p-4 sm:p-5">
      <figure aria-labelledby={`${id}-cap`} aria-describedby={`${id}-desc`}>
        <figcaption id={`${id}-cap`} className="text-sm font-semibold text-ink">
          {title}
        </figcaption>
        <p id={`${id}-desc`} className="sr-only">
          {description}
        </p>
        <div className="mt-3">
          <div>
            <ResponsiveContainer width="100%" height={narrow ? 230 : 260}>
              <BarChart data={data} margin={{ top: 30, right: 6, left: 0, bottom: 0 }} barCategoryGap={crowded ? '12%' : narrow ? '22%' : '30%'}>
                <CartesianGrid vertical={false} stroke={C.grid} />
                <XAxis
                  dataKey="key"
                  tickFormatter={(k: string) => byKey.get(k)?.short ?? k}
                  tickLine={false}
                  axisLine={{ stroke: C.axis }}
                  tick={{ fontSize: narrow ? 10.5 : 12, fill: C.tick }}
                  interval={many ? 'preserveStartEnd' : 0}
                  minTickGap={many ? 14 : 4}
                  tickMargin={6}
                />
                <YAxis
                  tickFormatter={formatINRAxis}
                  tickLine={false}
                  axisLine={false}
                  tick={{ fontSize: narrow ? 10.5 : 12, fill: C.tick }}
                  width={narrow ? 50 : 60}
                  tickCount={5}
                />
                {data
                  .filter((d) => d.value === null)
                  .map((d) => (
                    <ReferenceArea
                      key={d.key}
                      x1={d.key}
                      x2={d.key}
                      fill={C.gap}
                      fillOpacity={1}
                      ifOverflow="extendDomain"
                      label={{ value: d.row.status === 'missing' ? 'No accounts' : 'Not given', angle: -90, fontSize: narrow ? 10 : 11, fill: C.tick, position: 'center' }}
                    />
                  ))}
                {hasNegative && <ReferenceLine y={0} stroke="#94a3b8" />}
                <Tooltip
                  cursor={{ fill: 'rgba(15, 23, 42, 0.04)' }}
                  isAnimationActive={false}
                  content={({ active, label }) => (active && byKey.get(String(label)) ? <ChartTooltip d={byKey.get(String(label))!} metric={metric} /> : null)}
                />
                <Bar dataKey="value" radius={crowded ? [2, 2, 0, 0] : [4, 4, 0, 0]} maxBarSize={48} isAnimationActive={false}>
                  {data.map((d) => (
                    <Cell key={d.key} fill={(d.value ?? 0) < 0 ? C.loss : C.series} />
                  ))}
                  <LabelList dataKey="value" content={renderLabel} />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </figure>
    </Card>
  )
}

const originalText = (v: number | null) => (v === null ? 'not given' : formatINR(v))

function ChartTooltip({ d, metric }: { d: Datum; metric: Metric }) {
  const r = d.row
  if (r.status === 'missing') {
    return (
      <div className="max-w-[240px] rounded-lg border border-line bg-white px-3 py-2.5 text-[13px] shadow-sm">
        <p className="font-semibold text-ink">{fyLabel(r.fy)}</p>
        <p className="mt-1 text-muted">No accounts for this year in the file. Shown as a gap, not estimated.</p>
      </div>
    )
  }
  if (r[metric] === null) {
    return (
      <div className="max-w-[240px] rounded-lg border border-line bg-white px-3 py-2.5 text-[13px] shadow-sm">
        <p className="font-semibold text-ink">{fyLabel(r.fy)}</p>
        <p className="mt-1 text-muted">
          {metric === 'revenue' ? 'Revenue' : 'Profit'} is not given in this filing (record <span className="font-mono">{r.sourceId}</span>). Shown as a gap, not as zero.
        </p>
      </div>
    )
  }
  const value = r[metric]!
  const lines: string[] = []
  if (metric === 'revenue' && r.revenueChange !== null) {
    lines.push(`${formatChange(r.revenueChange)} ${r.changeSpanYears && r.changeSpanYears > 1 ? `over ${r.changeSpanYears} years` : 'on the year before'}`)
  }
  if (metric === 'profit' && r.margin !== null) lines.push(`${formatPercent(r.margin)} of revenue`)
  return (
    <div className="w-[240px] rounded-lg border border-line bg-white px-3 py-2.5 text-[13px] leading-5 shadow-sm">
      <p className="text-muted">{fyLabel(r.fy)}</p>
      <p className={`text-base font-semibold tracking-tight ${value < 0 ? 'text-loss-text' : 'text-ink'}`}>
        {value < 0 ? `Loss of ${formatINR(-value)}` : metric === 'profit' && value === 0 ? 'Break-even (₹0)' : formatINR(value)}
      </p>
      {lines.map((l) => (
        <p key={l} className="text-ink-2">{l}</p>
      ))}
      {r.correction && (
        <p className="mt-1.5 text-amber-800">
          Unit corrected: filed as {metric === 'revenue' ? r.correction.revenueAsFiled : r.correction.profitAsFiled} {r.correction.fromUnit}, read as {r.correction.toUnit}.
        </p>
      )}
      {r.revision && (
        <p className="mt-1.5 text-amber-800">
          Revised figure. Originally {originalText(metric === 'revenue' ? r.revision.originalRevenue : r.revision.originalProfit)} ({r.revision.originalId}).
        </p>
      )}
      {r.partialYearMonths !== null && <p className="mt-1.5 text-muted">Part-year: about {r.partialYearMonths} months.</p>}
      <p className="mt-1.5 border-t border-line pt-1.5 text-[12px] text-muted">
        Record <span className="font-mono">{r.sourceId}</span> · filed {formatDate(r.filedOn!)}
      </p>
    </div>
  )
}
