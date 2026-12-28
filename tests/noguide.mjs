/** Schaltet die Führung aus, damit andere Prüfungen die Seite ohne Auswahlfenster sehen. Die Führung selbst prüft guide.mjs. */
export function noGuide(browser) {
  const make = browser.newContext.bind(browser)
  browser.newContext = async o => { const c = await make(o); await c.addInitScript(() => { try { localStorage.getItem('moving-sale-guide-v1') ?? localStorage.setItem('moving-sale-guide-v1', '{"id":null,"stars":[]}') } catch { /* gesperrt */ } }); return c }
  return browser
}
