import { z } from 'zod'

const money = (label: string) =>
  z
    .string()
    .trim()
    .min(1, `${label} is required`)
    .transform((s) => Number(s.replace(/[$,]/g, '')))
    .refine((n) => Number.isFinite(n), `${label} must be a number`)

export const addHoldingSchema = z.object({
  symbol: z.string().trim().min(1, 'Pick a ticker from the list'),
  avgPrice: money('Average price').refine((n) => n > 0, 'Average price must be more than 0'),
  shares: money('Shares').refine((n) => n > 0, 'Shares must be more than 0'),
  date: z.string().min(1, 'Date is required'),
})

export const tradeSchema = z.object({
  tradeDate: z.string().min(1, 'Date is required'),
  price: money('Price').refine((n) => n >= 0, 'Price cannot be negative'),
  shares: money('Shares').refine((n) => n > 0, 'Shares must be more than 0'),
  fees: z
    .string()
    .trim()
    .transform((s) => (s === '' ? 0 : Number(s.replace(/[$,]/g, ''))))
    .refine((n) => Number.isFinite(n) && n >= 0, 'Fees must be 0 or more'),
})

export const loginSchema = z.object({
  email: z.email('Enter a valid email'),
  password: z.string().min(1, 'Enter your password'),
})

export const signupSchema = z
  .object({
    email: z.email('Enter a valid email'),
    password: z.string().min(10, 'Use at least 10 characters'),
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, { path: ['confirm'], message: 'Passwords do not match' })

/** zod issues → { field: message } (first message per field). */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {}
  for (const i of error.issues) {
    const k = String(i.path[0] ?? '_')
    out[k] ??= i.message
  }
  return out
}
