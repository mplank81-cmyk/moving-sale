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
const AUCH_AN = ''; // Wer möchte: zweite E-Mail-Adresse zwischen die Striche schreiben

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
    const neu = { mail_ab: jetzt }; orders.forEach(function (o) { neu['mail:' + o.id] = jetzt; });
    p.setProperties(neu, false);
    MailApp.sendEmail(an, 'Moving Sale: E-Mails sind eingerichtet', 'Ab jetzt bekommt ihr bei jeder neuen Reservierung und jedem abgeschickten Angebot eine E-Mail, spätestens nach etwa 5 Minuten.\n\n' + SEITE + '#seller');
    return;
  }
  orders.forEach(function (o) {
    const k = 'mail:' + o.id; if (alt[k]) return;
    if (o.state === 'cancelled') { p.setProperty(k, jetzt); return; } // schon wieder storniert
    if (MailApp.getRemainingDailyQuota() < an.split(',').length) return; // Tagesgrenze von Google, morgen weiter
    const m = mail_(o, artikel);
    p.setProperty(k, jetzt);
    try { MailApp.sendEmail(an, m.betreff, m.text); } catch (e) { p.deleteProperty(k); throw e; }
  });
  // Die Datenbank meldet nur 30 Tage. Ältere Merker werden nicht mehr gebraucht.
  Object.keys(alt).forEach(function (k) { if (k.indexOf('mail:') === 0 && Number(alt[k]) < Date.now() - 60 * 864e5) p.deleteProperty(k); });
}

function mail_(o, artikel) {
  const fest = o.lines.filter(function (l) { return l.offer === null; }), angebot = o.lines.filter(function (l) { return l.offer !== null; });
  const name = o.name.replace(/\s+/g, ' '), art = !fest.length ? 'Neues Angebot' : angebot.length ? 'Neue Reservierung mit Angebot' : 'Neue Reservierung';
  const text = [
    fest.length ? 'Reserviert:\n' + fest.map(function (l) { return zeile_(l, artikel); }).join('\n') + '\nSumme: $' + summe_(fest) : '',
    angebot.length ? 'Angebote, noch nicht vergeben:\n' + angebot.map(function (l) { return zeile_(l, artikel) + ' statt $' + l.price; }).join('\n') : '',
    'Abholung: ' + (o.slot ? Utilities.formatDate(Utilities.parseDate(o.slot, ZONE, 'yyyy-MM-dd HH:mm'), ZONE, 'dd.MM.yyyy, HH:mm') + ' Uhr' : 'noch offen, bitte Termin per SMS vereinbaren'),
    'Name: ' + name + '\nTelefon: +' + o.phone,
    o.note ? 'Nachricht: ' + o.note : '',
    'Code ' + o.code + '\nBestätigen oder antworten: ' + SEITE + '#seller',
  ].filter(String).join('\n\n');
  return { betreff: art + ': ' + name + ', $' + (fest.length ? summe_(fest) : summe_(angebot)), text: text };
}

function preis_(l) { return l.offer === null ? l.price : l.offer; }
function summe_(lines) { return lines.reduce(function (s, l) { return s + preis_(l); }, 0); }
function zeile_(l, artikel) {
  const a = artikel[l.id] || {}, paket = l.offer === null && l.price < a.price ? ' (Paketpreis, einzeln $' + a.price + ')' : '';
  return '• ' + (a.title || 'Artikel') + ' (#' + l.id + '): $' + preis_(l) + paket;
}

function termine_(artikel) {
  // Schlägt das Abrufen fehl, bricht holen_ ab. Dann bleibt der Kalender, wie er ist.
  const orders = holen_(URL_DB + '/rest/v1/rpc/calendar_feed', { p_key: KEY_KALENDER });
  const cal = kalender_(), jetzt = new Date();
  const da = {};
  cal.getEvents(new Date(jetzt.getTime() - 3 * 864e5), new Date(jetzt.getTime() + 90 * 864e5)).forEach(function (e) {
    const id = e.getTag('order'); if (!id) return; // selbst eingetragene Termine bleiben unberührt
    if (da[id]) e.deleteEvent(); else da[id] = e;
  });
  orders.forEach(function (o) {
    const soll = termin_(o, artikel); let e = da[o.id]; delete da[o.id];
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
}

function termin_(o, artikel) {
  const start = Utilities.parseDate(o.slot, ZONE, 'yyyy-MM-dd HH:mm');
  const fest = o.lines.filter(function (l) { return l.state === 'held' || l.state === 'sold'; }), offen = o.lines.filter(function (l) { return l.state === 'offer'; });
  const zeile = function (l) { return zeile_(l, artikel); }, summe = summe_(fest);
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
