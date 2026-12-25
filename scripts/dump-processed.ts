/** Writes the processed result as JSON (for independent cross-checking). Usage: tsx scripts/dump-processed.ts <in.json> <out.json> */
import { readFileSync, writeFileSync } from 'node:fs'
import { processJsonText } from '../src/lib/process'

const [input = 'filings.json', output = 'processed.json'] = process.argv.slice(2)
const result = processJsonText(readFileSync(input, 'utf8'))
writeFileSync(output, JSON.stringify(result, null, 1))
console.log(result.ok ? `ok → ${output}` : `error: ${result.error.title}`)
