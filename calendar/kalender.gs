/**
 * Überträgt Abholtermine der Verkaufsseite in einen eigenen Google-Kalender
 * und schickt bei jeder neuen Reservierung und jedem abgeschickten Angebot eine E-Mail an dieses Google-Konto.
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
const TAGE = 90; // so weit voraus wird eingetragen
const AUCH_AN = ''; // Wer möchte: zweite E-Mail-Adresse zwischen die Striche schreiben

let PAKETE = []; // Pakete der Verkaufsseite, um Preise zu prüfen

function einrichten() {
  beenden();
  kalender_();
  ScriptApp.newTrigger('abgleichen').timeBased().everyMinutes(5).create();
  abgleichen();
  Logger.log('Fertig. Der Kalender "' + NAME + '" ist angelegt und wird alle 5 Minuten aktualisiert. Neue Reservierungen und Angebote kommen auch per E-Mail.');
}

function beenden() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'abgleichen') ScriptApp.deleteTrigger(t); });
}

function abgleichen() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return;
  try {
    const artikel = {};
    try { holen_(SEITE + 'data/items.json').forEach(function (i) { artikel[i.id] = i; }); } catch (e) { /* dann nur Nummern */ }
    try { PAKETE = holen_(SEITE + 'data/sale.json').deals || []; } catch (e) { PAKETE = []; }
    // Kalender und E-Mails hängen nicht voneinander ab: Ein Fehler beim einen hält das andere nicht auf.
    let fehler = null;
    try { mails_(artikel); } catch (e) { fehler = e; }
    termine_(artikel);
    if (fehler) throw fehler;
  } finally { lock.releaseLock(); }
}

/** Jede Reservierung bekommt genau eine E-Mail. Der Merker wird vor dem Senden gesetzt, damit nie etwas doppelt kommt. */
function mails_(artikel) {
  const p = PropertiesService.getScriptProperties(), alt = p.getProperties(), jetzt = String(Date.now());
  const orders = holen_(URL_DB + '/rest/v1/rpc/order_feed', { p_key: KEY_KALENDER });
  const an = [Session.getEffectiveUser().getEmail(), AUCH_AN].filter(String).join(',');
  if (!alt.mail_ab) {
    // Erster Lauf: Alles Bisherige gilt als bekannt, es kommt nur eine Testmail.
    const neu = { mail_ab: jetzt }; orders.forEach(function (o) { neu['mail:' + o.id] = jetzt; if (o.state === 'cancelled') neu['weg:' + o.id] = jetzt; });
    p.setProperties(neu, false);
    MailApp.sendEmail(an, 'Moving Sale: E-Mails sind eingerichtet', 'Ab jetzt bekommt ihr bei jeder neuen Reservierung und jedem abgeschickten Angebot eine E-Mail, spätestens nach etwa 5 Minuten.\n\n' + SEITE + '#seller');
    return;
  }
  orders.forEach(function (o) {
    const weg = o.state === 'cancelled', k = (weg ? 'weg:' : 'mail:') + o.id; if (alt[k]) return;
    if (weg && !alt['mail:' + o.id]) { p.setProperty('mail:' + o.id, jetzt); p.setProperty(k, jetzt); return; } // storniert, bevor wir sie gemeldet haben
    if (MailApp.getRemainingDailyQuota() < an.split(',').length) return; // Tagesgrenze von Google, morgen weiter
    const m = weg ? wegmail_(o, artikel) : mail_(o, artikel);
    p.setProperty(k, jetzt);
    try { MailApp.sendEmail(an, m.betreff, m.text); } catch (e) { p.deleteProperty(k); throw e; }
  });
  // Die Datenbank meldet nur 30 Tage. Ältere Merker werden nicht mehr gebraucht.
  Object.keys(alt).forEach(function (k) { if ((k.indexOf('mail:') === 0 || k.indexOf('weg:') === 0) && Number(alt[k]) < Date.now() - 60 * 864e5) p.deleteProperty(k); });
}

function wegmail_(o, artikel) {
  const name = sauber_(o.name), start = zeit_(o.slot);
  return { betreff: 'Storniert: ' + name + ' (' + o.code + ')', text: ['Diese Reservierung gilt nicht mehr. Die Person hat sie storniert, oder ihr habt sie selbst freigegeben. Die Artikel sind wieder frei:\n' + o.lines.map(function (l) { return '• ' + (artikel[l.id] ? artikel[l.id].title : 'Artikel') + ' (#' + l.id + ')'; }).join('\n'),
    start ? 'Der Termin war am ' + Utilities.formatDate(start, ZONE, 'dd.MM.yyyy, HH:mm') + ' Uhr und ist wieder frei.' : '', 'Name: ' + name + '\nTelefon: +' + o.phone, SEITE + '#seller'].filter(String).join('\n\n') };
}

