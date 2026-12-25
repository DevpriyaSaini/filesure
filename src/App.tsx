import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import sample from '../filings.json'
import sampleUrl from '../filings.json?url'
import { CompanyHeader } from './components/CompanyHeader'
import { DataQualitySection } from './components/quality/DataQualitySection'
import { FinancialsSection } from './components/financials/FinancialsSection'
import { Footer } from './components/Footer'
import { Overview } from './components/Overview'
import { SectionNav } from './components/SectionNav'
import { EmptyState, ErrorState, SourceBanner } from './components/States'
import { TimelineSection } from './components/timeline/TimelineSection'
import { TopBar } from './components/TopBar'
import { CONTAINER } from './components/ui'
import { processFilings, processJsonText } from './lib/process'
import { MAX_FILE_BYTES } from './lib/read'
import type { ProcessResult } from './lib/types'

type Source = { kind: 'sample' } | { kind: 'file'; name: string; text: string | null }

export default function App() {
  const [source, setSource] = useState<Source>({ kind: 'sample' })
  const [result, setResult] = useState<ProcessResult>(() => processFilings(sample))
  const inputRef = useRef<HTMLInputElement>(null)

  // The download always offers the file currently on screen, byte for byte.
  // The object URL is created and revoked inside the same effect, so React's StrictMode
  // re-run (mount → cleanup → mount) can never leave the link pointing at a revoked URL.
  const [blobHref, setBlobHref] = useState<string | null>(null)
  const uploadedText = source.kind === 'file' && result.ok ? source.text : null
  useEffect(() => {
    if (uploadedText === null) {
      setBlobHref(null)
      return
    }
    const url = URL.createObjectURL(new Blob([uploadedText], { type: 'application/json' }))
    setBlobHref(url)
    return () => URL.revokeObjectURL(url)
  }, [uploadedText])
  const downloadHref = source.kind === 'sample' ? sampleUrl : blobHref

  useEffect(() => {
    document.title = result.ok ? `${result.data.summary.name} · Company report` : 'Company report'
  }, [result])

  const pickFile = () => inputRef.current?.click()

  const onFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    window.scrollTo({ top: 0 })
    if (file.size > MAX_FILE_BYTES) {
      setSource({ kind: 'file', name: file.name, text: null })
      setResult({
        ok: false,
        error: { title: 'This file is too large', message: `It is ${(file.size / 1024 / 1024).toFixed(1)} MB. Files up to 5 MB can be checked here.` },
      })
      return
    }
    let text: string
    try {
      text = await file.text()
    } catch {
      setSource({ kind: 'file', name: file.name, text: null })
      setResult({ ok: false, error: { title: 'This file could not be opened', message: 'The browser could not read it. Check that the file is not locked or still downloading, then try again.' } })
      return
    }
    setSource({ kind: 'file', name: file.name, text })
    setResult(processJsonText(text))
  }

  const reset = () => {
    setSource({ kind: 'sample' })
    setResult(processFilings(sample))
    window.scrollTo({ top: 0 })
  }

  const fileName = source.kind === 'file' ? source.name : 'filings.json'

  return (
    <div className="flex min-h-screen flex-col">
      <a href="#main" className="sr-only rounded-md bg-white px-3 py-2 text-sm font-medium focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-50">
        Skip to content
      </a>
      <input ref={inputRef} type="file" accept=".json,application/json" className="hidden" onChange={onFile} aria-hidden tabIndex={-1} />

      <TopBar downloadHref={downloadHref} downloadName={fileName} onPickFile={pickFile} />
      <main id="main" className="flex-1">
        {source.kind === 'file' && <SourceBanner fileName={source.name} onReset={reset} />}
        {!result.ok ? (
          <ErrorState error={result.error} fileName={fileName} onPickFile={pickFile} onReset={reset} />
        ) : result.data.filings.length === 0 ? (
          <EmptyState data={result.data} onPickFile={pickFile} onReset={reset} />
        ) : (
          <>
            <CompanyHeader data={result.data} />
            <SectionNav problemCount={result.data.issues.filter((i) => i.severity !== 'info').length} />
            <div className={`${CONTAINER} pb-16`}>
              <Overview data={result.data} />
              <FinancialsSection data={result.data} />
              <TimelineSection events={result.data.events} />
              <DataQualitySection data={result.data} />
            </div>
          </>
        )}
      </main>

      <Footer note={result.ok ? result.data.note : null} downloadHref={downloadHref} downloadName={fileName} onPickFile={pickFile} />
    </div>
  )
}
