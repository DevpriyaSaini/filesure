import type { Unit } from './types'

export const UNIT_MULTIPLIER: Record<Unit, number> = {
  rupees: 1,
  lakhs: 100_000,
  crores: 10_000_000,
}

export const UNIT_LABEL: Record<Unit, string> = {
  rupees: 'rupees',
  lakhs: 'lakhs',
  crores: 'crores',
}

/** Reads a unit name, tolerating common spellings ("lakh", "lacs", "Cr", "INR"). */
export function parseUnit(input: unknown): Unit | null {
  if (typeof input !== 'string') return null
  const s = input.trim().toLowerCase().replace(/\.$/, '')
  if (['rupee', 'rupees', 'rs', 'inr', '₹'].includes(s)) return 'rupees'
  if (['lakh', 'lakhs', 'lac', 'lacs', 'l'].includes(s)) return 'lakhs'
  if (['crore', 'crores', 'cr', 'crs'].includes(s)) return 'crores'
  return null
}

/** Converts a value in the given unit to whole rupees. */
export function toRupees(value: number, unit: Unit): number {
  return Math.round(value * UNIT_MULTIPLIER[unit])
}

export interface ParsedAmount {
  value: number
  /** True when the value had to be read from text such as "18,40,000". */
  fromText: boolean
}

/** Reads a number, or numeric text with commas, spaces or a rupee sign. */
export function parseAmount(input: unknown): ParsedAmount | null {
  if (typeof input === 'number') return Number.isFinite(input) ? { value: input, fromText: false } : null
  if (typeof input !== 'string') return null
  const cleaned = input.replace(/[₹,\s]/g, '').replace(/^rs\.?/i, '')
  if (!/^-?\d+(\.\d+)?$/.test(cleaned)) return null
  return { value: Number(cleaned), fromText: true }
}