function mail_(o, artikel) {
  const fest = o.lines.filter(function (l) { return l.offer === null; }), angebot = o.lines.filter(function (l) { return l.offer !== null; });
  const name = sauber_(o.name), seite = seitenpreise_(o, artikel), start = zeit_(o.slot), art = !fest.length ? 'Neues Angebot' : angebot.length ? 'Neue Reservierung mit Angebot' : 'Neue Reservierung';
  const text = [
    fest.length ? 'Reserviert:\n' + fest.map(function (l) { return zeile_(l, artikel, seite); }).join('\n') + '\nSumme: $' + summe_(fest) : '',
    angebot.length ? 'Angebote, noch nicht vergeben:\n' + angebot.map(function (l) { return zeile_(l, artikel, seite) + ' statt $' + (artikel[l.id] ? artikel[l.id].price : l.price); }).join('\n') : '',
    'Abholung: ' + (start ? Utilities.formatDate(start, ZONE, 'dd.MM.yyyy, HH:mm') + ' Uhr' : 'noch offen, bitte Termin per SMS vereinbaren'),
    'Name: ' + name + '\nTelefon: +' + o.phone,
    notiz_(o.note),
    'Code ' + o.code + '\nBestätigen oder antworten: ' + SEITE + '#seller',
  ].filter(String).join('\n\n');
  return { betreff: (falsch_(o, seite) ? 'PREIS PRÜFEN: ' : '') + art + ': ' + name + ', $' + (fest.length ? summe_(fest) : summe_(angebot)), text: text };
}

function preis_(l) { return l.offer === null ? l.price : l.offer; }
function summe_(lines) { return lines.reduce(function (s, l) { return s + preis_(l); }, 0); }
/** Name und Nachricht schreibt die Person selbst. Nichts davon darf wie ein Teil dieser Nachricht aussehen. */
function sauber_(s) { return String(s).replace(/[\s\u0000-\u001f\u007f-\u009f\u2028-\u202e\u2066-\u2069]+/g, ' ').replace(/[<>]/g, '').trim(); }
function notiz_(s) { return s ? 'Text der Person, ungeprüft:\n' + String(s).split('\n').map(function (z) { return '    | ' + sauber_(z); }).join('\n') : ''; }
/** null, wenn es die Uhrzeit nicht gibt. */
function zeit_(slot) {
  if (!slot) return null;
  try { const d = Utilities.parseDate(slot, ZONE, 'yyyy-MM-dd HH:mm'); return d && !isNaN(d.getTime()) && Utilities.formatDate(d, ZONE, 'yyyy-MM-dd HH:mm') === slot ? d : null; } catch (e) { return null; }
}
/** Was die Seite für diese Reservierung verlangt, Pakete eingerechnet. Gleiche Rechnung wie src/deals.ts. */
function seitenpreise_(o, artikel) {
  const aus = {}, summe = function (a) { return a.reduce(function (s, x) { return s + x.price; }, 0); };
  let rest = o.lines.filter(function (l) { return l.offer === null && artikel[l.id]; }).map(function (l) { const a = artikel[l.id]; aus[l.id] = a.price; return { id: l.id, price: a.price, kind: a.kind }; });
  const paket = function (d, teile) {
    const alles = summe(teile), x = teile.map(function (p) { return { id: p.id, n: Math.floor(d.price * p.price / alles), rest: (d.price * p.price) % alles }; });
    let uebrig = d.price - x.reduce(function (s, y) { return s + y.n; }, 0);
    x.slice().sort(function (a, b) { return b.rest - a.rest || (a.id < b.id ? -1 : 1); }).forEach(function (y) { if (uebrig > 0) { y.n++; uebrig--; } });
    x.forEach(function (y) { aus[y.id] = y.n; }); rest = rest.filter(function (r) { return teile.indexOf(r) < 0; });
  };
  PAKETE.forEach(function (d) { if (d.count || !d.items) return; const t = rest.filter(function (r) { return d.items.indexOf(r.id) >= 0; }); if (t.length === d.items.length && summe(t) > d.price) paket(d, t); });
  PAKETE.forEach(function (d) {
    if (!d.count) return;
    for (;;) {
      const t = rest.filter(function (r) { return d.items ? d.items.indexOf(r.id) >= 0 : r.price > 0 && (!d.kind || r.kind === d.kind) && (d.upTo === undefined || r.price <= d.upTo); }).sort(function (a, b) { return b.price - a.price || (a.id < b.id ? -1 : 1); }).slice(0, d.count);
      if (t.length < d.count || summe(t) <= d.price) break;
      paket(d, t);
    }
  });
  return aus;
}
function falsch_(o, seite) { return o.lines.some(function (l) { return l.offer === null && l.state !== 'released' && seite[l.id] !== undefined && seite[l.id] !== l.price; }); }
function zeile_(l, artikel, seite) {
  const a = artikel[l.id], soll = seite[l.id];
  const mehr = l.offer !== null || !a ? '' : soll !== l.price ? ' ACHTUNG: auf der Seite $' + soll : soll < a.price ? ' (Paketpreis, einzeln $' + a.price + ')' : '';
  return '• ' + (a ? a.title : 'Artikel') + ' (#' + l.id + '): $' + preis_(l) + mehr;
}

