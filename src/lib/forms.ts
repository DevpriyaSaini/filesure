import type { FilingKind } from './types'

const ALIASES: Record<string, FilingKind> = {
  incorporation: 'incorporation',
  'certificate of incorporation': 'incorporation',
  accounts: 'accounts',
  'annual accounts': 'accounts',
  'financial statements': 'accounts',
  'annual return': 'annual_return',
  'share allotment': 'share_allotment',
  'allotment of shares': 'share_allotment',
  'loan registered': 'loan_registered',
  'charge created': 'loan_registered',
  'loan repaid': 'loan_repaid',
  'charge satisfied': 'loan_repaid',
  'director left': 'director_left',
  'director resigned': 'director_left',
  'director joined': 'director_joined',
  'director appointed': 'director_joined',
}

export function kindForForm(form: string): FilingKind {
  return ALIASES[form.trim().toLowerCase().replace(/\s+/g, ' ')] ?? 'other'
}

export interface FormGuide {
  /** Plain name a business owner would use. */
  name: string
  /** The MCA e-form usually behind this filing, where there is one. */
  mcaForm: string | null
  /** One sentence in business language. */
  explains: string
}

/** Plain-language explanations of the filing types, for the timeline and glossary. */
export const FORM_GUIDE: Record<FilingKind, FormGuide> = {
  incorporation: {
    name: 'Incorporation',
    mcaForm: null,
    explains: 'The company’s legal birth: it is registered with the Registrar of Companies and can start trading.',
  },
  accounts: {
    name: 'Annual accounts',
    mcaForm: 'AOC-4',
    explains: 'The year’s profit and loss statement and balance sheet, filed every year after the books are audited.',
  },
  annual_return: {
    name: 'Annual return',
    mcaForm: 'MGT-7',
    explains: 'A yearly snapshot of who owns and runs the company: shareholders, directors and share capital.',
  },
  share_allotment: {
    name: 'Share allotment',
    mcaForm: 'PAS-3',
    explains: 'The company issued new shares, usually to raise money from new or existing shareholders.',
  },
  loan_registered: {
    name: 'Loan registered (charge)',
    mcaForm: 'CHG-1',
    explains: 'A secured loan is put on public record: the lender has a claim on company assets until it is repaid.',
  },
  loan_repaid: {
    name: 'Loan repaid (charge satisfied)',
    mcaForm: 'CHG-4',
    explains: 'The lender’s claim is cleared from the public record because the loan has been repaid.',
  },
  director_left: {
    name: 'Director left',
    mcaForm: 'DIR-12',
    explains: 'A change to the board: a director resigned or was removed.',
  },
  director_joined: {
    name: 'Director joined',
    mcaForm: 'DIR-12',
    explains: 'A change to the board: a new director was appointed.',
  },
  other: {
    name: 'Other filing',
    mcaForm: null,
    explains: 'A filing type this page does not recognise. It is shown as recorded.',
  },
}
