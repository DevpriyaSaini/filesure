import type { ReactNode } from 'react'
import type { Severity } from '../lib/types'

export const CONTAINER = 'mx-auto w-full max-w-[1120px] px-4 sm:px-6 lg:px-8'

export function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ')
}

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx('rounded-xl border border-line bg-white', className)}>{children}</div>
}

export function Section({ id, title, description, action, children }: {
  id: string
  title: string
  description?: ReactNode
  action?: ReactNode
  children: ReactNode
}) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="pt-10 sm:pt-14">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="max-w-2xl">
          <h2 id={`${id}-title`} className="text-xl font-semibold tracking-tight text-ink">
            {title}
          </h2>
          {description && <p className="mt-1 text-[15px] leading-6 text-muted">{description}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  )
}

type Tone = 'neutral' | 'warning' | 'danger' | 'info' | 'success'

const TONES: Record<Tone, string> = {
  neutral: 'bg-slate-100 text-slate-700 ring-slate-200',
  warning: 'bg-amber-50 text-amber-900 ring-amber-200',
  danger: 'bg-red-50 text-red-800 ring-red-200',
  info: 'bg-brand-50 text-brand ring-blue-200',
  success: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
}

export function Badge({ tone = 'neutral', children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return (
    <span className={cx('inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-medium ring-1 ring-inset', TONES[tone], className)}>
      {children}
    </span>
  )
}

export const SEVERITY: Record<Severity, { label: string; tone: Tone }> = {
  high: { label: 'High', tone: 'danger' },
  medium: { label: 'Medium', tone: 'warning' },
  low: { label: 'Low', tone: 'neutral' },
  info: { label: 'Note', tone: 'info' },
}

const BUTTON = {
  primary: 'bg-brand text-white hover:bg-blue-950 border border-transparent',
  secondary: 'bg-white text-ink-2 hover:bg-slate-50 border border-line-strong',
  ghost: 'text-brand-600 hover:bg-brand-50 border border-transparent',
}

export function buttonClass(variant: keyof typeof BUTTON = 'secondary', size: 'sm' | 'md' = 'md') {
  return cx(
    'inline-flex items-center justify-center gap-2 rounded-lg font-medium whitespace-nowrap transition-colors',
    size === 'sm' ? 'h-9 px-3 text-sm' : 'h-10 px-4 text-sm',
    BUTTON[variant],
  )
}

/** Monospace record ID, as CAs cross-check against the registry. */
export function RecordId({ id }: { id: string }) {
  return <span className="font-mono text-[12px] tracking-tight text-muted">{id}</span>
}