function termine_(artikel) {
  // Schlägt das Abrufen fehl, bricht holen_ ab. Dann bleibt der Kalender, wie er ist.
  const orders = holen_(URL_DB + '/rest/v1/rpc/calendar_feed', { p_key: KEY_KALENDER });
  const cal = kalender_(), jetzt = new Date();
  const da = {};
  const ende = new Date(jetzt.getTime() + TAGE * 864e5);
  cal.getEvents(new Date(jetzt.getTime() - 3 * 864e5), new Date(ende.getTime() + 864e5)).forEach(function (e) {
    const id = e.getTag('order'); if (!id) return; // selbst eingetragene Termine bleiben unberührt
    if (da[id]) e.deleteEvent(); else da[id] = e;
  });
  orders.forEach(function (o) {
    // Unmögliches oder sehr Fernes überspringen: Sonst bräche der Abgleich ab, oder der Termin würde nie wiedergefunden und immer neu angelegt.
    const start = zeit_(o.slot); let e = da[o.id]; delete da[o.id]; if (!start || start > ende) return;
    const soll = termin_(o, artikel, start);
    if (soll.start < new Date(jetzt.getTime() - 2 * 864e5)) return; // Vergangenes nicht mehr anfassen
    if (!e) {
      e = cal.createEvent(soll.titel, soll.start, soll.ende, { description: soll.text });
      e.setTag('order', o.id); e.setTag('stand', soll.stand); e.addPopupReminder(30);
      return;
    }
    if (e.getStartTime().getTime() !== soll.start.getTime() || e.getEndTime().getTime() !== soll.ende.getTime()) e.setTime(soll.start, soll.ende);
    if (e.getTitle() !== soll.titel) e.setTitle(soll.titel);
    if (e.getTag('stand') !== soll.stand) { e.setDescription(soll.text); e.setTag('stand', soll.stand); }
  });
  // Übrig ist, was storniert, freigegeben oder ohne Termin ist. Vergangenes bleibt als Erinnerung stehen.
  Object.keys(da).forEach(function (id) { if (da[id].getStartTime() > jetzt) da[id].deleteEvent(); });
}

function termin_(o, artikel, start) {
  const seite = seitenpreise_(o, artikel);
  const fest = o.lines.filter(function (l) { return l.state === 'held' || l.state === 'sold'; }), offen = o.lines.filter(function (l) { return l.state === 'offer'; });
  const zeile = function (l) { return zeile_(l, artikel, seite); }, summe = summe_(fest);
  const vorn = (falsch_(o, seite) && o.state !== 'done' ? 'PREIS PRÜFEN: ' : '') + (o.state === 'done' ? 'Abgeholt: ' : o.state === 'confirmed' ? 'Abholung: ' : 'Unbestätigt: ');
  const text = [
    fest.map(zeile).join('\n'),
    offen.length ? 'Angebote, noch offen:\n' + offen.map(zeile).join('\n') : '',
    'Zu bezahlen: $' + summe,
    'Telefon: +' + o.phone,
    notiz_(o.note),
    'Code ' + o.code + '\nVerwalten: ' + SEITE + '#seller',
  ].filter(String).join('\n\n');
  return { titel: vorn + sauber_(o.name) + ' ($' + summe + ')', start: start, ende: new Date(start.getTime() + MINUTEN * 6e4), text: text, stand: Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, text, Utilities.Charset.UTF_8)) };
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
