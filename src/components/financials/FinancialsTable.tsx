import { formatChange, formatINR, formatPercent, fyLabel } from '../../lib/format'
import type { YearFinancials } from '../../lib/types'
import { Badge, Card, cx, RecordId } from '../ui'

function NotGiven() {
  return <span className="text-muted italic">Not given</span>
}

export function FinancialsTable({ rows }: { rows: YearFinancials[] }) {
  return (
    <Card className="overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[680px] border-collapse text-sm">
          <caption className="sr-only">Revenue and profit by financial year, in rupees</caption>
          <thead>
            <tr className="border-b border-line bg-slate-50 text-left text-[12px] font-semibold tracking-wide text-muted uppercase">
              <th scope="col" className="sticky left-0 bg-slate-50 px-4 py-2.5">Year</th>
              <th scope="col" className="px-4 py-2.5 text-right">Revenue</th>
              <th scope="col" className="px-4 py-2.5 text-right">Profit</th>
              <th scope="col" className="px-4 py-2.5 text-right">Margin</th>
              <th scope="col" className="px-4 py-2.5 text-right">Revenue change</th>
              <th scope="col" className="px-4 py-2.5">Notes</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map((r) => (
              <tr key={r.fy.label} className={cx(r.status === 'missing' && 'bg-slate-50')}>
                <th scope="row" className={cx('sticky left-0 px-4 py-3 text-left font-medium whitespace-nowrap text-ink', r.status === 'missing' ? 'bg-slate-50' : 'bg-white')}>
                  {fyLabel(r.fy)}
                </th>
                {r.status === 'missing' ? (
                  <td colSpan={5} className="px-4 py-3 text-muted italic">
                    No accounts for this year in the file
                  </td>
                ) : (
                  <>
                    <td className="px-4 py-3 text-right tabular-nums text-ink">{r.revenue === null ? <NotGiven /> : formatINR(r.revenue)}</td>
                    <td className={cx('px-4 py-3 text-right tabular-nums', r.profit !== null && r.profit < 0 ? 'text-loss-text' : 'text-ink')}>
                      {r.profit === null ? <NotGiven /> : formatINR(r.profit)}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-ink-2">{r.margin === null ? '—' : formatPercent(r.margin)}</td>
                    <td className="px-4 py-3 text-right whitespace-nowrap tabular-nums text-ink-2">
                      {r.revenueChange === null ? '—' : formatChange(r.revenueChange)}
                      {r.changeSpanYears !== null && r.changeSpanYears > 1 && <span className="text-muted"> ({r.changeSpanYears} yrs)</span>}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {r.correction && <Badge tone="warning">Unit corrected</Badge>}
                        {r.revision && <Badge tone="warning">Revised</Badge>}
                        {r.partialYearMonths !== null && <Badge>Part-year</Badge>}
                        {r.filedLate && <Badge>Filed late</Badge>}
                        <RecordId id={r.sourceId!} />
                      </div>
                    </td>
                  </>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  )
}
