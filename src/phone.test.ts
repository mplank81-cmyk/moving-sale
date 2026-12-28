import { expect, test } from 'vitest'
import { parsePhone, showPhone } from './phone'

const full = (s: string) => { const p = parsePhone(s); return p.ok ? p.full : p.error }
test('US-Nummern in allen üblichen Schreibweisen', () => { for (const s of ['4085550123', '(408) 555-0123', '1 408 555 0123', '1-408-555-0123', '+1 408.555.0123', '+1 (408) 555-0123', '0014085550123']) expect(full(s), s).toBe('+14085550123') })
test('Ungültiges wird abgelehnt', () => {
  for (const s of ['408555012', '1085550123', '4081550123', '40855501234', '0171 1234567', '171 1234567', '49 171 1234567', '52 55 1234 5678', '+1 555 0123']) expect(full(s), s).toContain('10 digits')
  for (const s of ['+49 171 1234567', '0049 171 1234567', '011 49 171 1234567', '+52 55 1234 5678', '+44 20 7946 0000', '+4085550123']) expect(full(s), s).toContain('only text US phone numbers')
  expect(full(' ')).toContain('enter your phone number')
})
test('Anzeige', () => { expect(showPhone('+14085550123')).toBe('(408) 555-0123'); expect(showPhone('408 555 0123')).toBe('(408) 555-0123'); expect(showPhone('+491711234567')).toBe('+491711234567') })
