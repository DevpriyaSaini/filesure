import { Download, Upload } from 'lucide-react'
import { buttonClass, CONTAINER } from './ui'

export function Logo() {
  return (
    <svg viewBox="0 0 32 32" className="size-7 shrink-0" aria-hidden>
      <rect width="32" height="32" rx="7" fill="var(--color-brand)" />
      <rect x="8" y="17" width="4" height="7" rx="1" fill="white" />
      <rect x="14" y="12" width="4" height="12" rx="1" fill="white" />
      <rect x="20" y="8" width="4" height="16" rx="1" fill="white" opacity=".9" />
    </svg>
  )
}

export function TopBar({ downloadHref, downloadName, onPickFile }: {
  downloadHref: string | null
  downloadName: string
  onPickFile: () => void
}) {
  return (
    <header className="border-b border-line bg-white">
      <div className={`${CONTAINER} flex h-14 items-center justify-between gap-3`}>
        <div className="flex min-w-0 items-center gap-2.5">
          <Logo />
          <span className="truncate text-[15px] font-semibold tracking-tight text-ink">Company report</span>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={onPickFile} className={buttonClass('ghost', 'sm')} aria-label="Check another filings file">
            <Upload className="size-4" aria-hidden />
            <span className="hidden sm:inline">Check another file</span>
          </button>
          {downloadHref && (
            <a href={downloadHref} download={downloadName} className={buttonClass('primary', 'sm')} aria-label="Download the filings as JSON">
              <Download className="size-4" aria-hidden />
              <span className="hidden sm:inline">Download filings</span>
              <span className="sm:hidden">JSON</span>
            </a>
          )}
        </div>
      </div>
    </header>
  )
}
