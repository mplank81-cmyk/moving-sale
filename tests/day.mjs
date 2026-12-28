// Ein Abholtag in drei Tagen, Ortszeit Kalifornien. Die Datenbank nimmt nur Termine in den nächsten 45 Tagen an.
const at = new Date(Date.now() + 3 * 864e5), zone = { timeZone: 'America/Los_Angeles' }
export const DAY = at.toLocaleDateString('sv', zone), LABEL = at.toLocaleDateString('en-US', { ...zone, month: 'short', day: 'numeric' })
