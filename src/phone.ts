/** Nur US-Nummern (+1). Die Datenbank prüft dieselbe Regel noch einmal (sale_phone in supabase/setup.sql). */
const RULE = /^[2-9]\d{2}[2-9]\d{6}$/
export type Phone = { ok: true; national: string; /** +14085550123 */ full: string } | { ok: false; error: string }
/** Versteht Klammern, Striche und ein mitkopiertes +1 oder 1. Andere Länder werden abgelehnt, nie gekürzt. */
export function parsePhone(raw: string): Phone {
  const s = raw.replace(/[^\d+]/g, ''), abroad = /^(\+|00|011)/.exec(s), d = (abroad ? s.slice(abroad[0].length) : s).replace(/\D/g, '')
  if (!d) return { ok: false, error: 'Please enter your phone number.' }
  if (abroad && !d.startsWith('1')) return { ok: false, error: 'We can only text US phone numbers (+1).' }
  const national = abroad || (d.length === 11 && d.startsWith('1')) ? d.slice(1) : d
  return RULE.test(national) ? { ok: true, national, full: `+1${national}` } : { ok: false, error: 'Please enter a US phone number with area code, 10 digits, for example 408 555 0123.' }
}
export function showPhone(raw: string): string { const p = parsePhone(raw); return p.ok ? `(${p.national.slice(0, 3)}) ${p.national.slice(3, 6)}-${p.national.slice(6)}` : raw }
