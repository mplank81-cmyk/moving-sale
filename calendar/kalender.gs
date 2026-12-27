/**
 * Überträgt Abholtermine der Verkaufsseite in einen eigenen Google-Kalender.
 * Einrichten: Funktion "einrichten" auswählen, "Ausführen" klicken, Zugriff erlauben. Danach läuft alles alle 5 Minuten von selbst.
 * Beenden: Funktion "beenden" ausführen. Der Kalender bleibt dabei erhalten.
 * Fasst nur den eigenen Kalender "Moving Sale Abholungen" an.
 */
const URL_DB = '__URL__';
const KEY_PUBLIC = '__KEY__';
const KEY_KALENDER = '__SECRET__'; // geheim, nicht weitergeben
const SEITE = '__SITE__';
const NAME = 'Moving Sale Abholungen';
const ZONE = 'America/Los_Angeles';
const MINUTEN = 15;

function einrichten() {
  beenden();
  kalender_();
  ScriptApp.newTrigger('abgleichen').timeBased().everyMinutes(5).create();
  abgleichen();
  Logger.log('Fertig. Der Kalender "' + NAME + '" ist angelegt und wird alle 5 Minuten aktualisiert.');
}

function beenden() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'abgleichen') ScriptApp.deleteTrigger(t); });
}

function abgleichen() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return;
  try {
    // Schlägt das Abrufen fehl, bricht holen_ ab. Dann bleibt der Kalender, wie er ist.
    const orders = holen_(URL_DB + '/rest/v1/rpc/calendar_feed', { p_key: KEY_KALENDER });
    const titel = {};
    try { holen_(SEITE + 'data/items.json').forEach(function (i) { titel[i.id] = i.title; }); } catch (e) { /* dann nur Nummern */ }
    const cal = kalender_(), jetzt = new Date();
    const da = {};
    cal.getEvents(new Date(jetzt.getTime() - 3 * 864e5), new Date(jetzt.getTime() + 90 * 864e5)).forEach(function (e) {
      const id = e.getTag('order'); if (!id) return; // selbst eingetragene Termine bleiben unberührt
      if (da[id]) e.deleteEvent(); else da[id] = e;
    });
    orders.forEach(function (o) {
      const soll = termin_(o, titel); let e = da[o.id]; delete da[o.id];
      if (soll.start < new Date(jetzt.getTime() - 2 * 864e5)) return; // Vergangenes nicht mehr anfassen
      if (!e) {
        e = cal.createEvent(soll.titel, soll.start, soll.ende, { description: soll.text });
        e.setTag('order', o.id); e.addPopupReminder(30);
        return;
      }
      if (e.getStartTime().getTime() !== soll.start.getTime() || e.getEndTime().getTime() !== soll.ende.getTime()) e.setTime(soll.start, soll.ende);
      if (e.getTitle() !== soll.titel) e.setTitle(soll.titel);
      if (e.getTag('stand') !== soll.stand) { e.setDescription(soll.text); }
      e.setTag('stand', soll.stand);
    });
    // Übrig ist, was storniert, freigegeben oder ohne Termin ist. Vergangenes bleibt als Erinnerung stehen.
    Object.keys(da).forEach(function (id) { if (da[id].getStartTime() > jetzt) da[id].deleteEvent(); });
  } finally { lock.releaseLock(); }
}

function termin_(o, titel) {
  const start = Utilities.parseDate(o.slot, ZONE, 'yyyy-MM-dd HH:mm');
  const fest = o.lines.filter(function (l) { return l.state === 'held' || l.state === 'sold'; }), offen = o.lines.filter(function (l) { return l.state === 'offer'; });
  const preis = function (l) { return l.offer === null ? l.price : l.offer; }, zeile = function (l) { return '• ' + (titel[l.id] || 'Artikel') + ' (#' + l.id + '): $' + preis(l); };
  const summe = fest.reduce(function (s, l) { return s + preis(l); }, 0);
  const vorn = o.state === 'done' ? 'Abgeholt: ' : o.state === 'confirmed' ? 'Abholung: ' : 'Unbestätigt: ';
  const text = [
    fest.map(zeile).join('\n'),
    offen.length ? 'Angebote, noch offen:\n' + offen.map(zeile).join('\n') : '',
    'Zu bezahlen: $' + summe,
    'Telefon: +' + o.phone,
    o.note ? 'Nachricht: ' + o.note : '',
    'Code ' + o.code + '\nVerwalten: ' + SEITE + '#seller',
  ].filter(String).join('\n\n');
  return { titel: vorn + o.name + ' ($' + summe + ')', start: start, ende: new Date(start.getTime() + MINUTEN * 6e4), text: text, stand: Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, text, Utilities.Charset.UTF_8)) };
}

function kalender_() {
  const p = PropertiesService.getScriptProperties(), id = p.getProperty('kalender');
  const alt = id && CalendarApp.getCalendarById(id); if (alt) return alt;
  const c = CalendarApp.getOwnedCalendarsByName(NAME)[0] || CalendarApp.createCalendar(NAME, { timeZone: ZONE, color: CalendarApp.Color.ORANGE });
  p.setProperty('kalender', c.getId()); return c;
}

function holen_(url, body) {
  const o = { muteHttpExceptions: true, headers: body ? { apikey: KEY_PUBLIC } : {} };
  if (body) { o.method = 'post'; o.contentType = 'application/json'; o.payload = JSON.stringify(body); }
  const r = UrlFetchApp.fetch(url, o), code = r.getResponseCode();
  if (code !== 200) throw new Error('Abruf fehlgeschlagen (' + code + '). ' + (body ? 'Wurde das neue SQL-Skript in Supabase ausgeführt?' : ''));
  return JSON.parse(r.getContentText());
}
