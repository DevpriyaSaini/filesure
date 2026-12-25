import { Download, Upload } from 'lucide-react'
import { CONTAINER } from './ui'

export function Footer({ note, downloadHref, downloadName, onPickFile }: {
  note: string | null
  downloadHref: string | null
  downloadName: string
  onPickFile: () => void
}) {
  return (
    <footer className="border-t border-line bg-white">
      <div className={`${CONTAINER} flex flex-col gap-4 py-8 text-sm text-muted sm:flex-row sm:items-start sm:justify-between`}>
        <div className="max-w-xl space-y-1.5">
          <p>
            Built from the company’s filings with the Ministry of Corporate Affairs. Figures are converted to rupees and checked for errors before
            they are shown; every adjustment is listed under Data notes.
          </p>
          {note && <p className="text-[13px]">{note}</p>}
        </div>
        <div className="flex shrink-0 flex-wrap gap-x-5 gap-y-2 font-medium">
          {downloadHref && (
            <a href={downloadHref} download={downloadName} className="inline-flex items-center gap-1.5 text-brand-600 hover:underline">
              <Download className="size-4" aria-hidden /> Download filings (JSON)
            </a>
          )}
          <button type="button" onClick={onPickFile} className="inline-flex items-center gap-1.5 text-brand-600 hover:underline">
            <Upload className="size-4" aria-hidden /> Check another file
          </button>
        </div>
      </div>
    </footer>
  )
}
