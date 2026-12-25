import { useEffect, useState } from 'react'
import { cx, CONTAINER } from './ui'

const SECTIONS = [
  { id: 'overview', label: 'Overview' },
  { id: 'financials', label: 'Financials' },
  { id: 'timeline', label: 'Timeline' },
  { id: 'data-notes', label: 'Data notes', short: 'Notes' },
] as const

/** Which section is currently in view (the last one whose top has passed the nav). */
function useActiveSection(ids: readonly string[]): string {
  const [active, setActive] = useState(ids[0]!)
  useEffect(() => {
    const update = () => {
      let current = ids[0]!
      for (const id of ids) {
        const el = document.getElementById(id)
        if (el && el.getBoundingClientRect().top <= 120) current = id
      }
      const atBottom = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4
      setActive(atBottom ? ids[ids.length - 1]! : current)
    }
    update()
    window.addEventListener('scroll', update, { passive: true })
    window.addEventListener('resize', update)
    return () => {
      window.removeEventListener('scroll', update)
      window.removeEventListener('resize', update)
    }
  }, [ids])
  return active
}

const IDS = SECTIONS.map((s) => s.id)

export function SectionNav({ problemCount }: { problemCount: number }) {
  const active = useActiveSection(IDS)
  return (
    <nav aria-label="Sections" className="sticky top-0 z-20 border-b border-line bg-white/95 backdrop-blur supports-[backdrop-filter]:bg-white/85">
      <div className={`${CONTAINER} no-scrollbar flex overflow-x-auto sm:gap-1`}>
        {SECTIONS.map((s) => (
          <a
            key={s.id}
            aria-label={s.id === 'data-notes' ? `${s.label}${problemCount > 0 ? `, ${problemCount} problems` : ''}` : undefined}
            href={`#${s.id}`}
            aria-current={active === s.id ? 'true' : undefined}
            className={cx(
              'relative inline-flex h-12 shrink-0 items-center gap-1.5 px-2.5 text-sm font-medium transition-colors sm:px-3',
              active === s.id ? 'text-ink' : 'text-muted hover:text-ink',
            )}
          >
            {'short' in s ? (
              <>
                <span className="sm:hidden">{s.short}</span>
                <span className="hidden sm:inline">{s.label}</span>
              </>
            ) : (
              s.label
            )}
            {s.id === 'data-notes' && problemCount > 0 && (
              <span className="rounded-full bg-amber-100 px-1.5 text-[11px] leading-[18px] font-semibold text-amber-900 tabular-nums">{problemCount}</span>
            )}
            <span aria-hidden className={cx('absolute inset-x-3 bottom-0 h-0.5 rounded-full', active === s.id ? 'bg-brand' : 'bg-transparent')} />
          </a>
        ))}
      </div>
    </nav>
  )
}
