import type { ReactNode } from 'react'
import { FileSearch, Inbox, RotateCcw, TriangleAlert, Upload } from 'lucide-react'
import type { CompanyData, LoadError } from '../lib/types'
import { CompanyHeader } from './CompanyHeader'
import { buttonClass, Card, CONTAINER } from './ui'

function StateCard({ icon, title, children, actions, level = 1 }: {
  icon: ReactNode
  title: string
  level?: 1 | 2
  children: ReactNode
  actions: ReactNode
}) {
  return (
    <div className={`${CONTAINER} py-10 sm:py-16`}>
      <Card className="mx-auto max-w-xl px-6 py-8 text-center sm:px-10 sm:py-10">
        <div className="mx-auto mb-4 flex size-11 items-center justify-center rounded-full bg-slate-100">{icon}</div>
        {level === 1 ? (
          <h1 className="text-lg font-semibold tracking-tight text-ink">{title}</h1>
        ) : (
          <h2 className="text-lg font-semibold tracking-tight text-ink">{title}</h2>
        )}
        <div className="mt-2 text-[15px] leading-6 text-muted">{children}</div>
        <div className="mt-6 flex flex-col justify-center gap-2 sm:flex-row">{actions}</div>
      </Card>
    </div>
  )
}

export function ErrorState({ error, fileName, onPickFile, onReset }: {
  error: LoadError
  fileName: string
  onPickFile: () => void
  onReset: () => void
}) {
  return (
    <StateCard
      icon={<TriangleAlert className="size-5 text-amber-700" aria-hidden />}
      title={error.title}
      actions={
        <>
          <button type="button" onClick={onPickFile} className={buttonClass('primary')}>
            <Upload className="size-4" aria-hidden /> Choose another file
          </button>
          <button type="button" onClick={onReset} className={buttonClass('secondary')}>
            <RotateCcw className="size-4" aria-hidden /> Back to the sample
          </button>
        </>
      }
    >
      <p role="alert">{error.message}</p>
      <p className="mt-3 text-[13px] break-all">
        File: <span className="font-mono">{fileName}</span>
      </p>
    </StateCard>
  )
}

export function EmptyState({ data, onPickFile, onReset }: { data: CompanyData; onPickFile: () => void; onReset: () => void }) {
  const skipped = data.stats.recordsSkipped
  return (
    <>
      <CompanyHeader data={data} />
      <StateCard
        icon={<Inbox className="size-5 text-slate-600" aria-hidden />}
        level={2}
        title={skipped > 0 ? 'None of the filings could be used' : 'No filings in this file yet'}
        actions={
          <>
            <button type="button" onClick={onPickFile} className={buttonClass('primary')}>
              <Upload className="size-4" aria-hidden /> Choose another file
            </button>
            <button type="button" onClick={onReset} className={buttonClass('secondary')}>
              <RotateCcw className="size-4" aria-hidden /> Back to the sample
            </button>
          </>
        }
      >
        {skipped > 0 ? (
          <p>
            The file lists {data.stats.recordsInFile} records, but each is missing a form type or a readable date.{' '}
            {data.issues[0] && <span className="block pt-2 text-[13px]">{data.issues[0].found}</span>}
          </p>
        ) : (
          <p>The file was read correctly, but its list of filings is empty, so there is no story to tell. Once filings are added, they will appear here.</p>
        )}
      </StateCard>
    </>
  )
}

export function SourceBanner({ fileName, onReset }: { fileName: string; onReset: () => void }) {
  return (
    <div className="border-b border-blue-200 bg-brand-50">
      <div className={`${CONTAINER} flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2 text-sm`}>
        <p className="flex min-w-0 items-center gap-2 text-brand">
          <FileSearch className="size-4 shrink-0" aria-hidden />
          <span className="truncate">
            Showing your file: <span className="font-medium">{fileName}</span>
          </span>
        </p>
        <button type="button" onClick={onReset} className="font-medium text-brand-600 underline-offset-2 hover:underline">
          Back to the sample
        </button>
      </div>
    </div>
  )
}
