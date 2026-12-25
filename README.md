# Company report: a company's filings as a one-minute story

A single page that turns a company's MCA filings (`filings.json`) into something a business owner, CA or lawyer can read in a minute. It has a short summary, revenue and profit charts, a year-by-year timeline in plain language, and a section listing every data problem found and how it was handled.

The company and every figure in `filings.json` are made up.

## Run it

```bash
npm install
npm run dev       # local dev server
npm test          # unit tests (Vitest)
npm run verify    # prints processed figures next to the raw records, for checking by hand
npm run build     # static build in dist/, deployable to any static host
```

`npm run verify path/to/other.json` checks any other filings file the same way.

## How it is built

React, TypeScript (strict), Tailwind CSS v4, Recharts and Vite. There is no backend, router or state library.

```
filings.json            the original data: read-only, never modified (a test checks this)
src/lib/                business logic: pure TypeScript, no React imports
  read.ts               unknown JSON → typed filings; readable errors; skipped records reported
  clean.ts              duplicates removed, records sorted by date
  financials.ts         one row per financial year in rupees: revisions, unit errors, gaps, growth
  checks.ts             cross-record checks: loan dates, board changes, missing returns, shareholders
  events.ts             timeline events written in business language
  summary.ts            key facts and the plain-English story
  process.ts            the pipeline that runs all of the above
  dates.ts money.ts format.ts forms.ts collections.ts   helpers (Indian FY, lakh/crore, MCA form guide)
  *.test.ts             64 unit tests, including regressions and edge cases
src/components/         the page: Overview, Financials, Timeline, Data notes, states
scripts/verify-financials.ts
```

The UI only ever receives `ProcessResult`: either processed `CompanyData` or a readable `LoadError`. Every adjustment the pipeline makes is recorded as a `DataIssue` with a severity, the evidence found, the action taken and the record IDs affected. The Data notes section displays exactly these records.

## Problems found in the sample, and how each is handled

| Problem | Evidence | Handling |
|---|---|---|
| FY 2023-24 unit is wrong | Filed as 8.91 "lakhs": ₹6.38 Cr → ₹8.91 L → ₹11.25 Cr. The margin (8.6%) matches the years either side. | Read as crores, shown as corrected, as-filed values kept |
| Loan repaid before it was taken | Repayment S1190 is dated 30 Jun 2019; the loan S1102 was taken 20 Jan 2020 | Repayment kept, date marked uncertain, placed by its ID (Dec 2022 – Oct 2023) |
| Three units across years | rupees (FY17), crores (FY23), lakhs (others) | All converted to rupees |
| Duplicate record | S1081 appears twice; only the date format differs | Counted once |
| FY 2021-22 filed twice | S1166 original, S1171 revised | Revised figures used, original shown |
| FY 2020-21 accounts missing | No record | Shown as a gap, never estimated |
| Annual returns missing | 6 of 9 years | Described as "not in this file", never "not filed" |
| Records out of date order | S1129/S1130, S1190 | Sorted by date |

Observations that are not errors: the first year is a part-year (8.7 months), FY 2019-20 was filed later than usual, the shareholder change can't be dated, and capital details are incomplete.

The checks are general rules, not written for this one file. For example, a unit is corrected only when the value is more than 20× off **both** neighbouring years and a different unit makes it fit. First and last years are flagged but never corrected.

Other files can trigger checks the sample does not need: profit or revenue that can't be read (each is validated on its own, so an "N/A" profit keeps a good revenue figure), a loan repayment whose amount differs from the loan (repayment shown as uncertain), accounts or annual returns dated before their financial year ended, negative revenue, and profit larger than revenue. Zero profit is treated as break-even, not as a profit.

## Empty, invalid and large input

"Check another file" (top bar or footer) loads any JSON file through the same pipeline:

- **Invalid JSON:** says what is wrong and roughly where (line and column).
- **Wrong shape:** says what was expected.
- **Empty filings list:** shows the company header and an explanation, not empty charts.
- **Unusable records:** skipped and listed in Data notes; the rest of the file is still shown.
- **Long histories:** charts keep every year on one axis; the timeline shows the latest six years with "Show all", and at most 25 events per year until "Show more" is pressed.
- **Large files:** processing is linear; 25,000 filings are processed in well under a second.
- **Formatting quirks:** a UTF-8 byte-order mark, ISO date-times and day-first dates are all accepted.
- **Files over 5 MB:** refused with a clear message.

## Deploying

`npm run build` produces a static site in `dist/` with relative asset paths, so it works as is on Netlify, Vercel, GitHub Pages or Cloudflare Pages. The "Download filings" link serves a byte-identical copy of `filings.json`.
