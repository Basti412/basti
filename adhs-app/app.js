/* Kopf sortiert. Dein ADHS-Lotse – App-Logik (ohne Abhängigkeiten, Daten nur lokal im Browser) */
'use strict';
(function () {
  const STORE_KEY = 'adhs-diagnosemappe-v1';
  const FRAMED = (function () { try { return window.self !== window.top; } catch (e) { return true; } })();
  const $ = (s, r = document) => r.querySelector(s);
  const dec = (x) => Number(x).toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const esc = (v) => String(v == null ? '' : v).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const MOD = Object.fromEntries(MODULES.map((m) => [m.id, m]));
  /* Leitlinien-Fassung: 'gueltig' (S3-Leitlinie in Kraft) oder 'entwurf2026' (Konsultationsfassung 22.05.2026).
     Elemente mit `only` erscheinen nur in der passenden Fassung; Antworten bleiben beim Umschalten erhalten. */
  const LL = () => (state.ui.leitlinie === 'entwurf2026' ? 'entwurf2026' : 'gueltig');
  const isDraft = () => LL() === 'entwurf2026';
  const onlyOk = (x) => !x.only || x.only === LL();
  const mods = () => MODULES.filter(onlyOk);
  const LL_NAME = { gueltig: 'Gültige S3-Leitlinie', entwurf2026: 'Leitlinien-Entwurf 2026' };

  /* ---------- Zustand ---------- */
  const UI_DEFAULT = { mode: 'fokus', text: 'normal', autoNext: true, calm: false, pause: true, speak: true, leitlinie: 'gueltig' };
  let state = blank();
  function blank(keepUi) { return { v: 1, answers: {}, ablauf: {}, praxen: [], updated: null, pos: {}, last: null, ui: Object.assign({}, UI_DEFAULT, keepUi || {}) }; }
  function load() {
    try {
      const raw = localStorage.getItem(STORE_KEY);
      if (raw) {
        const o = JSON.parse(raw);
        // Früher ladbare Beispieldaten nicht als eigene Angaben weiterführen
        if (o.demo) { state = blank(o.ui); localStorage.setItem(STORE_KEY, JSON.stringify(state)); return; }
        state = Object.assign(blank(o.ui), o, { ui: Object.assign({}, UI_DEFAULT, o.ui || {}) });
      }
    } catch (e) { /* Speicher nicht verfügbar */ }
  }
  let saveTimer = null; let storageOk = true;
  function save() {
    state.updated = new Date().toISOString();
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); storageOk = true; } catch (e) { storageOk = false; }
      showSaveStatus();
    }, 250);
  }
  function showSaveStatus() {
    const el = $('#save-status'); const btn = $('.set-btn');
    if (btn) btn.classList.toggle('warn', !storageOk);
    if (!el) return;
    if (!storageOk) { el.className = 'save-status bad'; el.textContent = 'Speichern ist in diesem Browser gerade nicht möglich (z. B. privates Fenster oder gesperrter Speicher). Bitte leg jetzt eine Sicherung an.'; return; }
    if (!state.updated) { el.className = 'save-status'; el.textContent = 'Noch keine Angaben gespeichert.'; return; }
    const d = new Date(state.updated); const today = new Date().toDateString() === d.toDateString();
    el.className = 'save-status ok';
    el.textContent = `Zuletzt lokal gespeichert: ${today ? 'heute' : d.toLocaleDateString('de-DE')}, ${d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })} Uhr`;
  }
  const A = (mid) => (state.answers[mid] = state.answers[mid] || {});
  const val = (mid, key) => (state.answers[mid] || {})[key];
  const filled = (v) => Array.isArray(v) ? v.length > 0 : v !== undefined && v !== null && String(v).trim() !== '';

  /* ---------- Item-Listen je Modul ---------- */
  function itemsOf(m) {
    if (m.type === 'scale') return m.items;
    if (m.type === 'dsm' || m.type === 'fremd') return DSM_ITEMS;
    return [];
  }
  const FREMD_FIELDS = [
    { id: 'rater', label: 'Wer füllt diesen Bogen aus? (Vorname oder Rolle)', type: 'text', req: true },
    { id: 'relation', label: 'Beziehung zur beurteilten Person', type: 'select', req: true, options: ['Mutter', 'Vater', 'Geschwister', 'Partner/in', 'Freund/in', 'Andere Verwandte', 'Sonstige'] },
    { id: 'kennt', label: 'Wie gut kennst du die Person im beurteilten Zeitraum?', type: 'select', req: true, options: ['Sehr gut', 'Gut', 'Mittel', 'Eher wenig'] }
  ];
  function fieldsOf(m) {
    if (m.type === 'form') return m.sections.flatMap((s) => s.fields).filter(onlyOk);
    if (m.type === 'dsm') return m.extra || [];
    if (m.type === 'fremd') return FREMD_FIELDS;
    return [];
  }

  function progress(m) {
    let total = 0, done = 0;
    if (m.type === 'checklist') {
      m.groups.forEach((g) => g.items.filter(onlyOk).forEach((it) => { total++; const s = val(m.id, it.id); if (s && s !== 'offen') done++; }));
      return { total, done };
    }
    itemsOf(m).forEach((it) => { total++; if (filled(val(m.id, it.id))) done++; });
    fieldsOf(m).forEach((f) => { if (!f.req) return; total++; if (filled(val(m.id, f.id))) done++; });
    return { total, done };
  }
  const complete = (m) => { const p = progress(m); return p.total > 0 && p.done === p.total; };
  const requiredMods = () => mods().filter((m) => m.required);
  const allRequiredDone = () => requiredMods().every(complete);

  /* ---------- Auswertung ---------- */
  function countDsm(mid) {
    let ia = 0, hi = 0, sIa = 0, sHi = 0;
    DSM_ITEMS.forEach((it) => {
      const v = Number(val(mid, it.id)); if (isNaN(v)) return;
      if (it.dom === 'IA') { sIa += v; if (v >= 2) ia++; } else { sHi += v; if (v >= 2) hi++; }
    });
    return { ia, hi, sIa, sHi, done: complete(MOD[mid]) };
  }
  const sumOf = (mid, items) => items.reduce((s, it) => s + (Number(val(mid, it.id)) || 0), 0);
  const yes = (k) => val('differenzial', k) === 'ja';
  const optIndex = (mid, fid) => { const f = fieldsOf(MOD[mid]).find((x) => x.id === fid); return f ? f.options.indexOf(val(mid, fid)) : -1; };

  function compute() {
    const r = {};
    // ASRS-Typ
    const asA = ASRS_ITEMS.filter((i) => i.part === 'A' && Number(val('asrs', i.id)) >= i.thr).length;
    const asAll = ASRS_ITEMS.filter((i) => Number(val('asrs', i.id)) >= i.thr).length;
    r.asrs = { partA: asA, shaded: asAll, sum: sumOf('asrs', ASRS_ITEMS), pos: asA >= 4, done: complete(MOD.asrs) };
    r.adult = countDsm('dsm-aktuell');
    r.child = countDsm('dsm-kindheit');
    r.fremdA = countDsm('fremd-aktuell');
    r.fremdK = countDsm('fremd-kindheit');
    r.wurs = { sum: sumOf('kindheit-skala', WURS_ITEMS), max: 100, cut: 36, done: complete(MOD['kindheit-skala']) };
    r.wurs.pos = r.wurs.sum >= r.wurs.cut;
    // Emotion
    const groups = {};
    EMO_ITEMS.forEach((it) => { const v = Number(val('emotion', it.id)); (groups[it.grp] = groups[it.grp] || []).push(isNaN(v) ? 0 : v); });
    r.emo = { sum: sumOf('emotion', EMO_ITEMS), mean: sumOf('emotion', EMO_ITEMS) / EMO_ITEMS.length, groups: Object.fromEntries(Object.entries(groups).map(([g, a]) => [g, a.reduce((x, y) => x + y, 0) / a.length])), done: complete(MOD.emotion) };
    // Funktion
    const doms = {};
    FUNC_ITEMS.forEach((it) => { const v = Number(val('alltag', it.id)); if (!doms[it.dom]) doms[it.dom] = -1; if (!isNaN(v)) doms[it.dom] = Math.max(doms[it.dom], v); });
    r.func = { doms, impaired: Object.values(doms).filter((v) => v >= 2).length, done: complete(MOD.alltag) };
    // PHQ / GAD
    const phq = sumOf('phq9', PHQ9_ITEMS), gad = sumOf('gad7', GAD7_ITEMS);
    r.phq = { sum: phq, item9: Number(val('phq9', 'p9')) || 0, label: phq >= 20 ? 'schwer' : phq >= 15 ? 'mittelschwer' : phq >= 10 ? 'mittelgradig' : phq >= 5 ? 'leicht' : 'minimal', done: complete(MOD.phq9) };
    r.gad = { sum: gad, label: gad >= 15 ? 'schwer' : gad >= 10 ? 'mittelgradig' : gad >= 5 ? 'leicht' : 'minimal', done: complete(MOD.gad7) };
    // AUDIT-C
    const audit = ['au1', 'au2', 'au3'].reduce((s, k) => s + Math.max(0, optIndex('differenzial', k)), 0);
    const female = val('person', 'geschlecht') === 'weiblich';
    r.audit = { sum: audit, cut: female ? 4 : 5, pos: audit >= (female ? 4 : 5) };
    // Kriterien B–E
    const bereiche = (val('dsm-aktuell', 'bereiche') || []).filter((b) => b !== 'Keinem Bereich');
    r.crit = {
      beginn: val('dsm-aktuell', 'beginn') || '–',
      dauer: val('dsm-aktuell', 'dauer') || '–',
      bereiche, C: bereiche.length >= 2,
      beeintr: val('dsm-aktuell', 'beeintr') || '–',
      D: r.func.impaired >= 2 || ['Deutlich', 'Schwer'].includes(val('dsm-aktuell', 'beeintr')),
      phasen: val('dsm-aktuell', 'phasen') || '–'
    };
    // Differenzialdiagnostische Hinweise
    const f = [];
    if (r.phq.done && r.phq.sum >= 10) f.push({ lvl: 'warn', t: `Depressive Symptome (PHQ-9: ${r.phq.sum} Punkte, ${r.phq.label})`, d: 'Kann Konzentrations- und Antriebsprobleme erklären oder zusätzlich zu ADHS bestehen. Die Abgrenzung ist ärztliche Aufgabe.' });
    if (r.phq.item9 > 0) f.push({ lvl: 'crit', t: 'Gedanken an Tod oder Selbstverletzung angegeben (PHQ-9, Frage 9)', d: 'Bitte unbedingt im Termin ansprechen. Bei akuter Gefahr: Notruf 112 oder TelefonSeelsorge 0800 111 0 111.' });
    if (r.gad.done && r.gad.sum >= 10) f.push({ lvl: 'warn', t: `Angstsymptome (GAD-7: ${r.gad.sum} Punkte, ${r.gad.label})`, d: 'Angst kann Unruhe und Konzentrationsprobleme verursachen oder zusätzlich bestehen.' });
    const bp = ['bp1', 'bp2', 'bp3'].filter(yes).length;
    if (bp >= 2) f.push({ lvl: 'warn', t: 'Hinweise auf abgegrenzte Phasen gehobener Stimmung', d: 'Abklärung einer bipolaren Störung ist wichtig, auch für die Wahl einer Medikation.' + (yes('bp4') ? ' Die Phasen wurden als klar abgegrenzt beschrieben.' : '') });
    const as = ['as1', 'as2', 'as3', 'as4', 'as5'].filter(yes).length;
    if (as >= 3) f.push({ lvl: 'info', t: `Merkmale aus dem Autismus-Spektrum (${as} von 5)`, d: 'ADHS und Autismus treten häufig gemeinsam auf. Eine gezielte Autismus-Diagnostik kann sinnvoll sein.' + (yes('as6') ? ' Laut Angabe bereits seit der Kindheit.' : '') });
    const bl = ['bl1', 'bl2', 'bl3', 'bl4', 'bl5'].filter(yes).length;
    if (bl >= 3) f.push({ lvl: 'warn', t: `Merkmale emotionaler Instabilität (${bl} von 5)`, d: 'Überschneidungen mit einer Borderline-Persönlichkeitsstörung sind häufig und sollten abgegrenzt werden.' });
    const sl = ['sl1', 'sl3', 'sl4'].filter(yes);
    if (sl.length || yes('sl2')) f.push({ lvl: 'info', t: 'Schlafbezogene Beschwerden', d: (yes('sl1') ? 'Schnarchen/Atemaussetzer: Schlafapnoe ausschließen lassen. ' : '') + (yes('sl4') ? 'Unruhige Beine: Restless-Legs und Ferritin prüfen lassen. ' : '') + 'Schlafmangel allein kann ADHS-ähnliche Beschwerden verursachen.' });
    if (yes('tr1') || (yes('tr2') && yes('tr1'))) f.push({ lvl: 'warn', t: 'Belastende Erlebnisse mit anhaltenden Folgen', d: 'Traumafolgestörungen können Konzentration und Unruhe stark beeinflussen und sollten mitbetrachtet werden.' });
    if (yes('zw1')) f.push({ lvl: 'info', t: 'Zwangssymptome angegeben', d: 'Im Gespräch abklären.' });
    const ko = [['ko1', 'Schilddrüse'], ['ko2', 'Krampfanfälle/Epilepsie'], ['ko3', 'Schädel-Hirn-Trauma'], ['ko4', 'Eisen-/B12-Mangel']].filter(([k]) => yes(k)).map(([, l]) => l);
    if (ko.length) f.push({ lvl: 'info', t: 'Körperliche Faktoren: ' + ko.join(', '), d: 'Diese Befunde können Aufmerksamkeit beeinflussen und sollten vor einer Diagnose berücksichtigt werden.' });
    if (r.audit.pos) f.push({ lvl: 'warn', t: `Riskanter Alkoholkonsum möglich (AUDIT-C: ${r.audit.sum}, Grenzwert ${r.audit.cut})`, d: 'Substanzkonsum kann Symptome verursachen, verstärken oder überdecken. Viele Menschen mit ADHS nutzen Substanzen zur Selbstregulation.' });
    if (['Wöchentlich', 'Täglich oder fast täglich'].includes(val('differenzial', 'can'))) f.push({ lvl: 'warn', t: 'Regelmäßiger Cannabiskonsum', d: 'Beeinflusst Aufmerksamkeit und Antrieb. Im Termin offen ansprechen.' });
    if (['Gelegentlich', 'Regelmäßig'].includes(val('differenzial', 'drog')) || yes('stim')) f.push({ lvl: 'warn', t: 'Aktueller Konsum anderer Substanzen oder nicht verordneter Medikamente', d: 'Wichtig für Diagnostik und Behandlungssicherheit.' });
    if (yes('le1')) f.push({ lvl: 'info', t: 'Lese-Rechtschreib- oder Rechenschwäche', d: 'Häufige Begleiterscheinung; kann Schulprobleme teilweise erklären.' });
    if (yes('ti1')) f.push({ lvl: 'info', t: 'Tics', d: 'Häufige Begleiterscheinung von ADHS; relevant für die Behandlungsplanung.' });
    const herz = (val('anamnese', 'herz') || []).filter((x) => x !== 'Nichts davon');
    if (herz.length) f.push({ lvl: 'info', t: 'Herz-Kreislauf-Risiken: ' + herz.join(', '), d: 'Wichtig vor einer möglichen Stimulanzienbehandlung (kardiologische Abklärung).' });
    // Leitlinien-Entwurf 2026: Teilhabe, Wohlbefinden, Ernährung/Stoffwechsel/Lebensphase
    const tdoms = {};
    TEILHABE_ITEMS.forEach((it) => { const v = Number(val('teilhabe', it.id)); if (tdoms[it.dom] === undefined) tdoms[it.dom] = 0; if (!isNaN(v)) tdoms[it.dom] = Math.max(tdoms[it.dom], v); });
    r.teil = { doms: tdoms, impaired: Object.values(tdoms).filter((v) => v >= 2).length, done: complete(MOD.teilhabe) };
    const whoRaw = sumOf('wohlbefinden', WHO5_ITEMS);
    r.who5 = { raw: whoRaw, index: whoRaw * 4, done: complete(MOD.wohlbefinden) };
    r.dim = Math.round(((r.adult.sIa + r.adult.sHi) / 54) * 100);
    if (isDraft()) {
      const sy = (k) => val('stoffwechsel', k) === 'ja';
      const sf = (o) => f.push(Object.assign({ src: 'stoffwechsel' }, o));
      if (sy('es2') || ['Ja, aktuell', 'Vermutet, nicht abgeklärt'].includes(val('stoffwechsel', 'es5'))) sf({ lvl: 'warn', t: 'Essanfälle oder Essstörung', d: 'ADHS geht gehäuft mit Essanfällen einher. Der Leitlinien-Entwurf 2026 sieht vor, Essverhalten systematisch zu berücksichtigen.' });
      else if (sy('es1') || sy('es3') || sy('es4')) sf({ lvl: 'info', t: 'Unregelmäßiges oder impulsives Essverhalten', d: 'Im Termin ansprechen; kann Energie und Konzentration beeinflussen.' });
      const met = [['me1', 'Gewicht'], ['me2', 'Blutzucker'], ['me3', 'Blutfette']].filter(([k]) => sy(k)).map(([, l]) => l);
      if (met.length) sf({ lvl: 'info', t: 'Stoffwechsel: ' + met.join(', '), d: 'Wichtig für die Gesamteinschätzung und eine mögliche Medikation.' });
      if (sy('lp1')) sf({ lvl: 'warn', t: 'Neu aufgetretene Konzentrations- oder Gedächtnisprobleme', d: 'Beschwerden, die erst später im Leben neu auftreten, müssen auf andere Ursachen untersucht werden (z. B. Schlaf, Hormone, neurologische Erkrankungen).' });
      if (/^Ja, (deutlich|etwas) stärker/.test(val('stoffwechsel', 'lp3') || '')) sf({ lvl: 'info', t: 'Beschwerden verstärkt in den Wechseljahren', d: 'Hormonelle Einflüsse (z. B. Perimenopause) werden im Leitlinien-Entwurf 2026 ausdrücklich berücksichtigt.' });
      if (sy('an1')) sf({ lvl: 'info', t: 'Angehörige belastet', d: 'Der Leitlinien-Entwurf 2026 betont Information und Unterstützung für Angehörige.' });
      if (r.who5.done && r.who5.index <= 50) f.push({ src: 'wohlbefinden', lvl: 'warn', t: `Wohlbefinden vermindert (WHO-5: ${r.who5.index} von 100)`, d: 'Ein Wert bis 50 spricht für eine eingeschränkte Lebensqualität und sollte auch im Hinblick auf eine Depression besprochen werden.' });
    }
    r.flags = f;
    return r;
  }

  function recommend(r) {
    const maxA = Math.max(r.adult.ia, r.adult.hi);
    const A = maxA >= 5 ? 'erfüllt' : maxA === 4 ? 'grenzwertig' : 'nicht erfüllt';
    const kStrong = r.child.ia >= 6 || r.child.hi >= 6;
    const kSome = r.child.ia >= 3 || r.child.hi >= 3;
    const early = r.crit.beginn === 'Vor dem 12. Lebensjahr';
    const child = (kStrong || (kSome && r.wurs.pos)) ? 'deutlich' : (kSome || r.wurs.pos || early) ? 'teilweise' : 'kaum';
    const onlyPhases = r.crit.phasen === 'Ja, nur in bestimmten Phasen';
    const draft = isDraft();
    const D = r.crit.D || (draft && r.teil.impaired >= 2);
    const atypisch = draft && A === 'nicht erfüllt' && !r.asrs.pos && r.dim >= 40 && D && child !== 'kaum';
    const points = [];
    const add = (p, label) => points.push({ p, label });
    add(A === 'erfüllt' ? 3 : A === 'grenzwertig' ? 1.5 : 0, `Kriterium A heute (≥ 5 von 9 in einem Bereich): ${A} – Unaufmerksamkeit ${r.adult.ia}/9, Hyperaktivität/Impulsivität ${r.adult.hi}/9`);
    add(r.asrs.pos ? 1 : 0, `Screening Teil A: ${r.asrs.partA} von 6 auffällig (Schwelle 4) – ${r.asrs.pos ? 'positiv' : 'negativ'}`);
    add(child === 'deutlich' ? 2 : child === 'teilweise' ? 1 : 0, `Hinweise aus der Kindheit: ${child} – Checkliste ${r.child.ia}/9 bzw. ${r.child.hi}/9, Kindheitsskala ${r.wurs.sum}/${r.wurs.max}, Beginn: ${r.crit.beginn}`);
    add(r.crit.C ? 1 : 0, `Mehrere Lebensbereiche betroffen (Kriterium C): ${r.crit.bereiche.length}`);
    add(D ? 1 : 0, `Deutliche Beeinträchtigung (Kriterium D): ${r.func.impaired} Alltagsbereiche mit „oft“ oder häufiger${draft ? `, Teilhabe in ${r.teil.impaired} von 4 Bereichen deutlich eingeschränkt` : ''}, Selbsteinschätzung „${r.crit.beeintr}“`);
    if (draft) add(r.teil.impaired >= 2 ? 0.5 : 0, `Teilhabe eingeschränkt (Entwurf 2026): ${r.teil.impaired} von 4 Lebensbereichen deutlich`);
    if (draft) add(0, `Dimensionale Ausprägung heute (Entwurf 2026): ${r.dim} % der möglichen Symptomstärke`);
    add(r.emo.mean >= 1.5 ? 0.5 : 0, `Emotionale Dysregulation/Desorganisation: Mittelwert ${dec(r.emo.mean)} von 3`);
    if (r.fremdA.done) { const m = Math.max(r.fremdA.ia, r.fremdA.hi); add(m >= 5 ? 0.5 : m < 3 ? -0.5 : 0, `Fremdbeurteilung heute: ${r.fremdA.ia}/9 bzw. ${r.fremdA.hi}/9 – ${m >= 5 ? 'bestätigt' : m < 3 ? 'bestätigt eher nicht' : 'teilweise'}`); }
    if (r.fremdK.done) { const m = Math.max(r.fremdK.ia, r.fremdK.hi); add(m >= 6 ? 0.5 : m < 3 ? -0.5 : 0, `Fremdbeurteilung Kindheit: ${r.fremdK.ia}/9 bzw. ${r.fremdK.hi}/9 – ${m >= 6 ? 'bestätigt' : m < 3 ? 'bestätigt eher nicht' : 'teilweise'}`); }
    const score = points.reduce((s, x) => s + x.p, 0);
    const max = 8.5 + (draft ? 0.5 : 0) + (r.fremdA.done ? 0.5 : 0) + (r.fremdK.done ? 0.5 : 0);
    let level;
    if (A === 'erfüllt' && child !== 'kaum' && r.crit.C && D && !onlyPhases) level = 'hoch';
    else if (A !== 'nicht erfüllt' || r.asrs.pos || atypisch) level = 'mittel';
    else level = 'gering';
    let pres = null;
    if (r.adult.ia >= 5 && r.adult.hi >= 5) pres = 'gemischtes Erscheinungsbild (Unaufmerksamkeit und Hyperaktivität/Impulsivität)';
    else if (r.adult.ia >= 5) pres = 'vorwiegend unaufmerksames Erscheinungsbild';
    else if (r.adult.hi >= 5) pres = 'vorwiegend hyperaktiv-impulsives Erscheinungsbild';
    let icd11 = null;
    if (draft && pres) icd11 = r.adult.ia >= 5 && r.adult.hi >= 5 ? '6A05.2 (kombiniertes Erscheinungsbild)' : r.adult.ia >= 5 ? '6A05.0 (vorwiegend unaufmerksames Erscheinungsbild)' : '6A05.1 (vorwiegend hyperaktiv-impulsives Erscheinungsbild)';
    const notes = [];
    if (atypisch) notes.push('Die Zahl deutlich ausgeprägter Symptome liegt unter der Schwelle, die Beschwerden sind aber insgesamt deutlich und beeinträchtigen dich spürbar. Der Leitlinien-Entwurf 2026 empfiehlt eine Diagnostik ausdrücklich auch bei untypischem Beschwerdebild.');
    if (draft && r.who5.done && r.who5.index <= 50) notes.push(`Dein Wohlbefinden ist vermindert (WHO-5: ${r.who5.index} von 100). Das sollte im Termin besprochen werden – auch, um eine Depression abzugrenzen.`);
    if (r.crit.beginn === 'Erst im Erwachsenenalter') notes.push('Du gibst einen Beginn erst im Erwachsenenalter an. Die Diagnosekriterien verlangen mehrere Symptome vor dem 12. Lebensjahr. Häufig zeigen sich Symptome in der Kindheit nur abgeschwächt oder wurden durch Struktur ausgeglichen – das muss im Interview genau geklärt werden.');
    if (onlyPhases) notes.push('Die Merkmale treten laut deiner Angabe nur in bestimmten Phasen auf. Das spricht eher dafür, dass eine andere Ursache die Beschwerden (mit) erklärt (Kriterium E).');
    if (r.crit.dauer === 'Nein') notes.push('Die Merkmale bestehen laut Angabe nicht seit mindestens 6 Monaten durchgehend.');
    if (r.flags.some((x) => x.lvl !== 'info')) notes.push('Es gibt Hinweise auf weitere Beschwerdebilder (siehe unten). Diese können ADHS-ähnliche Symptome erzeugen oder zusätzlich bestehen und machen eine sorgfältige Abgrenzung nötig.');
    if (!r.fremdA.done || !r.fremdK.done) notes.push('Nicht alle Fremdbeurteilungen liegen vor. Deine Einschätzung wird aussagekräftiger, wenn Bezugspersonen ihre Sicht ergänzen.');
    return { A, child, level, score, max, points, pres, icd11, notes, draft };
  }

  const LEVEL_TEXT = {
    hoch: { h: 'Deutliche Tendenz zu einem ADHS-typischen Beschwerdebild', d: 'Deine Angaben erfüllen in der Selbsteinschätzung die wesentlichen Kriterien: genügend Symptome heute, Hinweise aus der Kindheit, mehrere betroffene Lebensbereiche und eine spürbare Beeinträchtigung. Eine fachärztliche Diagnostik ist klar zu empfehlen.' },
    mittel: { h: 'Teilweise ADHS-typische Merkmale – fachärztliche Abklärung sinnvoll', d: 'Einige, aber nicht alle Kriterien sind in deiner Selbsteinschätzung erfüllt oder liegen im Grenzbereich. Das kann auf ADHS hindeuten, aber auch auf andere Ursachen. Eine fachärztliche Einschätzung kann das klären.' },
    gering: { h: 'Wenige ADHS-typische Merkmale', d: 'Deine Angaben erfüllen die Kernkriterien in der Selbsteinschätzung nicht. Wenn du trotzdem stark belastet bist, lohnt sich eine Abklärung – die Ursache kann eine andere sein, die ebenfalls gut behandelbar ist.' }
  };

  /* ---------- Einzelauswertung je Fragebogen ---------- */
  const EVAL_GROUPS = [
    { title: 'ADHS-Merkmale (Selbstbeurteilung)', ids: ['asrs', 'dsm-aktuell', 'dsm-kindheit', 'kindheit-skala', 'emotion', 'alltag', 'teilhabe', 'wohlbefinden'] },
    { title: 'Sicht von außen (Fremdbeurteilung)', ids: ['fremd-aktuell', 'fremd-kindheit'] },
    { title: 'Abgrenzung zu anderen Ursachen', ids: ['phq9', 'gad7', 'differenzial', 'stoffwechsel'] }
  ];
  const EVAL_IDS = EVAL_GROUPS.flatMap((g) => g.ids);
  // nur die Fragebögen der gewählten Leitlinien-Fassung
  const evalGroups = () => EVAL_GROUPS.map((g) => ({ title: g.title, ids: g.ids.filter((id) => onlyOk(MOD[id])) }));
  const TAGS = {
    adhs: ['Kaum ADHS-typisch', 'Teilweise ADHS-typisch', 'Deutlich ADHS-typisch'],
    screen: ['Screening unauffällig', 'Grenzbereich', 'Screening positiv'],
    impair: ['Kaum beeinträchtigt', '1 Bereich beeinträchtigt', 'Mehrere Bereiche beeinträchtigt'],
    diff: ['Keine Hinweise', 'Einzelne Hinweise', 'Mehrere Hinweise'],
    emo: ['Kaum ausgeprägt', 'Teilweise ausgeprägt', 'Deutlich ausgeprägt']
  };
  const LV = ['gering', 'mittel', 'hoch'];
  const lvIdx = (v, c) => (v >= c[1] ? 2 : v >= c[0] ? 1 : 0);
  const num = (x) => (Number.isInteger(x) ? String(x) : dec(x));

  function evalModule(id, r) {
    r = r || compute();
    const m = MOD[id]; const p = progress(m);
    const e = { id, title: m.title, done: complete(m), started: p.done > 0, p, details: [] };
    if (!e.done) return e;
    const dsm = (c, cuts, child) => {
      e.kind = 'adhs'; e.value = Math.max(c.ia, c.hi); e.max = 9; e.cuts = cuts;
      e.unit = 'von 9 Merkmalen im stärksten Bereich';
      e.legend = `unauffällig 0–${cuts[0] - 1} · Grenzbereich ${cuts[0]}–${cuts[1] - 1} · auffällig ab ${cuts[1]}`;
      e.details.push(`Unaufmerksamkeit: ${c.ia} von 9 deutlich ausgeprägt`, `Hyperaktivität/Impulsivität: ${c.hi} von 9 deutlich ausgeprägt`);
      const i = lvIdx(e.value, cuts);
      e.text = [
        `Weniger als ${cuts[0]} Merkmale sind in einem Bereich deutlich ausgeprägt. Das spricht eher gegen ein ${child ? 'ADHS-typisches Bild in der Kindheit' : 'ADHS-typisches Bild'}.`,
        `${e.value} Merkmale liegen unterhalb der Schwelle von ${cuts[1]}. ${child ? 'Für Kriterium B („mehrere Merkmale vor dem 12. Lebensjahr“) kann das bereits ausreichen.' : 'Das ist ein Grenzbereich; im Interview wird genauer nachgefragt.'}`,
        `Mindestens ${cuts[1]} von 9 Merkmalen in einem Bereich sind deutlich ausgeprägt. ${child ? 'Das entspricht der Schwelle für Kinder.' : 'Damit ist Kriterium A in der Selbsteinschätzung erfüllt.'}`
      ][i];
      if (c.ia >= cuts[1] && c.hi >= cuts[1]) e.details.push('Muster: gemischt (beide Bereiche)');
      else if (c.ia >= cuts[1]) e.details.push('Muster: vorwiegend unaufmerksam');
      else if (c.hi >= cuts[1]) e.details.push('Muster: vorwiegend hyperaktiv-impulsiv');
      return i;
    };
    let i = 0;
    switch (id) {
      case 'asrs': {
        e.kind = 'screen'; e.value = r.asrs.partA; e.max = 6; e.cuts = [3, 4];
        e.unit = 'auffällige Antworten in Teil A'; e.legend = 'unauffällig 0–2 · Grenzbereich 3 · positiv ab 4';
        i = lvIdx(e.value, e.cuts); if (i === 0 && r.asrs.shaded >= 9) i = 1;
        e.details.push(`Alle 18 Fragen: ${r.asrs.shaded} im auffälligen Bereich`, `Summenwert: ${r.asrs.sum} von 72`);
        e.text = ['Das Screening ist unauffällig. Ein Screening kann ADHS aber nicht sicher ausschließen.',
          'Das Screening liegt knapp unter der Schwelle. Eine genauere Abklärung kann trotzdem sinnvoll sein.',
          'Das Screening ist positiv: 4 oder mehr Antworten in Teil A liegen im auffälligen Bereich. Eine ausführliche Diagnostik ist sinnvoll.'][i];
        break;
      }
      case 'dsm-aktuell': i = dsm(r.adult, [3, 5], false); break;
      case 'dsm-kindheit': i = dsm(r.child, [3, 6], true); break;
      case 'fremd-aktuell': case 'fremd-kindheit': {
        const adult = id === 'fremd-aktuell'; const c = adult ? r.fremdA : r.fremdK; const self = adult ? r.adult : r.child;
        i = dsm(c, adult ? [3, 5] : [3, 6], !adult);
        e.title += ` (${val(id, 'relation') || 'Bezugsperson'})`;
        e.text = e.text.replace('Damit ist Kriterium A in der Selbsteinschätzung erfüllt.', 'Die Bezugsperson beschreibt damit ein ADHS-typisches Bild.');
        if (self.done) {
          const agree = DSM_ITEMS.filter((it) => (Number(val(id, it.id)) >= 2) === (Number(val(adult ? 'dsm-aktuell' : 'dsm-kindheit', it.id)) >= 2)).length;
          e.details.push(`Übereinstimmung mit deiner Selbsteinschätzung: ${agree} von 18 Merkmalen`);
        }
        break;
      }
      case 'kindheit-skala':
        e.kind = 'adhs'; e.value = r.wurs.sum; e.max = 100; e.cuts = [26, 36];
        e.unit = 'von 100 Punkten'; e.legend = 'unauffällig 0–25 · Grenzbereich 26–35 · auffällig ab 36 (Orientierungswert)';
        i = lvIdx(e.value, e.cuts);
        e.text = ['Deine Erinnerungen an die Kindheit zeigen wenige typische Auffälligkeiten.',
          'Einige typische Auffälligkeiten aus der Kindheit, aber unter dem Orientierungswert.',
          'Viele typische Auffälligkeiten aus der Kindheit. Das stützt einen Beginn vor dem 12. Lebensjahr.'][i];
        e.details.push('Der Orientierungswert ist aus dem WURS-K-Grenzwert umgerechnet und nicht validiert.');
        break;
      case 'emotion': {
        e.kind = 'emo'; e.value = Math.round(r.emo.mean * 10) / 10; e.max = 3; e.cuts = [1, 1.5];
        e.unit = 'Mittelwert (0 bis 3)'; e.legend = 'gering unter 1,0 · mittel 1,0–1,4 · deutlich ab 1,5';
        i = lvIdx(e.value, e.cuts);
        const top = Object.entries(r.emo.groups).sort((a, b) => b[1] - a[1]).slice(0, 2);
        e.details.push('Am stärksten: ' + top.map(([g, v]) => `${g} (${dec(v)})`).join(', '));
        e.text = ['Stimmungsschwankungen, Reizbarkeit und Desorganisation sind kaum ausgeprägt.',
          'Diese Merkmale sind teilweise vorhanden.',
          'Stimmungsschwankungen, Reizbarkeit, Stressempfindlichkeit oder Desorganisation sind deutlich ausgeprägt. Das ist bei Erwachsenen mit ADHS häufig, kommt aber auch bei anderen Erkrankungen vor.'][i];
        break;
      }
      case 'alltag': {
        e.kind = 'impair'; e.value = r.func.impaired; e.max = Object.keys(r.func.doms).length; e.cuts = [1, 2];
        e.unit = `von ${e.max} Lebensbereichen deutlich betroffen`; e.legend = 'kein Bereich · 1 Bereich · ab 2 Bereichen (Kriterium D)';
        i = lvIdx(e.value, e.cuts);
        const ds = Object.entries(r.func.doms).filter(([, v]) => v >= 2).map(([d]) => d);
        if (ds.length) e.details.push('Betroffen: ' + ds.join(', '));
        e.text = ['In keinem Lebensbereich treten die Schwierigkeiten oft auf.',
          'Ein Lebensbereich ist deutlich betroffen. Für eine Diagnose müssen die Beschwerden in mindestens zwei Bereichen auftreten.',
          'Mehrere Lebensbereiche sind deutlich betroffen. Das spricht für eine relevante Beeinträchtigung (Kriterium D).'][i];
        break;
      }
      case 'phq9': case 'gad7': {
        const isP = id === 'phq9'; const s = isP ? r.phq : r.gad;
        e.kind = 'other'; e.value = s.sum; e.max = isP ? 27 : 21; e.cuts = [5, 10];
        e.unit = `von ${e.max} Punkten`; e.legend = 'minimal 0–4 · leicht 5–9 · ab 10 abklärungsbedürftig';
        i = lvIdx(e.value, e.cuts);
        e.tag = `${isP ? 'Depressive Symptome' : 'Angstsymptome'}: ${s.label}`;
        const what = isP ? 'Depression' : 'Angststörung';
        e.text = [`Kaum Hinweise auf eine ${what}.`,
          `Leichte Beschwerden. Sie können die Konzentration beeinträchtigen; bitte im Termin erwähnen.`,
          `Ab 10 Punkten sollte eine ${what} ärztlich abgeklärt werden. Sie kann ADHS-ähnliche Beschwerden verursachen oder zusätzlich bestehen.`][i];
        if (isP && r.phq.item9 > 0) e.details.push('Frage 9 (Gedanken an Tod oder Selbstverletzung) wurde nicht mit „überhaupt nicht“ beantwortet. Bitte unbedingt ansprechen.');
        break;
      }
      case 'teilhabe': {
        e.kind = 'impair'; e.value = r.teil.impaired; e.max = Object.keys(r.teil.doms).length; e.cuts = [1, 2];
        e.unit = `von ${e.max} Lebensbereichen deutlich eingeschränkt`; e.legend = 'kein Bereich · 1 Bereich · ab 2 Bereichen';
        i = lvIdx(e.value, e.cuts);
        const ds = Object.entries(r.teil.doms).filter(([, v]) => v >= 2).map(([d]) => d);
        if (ds.length) e.details.push('Eingeschränkt: ' + ds.join(', '));
        e.details.push('Nur im Leitlinien-Entwurf 2026 erhoben.');
        e.text = ['Deine Teilhabe am Leben ist kaum eingeschränkt.',
          'Ein Lebensbereich ist deutlich eingeschränkt.',
          'Mehrere Lebensbereiche sind deutlich eingeschränkt. Der Leitlinien-Entwurf 2026 gewichtet genau diese Beeinträchtigung stärker als die reine Zahl der Symptome.'][i];
        break;
      }
      case 'wohlbefinden': {
        e.kind = 'other'; e.invert = true; e.value = r.who5.index; e.max = 100; e.cuts = [29, 51];
        e.unit = 'von 100 (höher = besser)'; e.legend = 'deutlich vermindert 0–28 · vermindert 29–50 · unauffällig ab 51';
        i = e.value < 29 ? 2 : e.value < 51 ? 1 : 0;
        e.tag = ['Wohlbefinden unauffällig', 'Wohlbefinden vermindert', 'Wohlbefinden deutlich vermindert'][i];
        e.text = ['Dein Wohlbefinden liegt im unauffälligen Bereich.',
          'Dein Wohlbefinden ist vermindert. Bitte im Termin ansprechen.',
          'Dein Wohlbefinden ist deutlich vermindert. Das sollte ärztlich abgeklärt werden, auch im Hinblick auf eine Depression.'][i];
        e.details.push(`Rohwert ${r.who5.raw} von 25 (× 4 = Index)`, 'Nur im Leitlinien-Entwurf 2026 erhoben.');
        break;
      }
      case 'stoffwechsel': {
        const fl = r.flags.filter((f) => f.src === 'stoffwechsel');
        e.kind = 'diff'; e.value = fl.length; e.max = Math.max(6, fl.length); e.cuts = [1, 3];
        e.unit = 'Bereiche mit Hinweisen'; e.legend = 'keine · 1–2 · ab 3';
        i = lvIdx(e.value, e.cuts);
        fl.forEach((f) => e.details.push(f.t));
        e.text = ['Aus Ernährung, Körper und Lebensphase ergeben sich keine besonderen Hinweise.',
          'Einzelne Punkte sollten im Termin besprochen werden.',
          'Mehrere Punkte sollten im Termin besprochen werden; sie können Beschwerden mitbeeinflussen.'][i];
        break;
      }
      case 'differenzial': {
        const fl = r.flags.filter((f) => !f.src && !/PHQ-9|GAD-7|Herz-Kreislauf/.test(f.t));
        e.kind = 'diff'; e.value = fl.length; e.max = Math.max(6, fl.length); e.cuts = [1, 3];
        e.unit = 'Bereiche mit Hinweisen'; e.legend = 'keine · 1–2 · ab 3';
        i = lvIdx(e.value, e.cuts);
        fl.forEach((f) => e.details.push(f.t));
        e.text = ['Aus den Abgrenzungsfragen ergeben sich keine besonderen Hinweise.',
          'Einzelne Punkte sollten im Termin besprochen werden. Ein Hinweis ist keine Diagnose.',
          'Mehrere Punkte sollten im Termin besprochen werden. Sie können ADHS-ähnliche Beschwerden erklären oder zusätzlich bestehen.'][i];
        break;
      }
    }
    e.level = LV[i];
    if (!e.tag) e.tag = (TAGS[e.kind] || TAGS.adhs)[i];
    return e;
  }

  function evalCard(e, opts = {}) {
    if (!e.done) {
      const m = MOD[e.id];
      const label = e.started ? `${e.p.done} von ${e.p.total} beantwortet` : m.recommended ? 'Nicht ausgefüllt (empfohlen)' : 'Noch nicht begonnen';
      return `<article class="ev pending"><header class="ev-h"><h3>${esc(e.title)}</h3><span class="ev-tag">offen</span></header><p class="ev-sub">${label}</p><a class="btn small ghost" href="#${e.id}">${e.started ? 'Weiter ausfüllen' : 'Ausfüllen'}</a></article>`;
    }
    const pct = (x) => Math.max(0, Math.min(100, (x / e.max) * 100));
    const segs = [[0, e.cuts[0]], [e.cuts[0], e.cuts[1]], [e.cuts[1], e.max]];
    const segCls = e.invert ? [2, 1, 0] : [0, 1, 2];
    const bar = `<div class="ev-bar" role="img" aria-label="${esc(`${num(e.value)} ${e.unit}. Tendenz: ${e.tag}`)}">${segs.map(([a, b], k) => `<span class="seg s${segCls[k]}" style="flex:${Math.max(0, b - a)}"></span>`).join('')}<i style="left:${pct(e.value)}%"></i></div>`;
    return `<article class="ev lvl-${e.level} k-${e.kind}${opts.big ? ' big' : ''}">
      <header class="ev-h"><h3>${esc(e.title)}</h3><span class="ev-tag">${esc(e.tag)}</span></header>
      <p class="ev-score"><b>${num(e.value)}</b> <span>${esc(e.unit)}</span></p>
      ${bar}<p class="ev-legend">${esc(e.legend)}</p>
      <p class="ev-text">${esc(e.text)}</p>
      ${e.details.length ? `<ul class="ev-det">${e.details.map((d) => `<li>${esc(d)}</li>`).join('')}</ul>` : ''}
    </article>`;
  }
  function evalSection(r) {
    const groups = evalGroups();
    const evs = groups.flatMap((g) => g.ids).map((id) => evalModule(id, r));
    const done = evs.filter((e) => e.done);
    const counts = { hoch: 0, mittel: 0, gering: 0 };
    done.filter((e) => ['adhs', 'screen'].includes(e.kind)).forEach((e) => { counts[e.level]++; });
    return `<section class="evals" aria-labelledby="ev-h"><h2 id="ev-h">Ergebnisse der einzelnen Fragebögen</h2>
      <p class="help">Jeder Fragebogen wird für sich eingeordnet, sobald er vollständig ist. Die Gesamteinschätzung oben fasst diese Ergebnisse nach den Diagnosekriterien zusammen. ${done.length} von ${evs.length} Fragebögen sind ausgewertet${done.length ? ` – davon Screening und Symptomskalen ${counts.hoch}× auffällig, ${counts.mittel}× im Grenzbereich, ${counts.gering}× unauffällig` : ''}.</p>
      <div class="ev-overview" role="list">${evs.map((e) => `<a role="listitem" href="#ev-${e.id}" class="ev-chip ${e.done ? 'lvl-' + e.level + ' k-' + e.kind : 'pending'}"><span>${esc(MOD[e.id].title)}</span><b>${e.done ? esc(e.tag) : 'offen'}</b></a>`).join('')}</div>
      ${groups.map((g) => `<h3 class="ev-gh">${esc(g.title)}</h3><div class="ev-grid">${g.ids.map((id) => `<div id="ev-${id}">${evalCard(evs.find((e) => e.id === id))}</div>`).join('')}</div>`).join('')}
    </section>`;
  }
  function resultSlot(m) {
    if (!EVAL_IDS.includes(m.id)) return '';
    return `<div class="result-slot" id="result-slot" data-mod="${m.id}">${complete(m) ? resultInner(m) : ''}</div>`;
  }
  function resultInner(m) { return `<p class="eyebrow">Dein Ergebnis</p>${evalCard(evalModule(m.id), { big: true })}<p class="help">Eine Einordnung deiner Angaben, keine Diagnose. Alle Ergebnisse findest du unter <a href="#auswertung">Auswertung &amp; Bericht</a>.</p>`; }

  /* ---------- Rendering: Felder ---------- */
  function fieldHtml(mid, f) {
    const v = val(mid, f.id);
    const id = `f-${mid}-${f.id}`;
    const req = f.req ? '<span class="req" aria-hidden="true">*</span>' : '';
    const help = f.help ? `<p class="help">${esc(f.help)}</p>` : '';
    const data = `data-mod="${mid}" data-key="${f.id}"`;
    let input = '';
    switch (f.type) {
      case 'text':
        input = `<input type="text" id="${id}" ${data} value="${esc(v)}" autocomplete="off">`; break;
      case 'number':
        input = `<input type="number" inputmode="numeric" id="${id}" ${data} value="${esc(v)}" ${f.min != null ? `min="${f.min}"` : ''} ${f.max != null ? `max="${f.max}"` : ''}>`; break;
      case 'textarea':
        input = `<textarea id="${id}" ${data} rows="3">${esc(v)}</textarea>`; break;
      case 'select':
        input = `<select id="${id}" ${data}><option value="">Bitte wählen …</option>${f.options.map((o) => `<option ${v === o ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>`; break;
      case 'range':
        input = `<div class="range"><input type="range" id="${id}" ${data} min="${f.min}" max="${f.max}" step="1" value="${v == null ? 0 : esc(v)}" data-touched="${v == null ? '0' : '1'}"><output for="${id}">${v == null ? '–' : esc(v)}</output></div>`; break;
      case 'checks': {
        const arr = Array.isArray(v) ? v : [];
        input = `<div class="checks" role="group" aria-labelledby="${id}-l">${f.options.map((o, i) => `<label class="chk"><input type="checkbox" id="${id}-${i}" ${data} data-kind="checks" value="${esc(o)}" ${arr.includes(o) ? 'checked' : ''}><span>${esc(o)}</span></label>`).join('')}</div>`;
        return `<div class="field"><span class="lbl" id="${id}-l">${esc(f.label)}${req}</span>${help}${input}</div>`;
      }
      case 'yn':
        input = `<div class="seg" role="radiogroup" aria-labelledby="${id}-l">${SCALES.yn.map((o) => `<label><input type="radio" name="${id}" id="${id}-${o.v}" ${data} value="${o.v}" ${v === o.v ? 'checked' : ''}><span>${o.l}</span></label>`).join('')}</div>`;
        return `<div class="field yn"><span class="lbl" id="${id}-l">${esc(f.label)}${req}</span>${help}${input}</div>`;
    }
    return `<div class="field"><label class="lbl" for="${id}">${esc(f.label)}${req}</label>${help}${input}</div>`;
  }

  function scaleItemHtml(mid, it, n, text, scale, opts = {}) {
    const v = val(mid, it.id);
    const name = `r-${mid}-${it.id}`;
    const badge = opts.badge ? `<span class="code">${esc(opts.badge)}</span>` : '';
    const ex = opts.example ? `<details class="ex" ${filled(val(mid, it.id + '_ex')) ? 'open' : ''}><summary>Beispiel aus dem Alltag notieren</summary><textarea id="${name}-ex" data-mod="${mid}" data-key="${it.id}_ex" rows="2" placeholder="${esc(opts.placeholder || 'Konkretes Beispiel …')}">${esc(val(mid, it.id + '_ex'))}</textarea></details>` : '';
    return `<div class="item ${filled(v) ? 'is-done' : ''}" id="it-${mid}-${it.id}">
      <div class="qrow"><span class="num" aria-hidden="true">${n}</span><span class="q" id="${name}-q">${badge}${esc(text)}</span></div>
      <div class="opts" role="radiogroup" aria-labelledby="${name}-q" style="--n:${SCALES[scale].length}">${SCALES[scale].map((o) => `<label><input type="radio" name="${name}" id="${name}-${o.v}" data-mod="${mid}" data-key="${it.id}" value="${o.v}" ${String(v) === String(o.v) ? 'checked' : ''}><span>${esc(o.l)}</span></label>`).join('')}</div>${ex}</div>`;
  }

  /* ---------- Rendering: Ansichten ---------- */
  function header(m) {
    const p = progress(m);
    const pct = p.total ? Math.round((p.done / p.total) * 100) : 0;
    const tag = m.required ? '<span class="pill pill-req">Pflicht für die Auswertung</span>' : m.recommended ? '<span class="pill pill-rec">Empfohlen</span>' : '';
    const rest = minutesLeft(m);
    const mins = MODULE_MINUTES[m.id] ? `<span class="pill" data-rest="${m.id}">${restLabel(m, rest)}</span>` : '';
    // Kurzfassung zuerst, Details auf Wunsch (weniger Text auf einen Blick)
    let intro = '';
    if (m.intro) {
      const cut = m.intro.search(/[.!?]\s/);
      const first = cut > 0 ? m.intro.slice(0, cut + 1) : m.intro;
      const more = cut > 0 ? m.intro.slice(cut + 2) : '';
      intro = `<p class="intro">${esc(first)}</p>${more || m.instrument ? `<details class="more"><summary>Mehr dazu</summary>${more ? `<p>${esc(more)}</p>` : ''}${m.instrument ? `<p class="instrument">${esc(m.instrument)}</p>` : ''}</details>` : ''}`;
    }
    const toggle = focusable(m) ? `<div class="mode" role="group" aria-label="Ansicht"><button class="${isFocus(m) ? 'on' : ''}" data-act="mode" data-v="fokus" aria-pressed="${isFocus(m)}">Eine Frage pro Seite</button><button class="${isFocus(m) ? '' : 'on'}" data-act="mode" data-v="liste" aria-pressed="${!isFocus(m)}">Alle auf einmal</button></div>` : '';
    return `<header class="mod-head"><p class="eyebrow">${esc(m.group)}</p><h1>${esc(m.title)}</h1>
      <div class="pills">${tag}${mins}</div>
      ${intro}${toggle}
      ${p.total ? `<div class="mod-progress" data-prog="${m.id}"><div class="bar"><span style="width:${pct}%"></span></div><span class="ptxt">${p.done} von ${p.total} beantwortet</span></div>` : ''}
    </header>`;
  }
  function minutesLeft(m) { const p = progress(m); const t = MODULE_MINUTES[m.id] || 0; return p.total ? Math.ceil(t * (1 - p.done / p.total)) : t; }
  function restLabel(m, rest) { return complete(m) ? 'Fertig' : progress(m).done ? `noch ca. ${Math.max(1, rest)} Min.` : `ca. ${MODULE_MINUTES[m.id]} Min.`; }

  /* ---------- Fokus-Modus: eine Frage bzw. ein Abschnitt pro Bildschirm ---------- */
  const focusable = (m) => ['scale', 'dsm', 'fremd', 'form'].includes(m.type);
  const isFocus = (m) => focusable(m) && state.ui.mode === 'fokus';
  function stepsOf(m) {
    const s = [];
    if (m.type === 'fremd') s.push({ kind: 'fields', title: 'Wer füllt diesen Bogen aus?', fields: FREMD_FIELDS });
    if (m.type === 'form') m.sections.forEach((sec) => s.push({ kind: 'fields', title: sec.title, fields: sec.fields.filter(onlyOk) }));
    const items = itemsOf(m);
    items.forEach((it, i) => s.push({ kind: 'item', it, n: i + 1, total: items.length }));
    if (m.type === 'dsm' && m.extra) s.push({ kind: 'fields', title: 'Zum Schluss: Beginn, Dauer und Lebensbereiche', fields: m.extra });
    if (m.type === 'fremd') s.push({ kind: 'fields', title: 'Möchtest du noch etwas mitteilen?', fields: [{ id: 'kommentar', label: 'Deine Anmerkung für die Ärztin/den Arzt (freiwillig)', type: 'textarea' }] });
    return s;
  }
  function stepDone(m, st) {
    if (st.kind === 'item') return filled(val(m.id, st.it.id));
    return st.fields.every((f) => !f.req || filled(val(m.id, f.id)));
  }
  function firstOpen(m) { const s = stepsOf(m); const i = s.findIndex((st) => !stepDone(m, st)); return i < 0 ? s.length : i; }
  function posOf(m) { const s = stepsOf(m); let p = state.pos[m.id]; if (p == null || p > s.length) p = firstOpen(m); return Math.max(0, Math.min(p, s.length)); }
  function itemText(m, it) {
    if (m.type === 'dsm') return m.which === 'adult' ? it.adult : it.child;
    if (m.type === 'fremd') return 'Die Person ' + DSM_SHORT[it.id][m.which === 'adult' ? 0 : 1] + '.';
    return it.text;
  }
  function itemGroup(m, it) {
    if (m.type === 'dsm' || m.type === 'fremd') return it.dom === 'IA' ? 'Aufmerksamkeit' : 'Unruhe und Impulsivität';
    if (m.grouped) return it[m.grouped];
    if (m.type === 'scale' && m.id === 'asrs') return it.part === 'A' ? 'Teil A' : 'Teil B';
    return '';
  }
  const hasExample = (m) => m.type === 'dsm' || m.type === 'fremd';
  const PAUSE_EVERY = 9;

  function viewFocus(m) {
    return header(m) + `<section class="focus" id="focus" data-mod="${m.id}" aria-live="polite">${focusInner(m)}</section>` + (m.id === 'phq9' ? crisisBox(true) : '') + navFooter(m);
  }
  function focusInner(m) {
    const steps = stepsOf(m); const i = posOf(m); state.pos[m.id] = i;
    const dots = `<div class="f-dots" aria-hidden="true">${steps.map((st, k) => `<span class="${k === i ? 'cur' : stepDone(m, st) ? 'ok' : ''}"></span>`).join('')}</div>`;
    if (i >= steps.length) return dots + doneCard(m);
    const st = steps[i];
    const pre = `<div class="f-top"><span class="f-count">Schritt ${i + 1} von ${steps.length}</span>${st.kind === 'item' && itemGroup(m, st.it) ? `<span class="f-grp">${esc(itemGroup(m, st.it))}</span>` : ''}</div>`;
    let body = '';
    if (st.kind === 'item') {
      const it = st.it; const v = val(m.id, it.id); const name = `fx-${m.id}-${it.id}`;
      const lead = m.type === 'fremd' ? `<p class="f-lead">${m.which === 'adult' ? 'In den letzten 6 Monaten:' : 'Als Kind (ca. 5–12 Jahre):'}</p>` : m.type === 'dsm' ? `<p class="f-lead">${m.which === 'adult' ? 'In den letzten 6 Monaten:' : 'Als Kind (ca. 5–12 Jahre):'} <span class="code">${it.code}</span></p>` : (m.id === 'phq9' || m.id === 'gad7') ? '<p class="f-lead">In den letzten 2 Wochen:</p>' : '';
      const opts = SCALES[m.scale].map((o, k) => `<label class="f-opt"><input type="radio" name="${name}" id="${name}-${o.v}" data-mod="${m.id}" data-key="${it.id}" value="${o.v}" ${String(v) === String(o.v) ? 'checked' : ''}><span><kbd>${k + 1}</kbd>${esc(o.l)}</span></label>`).join('');
      const ex = hasExample(m) ? `<details class="ex" ${filled(val(m.id, it.id + '_ex')) ? 'open' : ''}><summary>Beispiel notieren (freiwillig, hilft im Arztgespräch)</summary><textarea id="${name}-ex" data-mod="${m.id}" data-key="${it.id}_ex" rows="2" placeholder="Ein konkreter Moment, Stichworte reichen">${esc(val(m.id, it.id + '_ex'))}</textarea></details>` : '';
      body = `<div class="f-card">${lead}<h2 class="f-q" id="fq">${esc(itemText(m, it))}</h2>${speakBtn()}<div class="f-opts" role="radiogroup" aria-labelledby="fq">${opts}</div>${ex}</div>`;
    } else {
      body = `<div class="f-card"><h2 class="f-q">${esc(st.title)}</h2><div class="fields">${st.fields.map((f) => fieldHtml(m.id, f)).join('')}</div></div>`;
    }
    const pause = i > 0 && i % PAUSE_EVERY === 0 && st.kind === 'item' ? `<p class="f-pause">Gute Stelle für eine Pause. Alles ist gespeichert – du machst später genau hier weiter.</p>` : '';
    const canNext = stepDone(m, st);
    const nav = `<div class="f-nav"><button class="btn ghost" data-act="f-prev" ${i === 0 ? 'disabled' : ''}>← Zurück</button><button class="btn ${canNext ? 'primary' : ''}" data-act="f-next">${canNext ? 'Weiter →' : 'Später beantworten →'}</button></div>`;
    const keys = st.kind === 'item' ? `<p class="f-keys">Tastatur: <kbd>1</kbd>–<kbd>${SCALES[m.scale].length}</kbd> antworten · <kbd>←</kbd> zurück · <kbd>→</kbd> weiter</p>` : '';
    return dots + pre + pause + body + nav + keys;
  }
  function doneCard(m) {
    const open = stepsOf(m).filter((st) => !stepDone(m, st)).length;
    const nxt = nextModule(m.id);
    if (open) return `<div class="f-card f-end"><h2 class="f-q">Fast geschafft</h2><p>${open === 1 ? 'Eine Frage ist' : `${open} Fragen sind`} noch offen. Du kannst sie jetzt oder später beantworten.</p><div class="row"><button class="btn primary" data-act="f-open">Zur ersten offenen Frage</button>${nxt ? `<a class="btn ghost" href="#${nxt.id}">Erst mit „${esc(nxt.title)}“ weitermachen</a>` : ''}</div></div>`;
    return `<div class="f-card f-end is-ok"><div class="f-check" aria-hidden="true">✓</div><h2 class="f-q">Geschafft: ${esc(m.title)}</h2><p>Alle Antworten sind gespeichert.${nxt ? ` Als Nächstes: <b>${esc(nxt.title)}</b> (${restLabel(nxt, minutesLeft(nxt))}).` : ''}</p>
      ${EVAL_IDS.includes(m.id) ? `<div class="f-result">${resultInner(m)}</div>` : ''}
      <div class="row">${nxt ? `<a class="btn primary" href="#${nxt.id}">Weiter zu „${esc(nxt.title)}“</a>` : ''}<a class="btn ghost" href="#start">Zur Übersicht</a><button class="btn ghost" data-act="mode" data-v="liste">Antworten prüfen</button></div></div>`;
  }
  function nextModule(fromId) {
    // zuerst die nächste unvollständige Pflicht-Etappe, sonst die nächste empfohlene
    const order = mods().filter((x) => x.required || x.recommended);
    const i = order.findIndex((x) => x.id === fromId);
    const after = order.slice(i + 1).concat(order.slice(0, Math.max(0, i)));
    return after.find((x) => x.required && !complete(x)) || after.find((x) => !complete(x)) || (allRequiredDone() ? MOD.auswertung : null);
  }
  function speakBtn() { return state.ui.speak && 'speechSynthesis' in window ? '<button class="btn small ghost f-speak" data-act="speak" aria-label="Frage vorlesen">Vorlesen</button>' : ''; }
  function goStep(m, i) {
    const n = stepsOf(m).length;
    state.pos[m.id] = Math.max(0, Math.min(i, n)); save();
    const f = $('#focus'); if (!f) return;
    f.innerHTML = focusInner(m);
    const first = f.querySelector('.f-opt input:checked') || f.querySelector('.f-opt input, .f-card input, .f-card select, .f-card textarea, .f-card .btn');
    if (first) first.focus({ preventScroll: true });
    const top = f.getBoundingClientRect().top;
    if (top < 60 || top > window.innerHeight * 0.5) f.scrollIntoView({ block: 'start', behavior: reduceMotion() ? 'auto' : 'smooth' });
  }
  const reduceMotion = () => state.ui.calm || matchMedia('(prefers-reduced-motion: reduce)').matches;
  function navFooter(m) {
    const order = mods().filter((x) => x.type !== 'dashboard');
    const i = order.findIndex((x) => x.id === m.id);
    const prev = order[i - 1], next = order[i + 1];
    return `<nav class="pager" aria-label="Weiter">${prev ? `<a class="btn ghost" href="#${prev.id}">← ${esc(prev.title)}</a>` : '<span></span>'}${next ? `<a class="btn primary" href="#${next.id}">${esc(next.title)} →</a>` : ''}</nav>`;
  }

  function viewForm(m) {
    return header(m) + m.sections.map((s) => `<section class="card"><h2>${esc(s.title)}</h2><div class="fields">${s.fields.filter(onlyOk).map((f) => fieldHtml(m.id, f)).join('')}</div></section>`).join('') + resultSlot(m) + navFooter(m);
  }
  function viewScale(m) {
    let html = header(m) + '<div class="items">';
    let lastGrp = null;
    m.items.forEach((it, i) => {
      if (m.grouped && it[m.grouped] !== lastGrp) { lastGrp = it[m.grouped]; html += `<h2 class="grp">${esc(lastGrp)}</h2>`; }
      html += scaleItemHtml(m.id, it, i + 1, it.text, m.scale);
    });
    html += '</div>';
    if (m.id === 'phq9') html += crisisBox(true);
    return html + resultSlot(m) + navFooter(m);
  }
  function viewDsm(m) {
    const adult = m.which === 'adult';
    let html = header(m) + '<div class="items">';
    DSM_ITEMS.forEach((it, i) => {
      if (i === 0) html += '<h2 class="grp">Unaufmerksamkeit (A1)</h2>';
      if (i === 9) html += '<h2 class="grp">Hyperaktivität und Impulsivität (A2)</h2>';
      html += scaleItemHtml(m.id, it, i + 1, adult ? it.adult : it.child, m.scale, { badge: it.code, example: true, placeholder: adult ? 'Z. B. „Ich habe letzten Monat zweimal die Kfz-Steuer vergessen.“' : 'Z. B. „Laut Zeugnis Klasse 3: träumt im Unterricht.“ (Quelle notieren)' });
    });
    html += '</div>';
    if (m.extra) html += `<section class="card"><h2>Zusatzkriterien B bis E</h2><div class="fields">${m.extra.map((f) => fieldHtml(m.id, f)).join('')}</div></section>`;
    return html + resultSlot(m) + navFooter(m);
  }
  function viewFremd(m) {
    const adult = m.which === 'adult';
    let html = header(m);
    html += `<section class="card"><h2>Angaben zur beurteilenden Person</h2><div class="fields">${FREMD_FIELDS.map((f) => fieldHtml(m.id, f)).join('')}</div></section>`;
    html += `<p class="note">${adult ? 'Bitte beurteile, wie sehr die folgenden Aussagen in den letzten 6 Monaten auf die Person zutrafen. Die Person …' : 'Bitte beurteile, wie die Person als Kind im Alter von etwa 5 bis 12 Jahren war. Die Person …'}</p><div class="items">`;
    DSM_ITEMS.forEach((it, i) => {
      if (i === 0) html += '<h2 class="grp">Aufmerksamkeit</h2>';
      if (i === 9) html += '<h2 class="grp">Unruhe und Impulsivität</h2>';
      html += scaleItemHtml(m.id, it, i + 1, '… ' + DSM_SHORT[it.id][adult ? 0 : 1], m.scale, { example: true, placeholder: 'Optional: ein Beispiel, an das du dich erinnerst' });
    });
    html += '</div>';
    html += `<section class="card"><div class="fields">${fieldHtml(m.id, { id: 'kommentar', label: 'Was möchtest du der Ärztin/dem Arzt sonst noch mitteilen?', type: 'textarea' })}</div></section>`;
    return html + resultSlot(m) + navFooter(m);
  }
  const STATUS = ['offen', 'angefragt', 'vorhanden', 'nicht verfügbar', 'nicht nötig'];
  function viewChecklist(m) {
    return header(m) + m.groups.map((g) => `<section class="card"><h2>${esc(g.title)}</h2><ul class="clist">${g.items.filter(onlyOk).map((it) => {
      const s = val(m.id, it.id) || 'offen';
      return `<li class="st-${s.replace(/\s/g, '-')}"><div class="ctext"><span>${esc(it.text)}</span>${it.help ? `<small>${esc(it.help)}</small>` : ''}</div><select aria-label="Status: ${esc(it.text)}" id="c-${it.id}" data-mod="${m.id}" data-key="${it.id}" data-kind="status">${STATUS.map((o) => `<option ${o === s ? 'selected' : ''}>${o}</option>`).join('')}</select></li>`;
    }).join('')}</ul></section>`).join('') + navFooter(m);
  }

  function viewAblauf(m) {
    const stepText = (st) => (isDraft() && ABLAUF_2026[st.id]) || st.text;
    const steps = ABLAUF.map((s, i) => `<li class="step ${state.ablauf[s.id] ? 'is-done' : ''}">
      <div class="step-n" aria-hidden="true">${i + 1}</div>
      <div class="step-b"><h3>${esc(s.title)}</h3><p class="who">${esc(s.who)}</p><p>${esc(stepText(s))}</p>
      <label class="chk"><input type="checkbox" id="ab-${s.id}" data-ablauf="${s.id}" ${state.ablauf[s.id] ? 'checked' : ''}><span>Erledigt</span></label></div></li>`).join('');
    const rows = state.praxen.map((p, i) => `<tr>
      <td><input type="text" aria-label="Praxis" id="px-${i}-name" data-px="${i}" data-pk="name" value="${esc(p.name)}" placeholder="Praxis / Ambulanz"></td>
      <td><input type="date" aria-label="Kontaktiert am" id="px-${i}-datum" data-px="${i}" data-pk="datum" value="${esc(p.datum)}"></td>
      <td><select aria-label="Status" id="px-${i}-status" data-px="${i}" data-pk="status">${['angefragt', 'Warteliste', 'Termin vereinbart', 'abgesagt', 'keine Antwort'].map((o) => `<option ${p.status === o ? 'selected' : ''}>${o}</option>`).join('')}</select></td>
      <td><input type="text" aria-label="Termin / Notiz" id="px-${i}-notiz" data-px="${i}" data-pk="notiz" value="${esc(p.notiz)}" placeholder="Termin, Wartezeit …"></td>
      <td><button class="icon-btn" data-act="px-del" data-i="${i}" aria-label="Zeile löschen">✕</button></td></tr>`).join('');
    return `<header class="mod-head"><p class="eyebrow">Überblick</p><h1>Der Weg zur Diagnose in Deutschland</h1>
      <p class="intro">Die Diagnostik bei Erwachsenen folgt der S3-Leitlinie ADHS. Sie ist eine klinische Diagnose: Kein einzelner Test beweist oder widerlegt ADHS. Entscheidend sind das ausführliche Gespräch, deine Lebensgeschichte, Belege aus der Kindheit, Fremdauskünfte und der Ausschluss anderer Ursachen. Die Kosten trägt bei medizinischer Notwendigkeit die gesetzliche Krankenversicherung.</p></header>
      ${llSwitch()}
      ${isDraft() ? `<section class="card ll-new"><h2>Was im Leitlinien-Entwurf 2026 neu ist</h2>
        <ul class="plain">${NEU_2026.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>
        <p class="help">Stand: Konsultationsfassung vom 22.05.2026 (AWMF-Reg.-Nr. 028-045 KF). Ein Entwurf ist noch nicht verbindlich; bis zur endgültigen Fassung gilt die bisherige Leitlinie. Die Punkte sind nach veröffentlichten Zusammenfassungen dargestellt, nicht nach dem Wortlaut des Entwurfs.</p></section>` : ''}
      <ol class="steps">${steps}</ol>
      <section class="card"><h2>Was die Diagnose voraussetzt (DSM-5)</h2>
        <dl class="crit">
          <div><dt>A</dt><dd>Ab 17 Jahren mindestens 5 von 9 Merkmalen der Unaufmerksamkeit und/oder 5 von 9 Merkmalen der Hyperaktivität/Impulsivität, seit mindestens 6 Monaten</dd></div>
          <div><dt>B</dt><dd>Mehrere Merkmale bestanden bereits vor dem 12. Lebensjahr</dd></div>
          <div><dt>C</dt><dd>Die Merkmale zeigen sich in mindestens zwei Lebensbereichen (z. B. Arbeit und Familie)</dd></div>
          <div><dt>D</dt><dd>Sie beeinträchtigen das soziale, schulische oder berufliche Leben deutlich</dd></div>
          <div><dt>E</dt><dd>Sie lassen sich nicht besser durch eine andere psychische Erkrankung erklären</dd></div>
        </dl>
        ${isDraft() ? '<p class="help"><b>ICD-11 (6A05), an der sich der Entwurf 2026 stärker orientiert:</b> anhaltendes Muster (mindestens 6 Monate) von Unaufmerksamkeit und/oder Hyperaktivität-Impulsivität mit Beginn in der Entwicklungsphase, das die Funktionsfähigkeit deutlich beeinträchtigt. Die ICD-11 nennt keine feste Mindestzahl an Symptomen. Erscheinungsbilder: 6A05.0 vorwiegend unaufmerksam, 6A05.1 vorwiegend hyperaktiv-impulsiv, 6A05.2 kombiniert.</p>' : ''}</section>
      <section class="card"><h2>Welche Instrumente dich beim Facharzt erwarten</h2>
        <div class="tbl-wrap"><table class="tbl"><thead><tr><th>Instrument</th><th>Art</th><th>In dieser App vorbereitet durch</th></tr></thead><tbody>
          <tr><td>ASRS v1.1</td><td>Screening, Selbstbeurteilung</td><td>Screening (ASRS-Typ)</td></tr>
          <tr><td>WURS-K (Teil der HASE)</td><td>Kindheit, Selbstbeurteilung</td><td>Kindheitsskala (WURS-Typ)</td></tr>
          <tr><td>ADHS-SB / ADHS-FB</td><td>DSM-/ICD-Kriterien, Selbst- und Fremdbeurteilung</td><td>Symptomcheckliste heute, Fremdbeurteilungen</td></tr>
          <tr><td>DIVA-5 oder IDA-R</td><td>Strukturiertes Interview mit Beispielen aus Kindheit und Erwachsenenalter</td><td>Symptomchecklisten mit Beispielfeldern</td></tr>
          <tr><td>WRI (Wender-Reimherr-Interview)</td><td>Interview zu Emotionen, Temperament, Desorganisation</td><td>Emotionen &amp; Organisation</td></tr>
          <tr><td>CAARS</td><td>Ausführliche Selbst- und Fremdbeurteilung</td><td>Symptomcheckliste, Fremdbeurteilungen</td></tr>
          <tr><td>WFIRS-S</td><td>Funktionelle Beeinträchtigung</td><td>Beeinträchtigung im Alltag</td></tr>
          <tr><td>BDI-II, PHQ-9, GAD-7 u. a.</td><td>Depression und Angst</td><td>PHQ-9, GAD-7</td></tr>
          ${isDraft() ? '<tr><td>WHO-5, Teilhabe-Einschätzung</td><td>Lebensqualität und Teilhabe (Schwerpunkt im Entwurf 2026)</td><td>Wohlbefinden (WHO-5), Teilhabe</td></tr>' : ''}
          <tr><td>TAP, QbTest, d2-R, CPT</td><td>Neuropsychologische Tests (optional, nur in der Praxis)</td><td>Nicht möglich – nur Durchführung vor Ort</td></tr>
        </tbody></table></div>
        <p class="help">Die Originalfragebögen sind urheberrechtlich geschützt und werden von der Praxis ausgegeben. Diese App bildet ihre Inhalte mit eigenen Formulierungen ab, damit du die Fragen vorab durchdenken und Beispiele sammeln kannst.</p></section>
      <section class="card"><h2>Deine Facharztsuche</h2>
        <p class="help">Notiere, wo du angefragt hast. Tipp: Die Terminservicestelle erreichst du unter 116117 oder online über 116117.de.</p>
        <div class="tbl-wrap"><table class="tbl px"><thead><tr><th>Praxis</th><th>Kontakt am</th><th>Status</th><th>Notiz</th><th><span class="sr">Löschen</span></th></tr></thead><tbody>${rows || '<tr><td colspan="5" class="empty">Noch keine Praxis eingetragen.</td></tr>'}</tbody></table></div>
        <button class="btn" data-act="px-add">+ Praxis hinzufügen</button></section>` + navFooter(m);
  }

  function llSwitch() {
    const d = isDraft();
    return `<section class="ll-switch ${d ? 'is-draft' : ''}" aria-label="Leitlinien-Fassung">
      <div class="ll-text"><p class="eyebrow">Grundlage der App</p>
        <p class="ll-cur"><b>${esc(LL_NAME[LL()])}</b>${d ? ' <span class="pill pill-draft">Entwurf – nicht final</span>' : ''}</p>
        <p class="help">${d ? 'Konsultationsfassung vom 22.05.2026: 3 zusätzliche Etappen (Teilhabe, Wohlbefinden, Ernährung &amp; Lebensphase) und eine angepasste Auswertung. Bis zur endgültigen Fassung gilt rechtlich die bisherige Leitlinie.' : 'S3-Leitlinie ADHS (AWMF 028-045), nach der Praxen derzeit diagnostizieren. Du kannst probeweise auf den Entwurf der neuen Leitlinie umschalten.'}</p></div>
      <div class="mode ll-mode" role="group" aria-label="Leitlinie wählen">
        <button class="${d ? '' : 'on'}" data-act="leitlinie" data-v="gueltig" aria-pressed="${!d}">Gültige Leitlinie</button>
        <button class="${d ? 'on' : ''}" data-act="leitlinie" data-v="entwurf2026" aria-pressed="${d}">Entwurf 2026</button>
      </div></section>`;
  }
  function setLeitlinie(v) {
    if (v !== 'gueltig' && v !== 'entwurf2026') return;
    if (state.ui.leitlinie === v) return;
    state.ui.leitlinie = v; save();
    const id = (location.hash || '').slice(1);
    if (MOD[id] && !onlyOk(MOD[id])) { location.hash = 'start'; } else { render(); }
    toast(v === 'entwurf2026'
      ? '<b>Leitlinien-Entwurf 2026 aktiv.</b> 3 zusätzliche Etappen und angepasste Auswertung. Deine bisherigen Antworten bleiben erhalten.'
      : '<b>Gültige Leitlinie aktiv.</b> Antworten aus den Entwurfs-Etappen bleiben gespeichert, fließen aber nicht in die Auswertung ein.');
  }

  function crisisBox(onlyIfNeeded) {
    if (onlyIfNeeded && !(Number(val('phq9', 'p9')) > 0)) return '<div id="crisis-slot"></div>';
    return `<div id="crisis-slot"><aside class="crisis" role="note"><strong>Wenn es dir gerade sehr schlecht geht</strong>
      <p>Du musst damit nicht allein bleiben. Die TelefonSeelsorge ist kostenlos und rund um die Uhr erreichbar: <b>0800 111 0 111</b> oder <b>0800 111 0 222</b>. Ärztlicher Bereitschaftsdienst: <b>116117</b>. In akuter Gefahr: <b>112</b> oder die nächste psychiatrische Klinik.</p></aside></div>`;
  }

  function viewDashboard() {
    const groups = [...new Set(mods().filter((m) => !['dashboard', 'ablauf', 'report'].includes(m.type)).map((m) => m.group))];
    const req = requiredMods();
    const reqDone = req.filter(complete).length;
    const allProg = mods().reduce((acc, m) => { const p = progress(m); acc.t += p.total; acc.d += p.done; return acc; }, { t: 0, d: 0 });
    const card = (m) => {
      const p = progress(m); const c = complete(m);
      const st = c ? '<span class="pill pill-ok">Fertig</span>' : p.done ? `<span class="pill pill-wip">${p.done}/${p.total}</span>` : '<span class="pill">Offen</span>';
      return `<a class="mcard ${c ? 'is-done' : ''}" href="#${m.id}"><span class="mt">${esc(m.title)}</span><span class="mm">${m.required ? 'Pflicht' : 'Empfohlen'} · ${restLabel(m, minutesLeft(m))}</span>${st}</a>`;
    };
    const nxt = resumeTarget();
    const restAll = mods().filter((m) => (m.required || m.recommended) && !complete(m)).reduce((t, m) => t + minutesLeft(m), 0);
    const restReq = requiredMods().filter((m) => !complete(m)).reduce((t, m) => t + minutesLeft(m), 0);
    const np = progress(nxt);
    const started = allProg.d > 0;
    return `<header class="hero"><div class="hero-top"><p class="eyebrow">Vorbereitung auf die Facharzt-Diagnostik</p><span class="hero-brand">made by <b>${BRAND}</b></span></div>
      <h1 class="hero-name">Kopf sortiert<span class="dot">.</span></h1>
      <p class="hero-tag">Dein ADHS-Lotse</p>
      <p class="intro">Fragebögen, Checklisten und Unterlagen für die ADHS-Diagnostik – in kleinen Etappen. Am Ende steht ein Bericht für deine Ärztin oder deinen Arzt.</p>
    </header>
    <section class="next-step" aria-labelledby="ns-h">
      <p class="eyebrow">${reqDone === req.length && nxt.type === 'report' ? 'Alles Wichtige ist erledigt' : started ? 'Hier geht es weiter' : 'Dein erster Schritt'}</p>
      <h2 id="ns-h">${esc(nxt.title)}</h2>
      <p class="ns-meta">${nxt.type === 'report' ? 'Einschätzung und Bericht ansehen' : `${np.done ? `${np.done} von ${np.total} beantwortet · ` : ''}${restLabel(nxt, minutesLeft(nxt))}`}</p>
      <a class="btn primary big" href="#${nxt.id}">${nxt.type === 'report' ? 'Zur Auswertung' : np.done ? 'Weitermachen' : 'Starten'} →</a>
      <p class="help">Du musst nicht alles auf einmal schaffen. Jede Antwort wird sofort gespeichert.</p>
    </section>
    ${llSwitch()}
    <div class="hero-stats">
      <div class="stat"><span class="sv">${reqDone} / ${req.length}</span><span class="sl">Pflicht-Etappen fertig</span><div class="sbar"><span style="width:${Math.round(reqDone / req.length * 100)}%"></span></div></div>
      <div class="stat"><span class="sv">${restReq ? `ca. ${restReq} Min.` : 'fertig'}</span><span class="sl">bis zur Auswertung</span></div>
      <div class="stat"><span class="sv">${restAll ? `ca. ${restAll} Min.` : 'fertig'}</span><span class="sl">für alles inklusive Empfehlungen</span></div>
    </div>
    <details class="all-mods" ${started ? '' : ''}><summary>Alle Etappen anzeigen (${mods().filter((m) => m.required || m.recommended).length})</summary>
    ${groups.map((g) => `<section class="mgroup"><h2>${esc(g)}</h2><div class="mgrid">${mods().filter((m) => m.group === g && !['dashboard', 'ablauf', 'report'].includes(m.type)).map(card).join('')}</div></section>`).join('')}
    <p><a href="#ablauf">Wie läuft die Diagnostik in Deutschland ab?</a></p></details>
    <section class="card two">
      <div><h2>So funktioniert’s</h2><ul class="plain">
        <li>Du kannst in beliebiger Reihenfolge arbeiten und jederzeit pausieren.</li>
        <li>Nimm dir für die Symptomchecklisten Zeit und notiere konkrete Beispiele.</li>
        <li>Gib die Fremdbeurteilungen deinen Bezugspersonen, ohne deine Antworten zu zeigen.</li>
        <li>Die Einschätzung erscheint, sobald alle Pflichtmodule vollständig sind.</li></ul></div>
      <div><h2>Deine Daten</h2><ul class="plain">
        <li>Alle Angaben bleiben ausschließlich in diesem Browser auf diesem Gerät.</li>
        <li>Es werden keine Daten an Server übertragen.</li>
        <li>Eine Sicherung legst du unter „Einstellungen → Speichern“ an.</li></ul>
        <div class="row"><button class="btn small" data-act="settings" data-tab="speichern">Speichern &amp; Sichern</button></div></div>
    </section>
    <p class="disclaimer">Diese App ersetzt keine Diagnose. Eine ADHS-Diagnose kann nur eine Fachärztin, ein Facharzt oder eine approbierte Psychotherapeutin bzw. ein approbierter Psychotherapeut nach ausführlicher Untersuchung stellen.</p>`;
  }

  /* ---------- Bericht ---------- */
  const lvlLabel = (v) => (v === undefined || v === '' ? '–' : ['0', '1', '2', '3'].includes(String(v)) ? ['–', 'leicht', 'deutlich', 'stark'][Number(v)] : v);
  function viewReport() {
    const r = compute();
    const missing = requiredMods().filter((m) => !complete(m));
    const ready = missing.length === 0;
    const rec = ready ? recommend(r) : null;
    let html = `<header class="mod-head"><p class="eyebrow">Ergebnis</p><h1>Auswertung &amp; Bericht</h1>
      <p class="intro">Oben steht die unverbindliche Gesamteinschätzung, danach die Tendenz jedes einzelnen Fragebogens. Darunter folgt der Bericht für deine Ärztin oder deinen Arzt mit allen Ergebnissen, deinen Beispielen und deiner Lebensgeschichte.</p></header>`;
    html += llSwitch();
    if (!ready) {
      html += `<section class="card gate"><h2>Noch ${missing.length} Pflichtmodul${missing.length > 1 ? 'e' : ''} offen</h2>
        <p>Die Einschätzung erscheint, sobald alle Pflichtmodule vollständig beantwortet sind. Erst dann sind die Ergebnisse untereinander vergleichbar.</p>
        <ul class="miss">${missing.map((m) => { const p = progress(m); return `<li><a href="#${m.id}">${esc(m.title)}</a><span>${p.done} von ${p.total}</span></li>`; }).join('')}</ul></section>`;
    } else {
      const L = LEVEL_TEXT[rec.level];
      html += `<section class="verdict lvl-${rec.level}" aria-live="polite">
        <div class="v-scale" role="img" aria-label="Einschätzung: ${esc(L.h)}"><span class="${rec.level === 'gering' ? 'on' : ''}">gering</span><span class="${rec.level === 'mittel' ? 'on' : ''}">teilweise</span><span class="${rec.level === 'hoch' ? 'on' : ''}">deutlich</span></div>
        <p class="eyebrow">Unverbindliche Einschätzung</p><h2>${esc(L.h)}</h2><p>${esc(L.d)}</p>
        ${rec.pres ? `<p><b>Muster deiner Angaben:</b> ${esc(rec.pres)}.${rec.icd11 ? ` Nach ICD-11 entspräche das ${esc(rec.icd11)}.` : ''}</p>` : ''}
        ${rec.draft ? '<p class="help">Ausgewertet nach dem Leitlinien-Entwurf 2026: Teilhabe zählt zur Beeinträchtigung (Kriterium D), bei untypischem Beschwerdebild wird eine Abklärung empfohlen.</p>' : ''}
        <details open><summary>Wie diese Einschätzung zustande kommt (${rec.score.toLocaleString('de-DE')} von ${rec.max.toLocaleString('de-DE')} Punkten)</summary>
          <ul class="pts">${rec.points.map((p) => `<li><span class="pp ${p.p > 0 ? 'plus' : p.p < 0 ? 'minus' : ''}">${p.p > 0 ? '+' : ''}${p.p.toLocaleString('de-DE')}</span>${esc(p.label)}</li>`).join('')}</ul>
          <p class="help">Die Stufe „deutlich“ setzt voraus, dass Kriterium A, Hinweise aus der Kindheit sowie die Kriterien C und D gleichzeitig erfüllt sind. Die Punkte dienen nur der Transparenz.</p></details>
        ${rec.notes.length ? `<div class="notes">${rec.notes.map((n) => `<p>${esc(n)}</p>`).join('')}</div>` : ''}
        <p class="disclaimer">Diese Einschätzung ist keine Diagnose und nicht validiert. Sie fasst nur deine eigenen Angaben nach den Diagnosekriterien zusammen. Viele Merkmale kommen auch bei Menschen ohne ADHS vor. Umgekehrt schließt ein niedriges Ergebnis ADHS nicht sicher aus.</p></section>`;
    }
    if (r.phq.item9 > 0) html += crisisBox(false);
    html += evalSection(r);

    // Werkzeuge
    html += `<section class="card tools no-print"><h2>Bericht</h2>
      <div class="row">
        <button class="btn primary" data-act="copy-report">Bericht als Text kopieren</button>
        ${FRAMED ? '' : '<button class="btn" data-act="print">Drucken / als PDF speichern</button>'}
      </div>
      <p class="help">Deine Angaben werden nur lokal in diesem Browser gespeichert. Sicherung, Laden und Löschen findest du unter <button class="linkish" data-act="settings" data-tab="speichern">Einstellungen → Speichern</button>.</p>
      <p class="help tool-msg" role="status"></p></section>`;

    html += `<article class="report" id="report">${reportHtml(r, rec)}</article>`;
    return html;
  }

  function reportHtml(r, rec) {
    const p = state.answers.person || {};
    const t = (v) => (filled(v) ? esc(Array.isArray(v) ? v.join(', ') : v) : '<span class="muted">–</span>');
    const row = (k, v) => `<tr><th scope="row">${esc(k)}</th><td>${v}</td></tr>`;
    const st = (done) => (done ? '' : ' <span class="muted">(unvollständig)</span>');
    const tg = (id) => { const e = evalModule(id, r); return e.done ? `<span class="rtag lvl-${e.level} k-${e.kind}">${esc(e.tag)}</span>` : '<span class="muted">–</span>'; };
    let h = `<header class="rep-head"><h2>Vorbereitungsbericht ADHS-Diagnostik (Erwachsene)</h2><p class="muted">Selbstauskunft, erstellt am ${new Date().toLocaleDateString('de-DE')} · Grundlage: ${isDraft() ? 'Leitlinien-Entwurf 2026 (Konsultationsfassung S3-Leitlinie ADHS, AWMF 028-045 KF, Stand 22.05.2026 – nicht final)' : 'S3-Leitlinie ADHS (AWMF 028-045), gültige Fassung'}</p></header>`;
    h += `<h3>1. Person und Anliegen</h3><div class="tbl-wrap"><table class="tbl kv"><tbody>
      ${row('Name', t(p.name))}${row('Geburtsjahr', t(p.geburt))}${row('Geschlecht', t(p.geschlecht))}${row('Versicherung', t(p.versicherung))}${row('Tätigkeit', t(p.taetigkeit))}${row('Hausarztpraxis', t(p.hausarzt))}
      ${row('Anlass', t(p.anlass))}${row('Auslöser des Verdachts', t(p.ausloeser))}${row('Hauptbeschwerden', t(p.beschwerden))}${row('Beschwerden seit', t(p.seit))}${row('Leidensdruck (0–10)', t(p.leidensdruck))}${row('Ziele', t(p.ziele))}
      ${row('Fremdauskunft Kindheit möglich', t(p.eltern))}${row('Fremdauskunft heute möglich', t(p.partner))}</tbody></table></div>`;

    h += `<h3>2. Ergebnisse der Fragebögen</h3><div class="tbl-wrap"><table class="tbl"><thead><tr><th>Bereich</th><th>Ergebnis</th><th>Orientierung</th><th>Einordnung</th></tr></thead><tbody>
      <tr><td>Screening (ASRS-Typ)${st(r.asrs.done)}</td><td>Teil A: ${r.asrs.partA}/6 auffällig · gesamt ${r.asrs.shaded}/18 auffällig · Summe ${r.asrs.sum}/72</td><td>Teil A ab 4 auffälligen Antworten positiv</td><td>${tg('asrs')}</td></tr>
      <tr><td>Symptomcheckliste heute${st(r.adult.done)}</td><td>Unaufmerksamkeit ${r.adult.ia}/9 · Hyperaktivität/Impulsivität ${r.adult.hi}/9</td><td>Erwachsene: ≥ 5 in einem Bereich (Stufe „deutlich“ oder „stark“)</td><td>${tg('dsm-aktuell')}</td></tr>
      <tr><td>Symptomcheckliste Kindheit${st(r.child.done)}</td><td>Unaufmerksamkeit ${r.child.ia}/9 · Hyperaktivität/Impulsivität ${r.child.hi}/9</td><td>Kinder: ≥ 6 in einem Bereich; Kriterium B: „mehrere“ vor 12 J.</td><td>${tg('dsm-kindheit')}</td></tr>
      <tr><td>Kindheitsskala (WURS-Typ)${st(r.wurs.done)}</td><td>${r.wurs.sum}/100</td><td>Orientierungswert ≥ 36 (aus WURS-K-Grenzwert umgerechnet, nicht validiert)</td><td>${tg('kindheit-skala')}</td></tr>
      <tr><td>Emotionen &amp; Organisation${st(r.emo.done)}</td><td>Mittelwert ${dec(r.emo.mean)}/3 · ${Object.entries(r.emo.groups).map(([g, v]) => `${esc(g)} ${dec(v)}`).join(' · ')}</td><td>Kein Grenzwert; ab 1,5 deutlich ausgeprägt</td><td>${tg('emotion')}</td></tr>
      <tr><td>Beeinträchtigung im Alltag${st(r.func.done)}</td><td>${r.func.impaired} Bereiche mit „oft“ oder häufiger: ${Object.entries(r.func.doms).filter(([, v]) => v >= 2).map(([d]) => esc(d)).join(', ') || 'keine'}</td><td>≥ 2 Bereiche spricht für Kriterium D</td><td>${tg('alltag')}</td></tr>
      <tr><td>Fremdbeurteilung heute${r.fremdA.done ? ` (${esc(val('fremd-aktuell', 'relation'))})` : ''}</td><td>${r.fremdA.done ? `Unaufmerksamkeit ${r.fremdA.ia}/9 · Hyperaktivität/Impulsivität ${r.fremdA.hi}/9` : '<span class="muted">nicht vorliegend</span>'}</td><td>≥ 5 in einem Bereich</td><td>${tg('fremd-aktuell')}</td></tr>
      <tr><td>Fremdbeurteilung Kindheit${r.fremdK.done ? ` (${esc(val('fremd-kindheit', 'relation'))})` : ''}</td><td>${r.fremdK.done ? `Unaufmerksamkeit ${r.fremdK.ia}/9 · Hyperaktivität/Impulsivität ${r.fremdK.hi}/9` : '<span class="muted">nicht vorliegend</span>'}</td><td>≥ 6 in einem Bereich</td><td>${tg('fremd-kindheit')}</td></tr>
      <tr><td>PHQ-9 (Depression)${st(r.phq.done)}</td><td>${r.phq.sum}/27 – ${r.phq.label}${r.phq.item9 > 0 ? ' · <b>Frage 9 positiv</b>' : ''}</td><td>5 / 10 / 15 / 20 = leicht / mittelgradig / mittelschwer / schwer</td><td>${tg('phq9')}</td></tr>
      <tr><td>GAD-7 (Angst)${st(r.gad.done)}</td><td>${r.gad.sum}/21 – ${r.gad.label}</td><td>5 / 10 / 15 = leicht / mittelgradig / schwer</td><td>${tg('gad7')}</td></tr>
      ${isDraft() ? `<tr><td>Teilhabe (Entwurf 2026)${st(r.teil.done)}</td><td>${r.teil.impaired} von 4 Lebensbereichen deutlich eingeschränkt${r.teil.impaired ? ': ' + Object.entries(r.teil.doms).filter(([, v]) => v >= 2).map(([dd]) => esc(dd)).join(', ') : ''}</td><td>≥ 2 Bereiche: relevante Einschränkung der Teilhabe</td><td>${tg('teilhabe')}</td></tr>
      <tr><td>WHO-5 Wohlbefinden (Entwurf 2026)${st(r.who5.done)}</td><td>${r.who5.index}/100 (Rohwert ${r.who5.raw}/25)</td><td>≤ 50 vermindert, ≤ 28 deutlich vermindert</td><td>${tg('wohlbefinden')}</td></tr>
      <tr><td>Dimensionale Ausprägung heute</td><td>${r.dim} % der möglichen Symptomstärke</td><td>Ergänzend zur Symptomzählung (Entwurf 2026)</td><td><span class="muted">–</span></td></tr>` : ''}
      <tr><td>AUDIT-C (Alkohol)</td><td>${r.audit.sum}/12</td><td>Auffällig ab ${r.audit.cut} (S3-Leitlinie Alkohol: Frauen ≥ 4, Männer ≥ 5)</td><td>${r.audit.pos ? '<b>auffällig</b>' : 'unauffällig'}</td></tr>
    </tbody></table></div>`;

    h += `<h3>3. Zusatzkriterien</h3><div class="tbl-wrap"><table class="tbl kv"><tbody>
      ${row('B – Beginn mehrerer Merkmale', t(r.crit.beginn))}${row('Dauer ≥ 6 Monate', t(r.crit.dauer))}${row('C – Betroffene Bereiche', t(r.crit.bereiche))}${row('D – Beeinträchtigung insgesamt', t(r.crit.beeintr))}${row('E – Nur in bestimmten Phasen?', t(r.crit.phasen))}</tbody></table></div>`;

    // Symptomtabelle
    const ex = (mid, id) => filled(val(mid, id + '_ex')) ? `<div class="exq">${esc(val(mid, id + '_ex'))}</div>` : '';
    const cell = (mid, id) => { const v = val(mid, id); const n = Number(v); return `<td class="lv lv${filled(v) ? n : 'x'}">${filled(v) ? lvlLabel(n) : '–'}</td>`; };
    h += `<h3>4. Die 18 Symptomkriterien im Vergleich</h3><p class="muted small">Stufen: leicht · deutlich · stark. „Deutlich“ und „stark“ zählen als erfülltes Kriterium.</p>
      <div class="tbl-wrap"><table class="tbl sym"><thead><tr><th>Kriterium</th><th>Heute selbst</th><th>Kindheit selbst</th><th>Heute fremd</th><th>Kindheit fremd</th></tr></thead><tbody>
      ${DSM_ITEMS.map((it) => `<tr><td><b>${it.code}</b> ${esc(DSM_SHORT[it.id][0])}${ex('dsm-aktuell', it.id) ? `<div class="exl">Heute:</div>${ex('dsm-aktuell', it.id)}` : ''}${ex('dsm-kindheit', it.id) ? `<div class="exl">Kindheit:</div>${ex('dsm-kindheit', it.id)}` : ''}${ex('fremd-aktuell', it.id) ? `<div class="exl">Fremd heute:</div>${ex('fremd-aktuell', it.id)}` : ''}${ex('fremd-kindheit', it.id) ? `<div class="exl">Fremd Kindheit:</div>${ex('fremd-kindheit', it.id)}` : ''}</td>${cell('dsm-aktuell', it.id)}${cell('dsm-kindheit', it.id)}${cell('fremd-aktuell', it.id)}${cell('fremd-kindheit', it.id)}</tr>`).join('')}
      </tbody></table></div>`;
    ['fremd-aktuell', 'fremd-kindheit'].forEach((mid) => { if (filled(val(mid, 'kommentar'))) h += `<p><b>Anmerkung ${mid === 'fremd-aktuell' ? 'Fremdbeurteilung heute' : 'Fremdbeurteilung Kindheit'}:</b> ${esc(val(mid, 'kommentar'))}</p>`; });

    h += `<h3>5. Hinweise für die Abgrenzung</h3>`;
    h += r.flags.length ? `<ul class="flags">${r.flags.map((f) => `<li class="fl-${f.lvl}"><b>${esc(f.t)}</b><span>${esc(f.d)}</span></li>`).join('')}</ul>` : '<p>Keine Hinweise aus den Abgrenzungsfragen.</p>';
    const d = state.answers.differenzial || {};
    const dm = MOD.differenzial;
    const yesList = dm.sections.flatMap((s) => s.fields.filter((f) => f.type === 'yn' && d[f.id] && d[f.id] !== 'nein').map((f) => `${f.label} – <b>${esc(d[f.id])}</b>`));
    if (yesList.length) h += `<details class="rep-det"><summary>Alle Antworten „Ja“ oder „Unsicher“ (${yesList.length})</summary><ul class="plain">${yesList.map((x) => `<li>${x}</li>`).join('')}</ul></details>`;
    if (isDraft()) {
      const sw = state.answers.stoffwechsel || {};
      const swList = MOD.stoffwechsel.sections.flatMap((sec) => sec.fields.filter((f) => filled(sw[f.id]) && !['nein', 'Nein', 'Nicht zutreffend'].includes(sw[f.id])).map((f) => `${f.label} – <b>${esc(sw[f.id])}</b>`));
      if (swList.length) h += `<details class="rep-det"><summary>Ernährung, Körper &amp; Lebensphase (Entwurf 2026): auffällige Antworten (${swList.length})</summary><ul class="plain">${swList.map((x) => `<li>${x}</li>`).join('')}</ul></details>`;
    }
    h += `<p class="small">Substanzen: Cannabis ${t(d.can)} · andere Drogen ${t(d.drog)} · Nikotin ${t(d.nik)} · Kaffee/Energydrinks pro Tag ${t(d.koff)}</p>`;

    // Anamnese
    h += '<h3>6. Lebensgeschichte und Gesundheit</h3>';
    MOD.anamnese.sections.forEach((s) => { h += `<h4>${esc(s.title)}</h4><div class="tbl-wrap"><table class="tbl kv"><tbody>${s.fields.map((f) => row(f.rl || f.label, t(val('anamnese', f.id)))).join('')}</tbody></table></div>`; });

    // Unterlagen
    const ul = MOD.unterlagen.groups.flatMap((g) => g.items.map((it) => ({ t: it.text, s: val('unterlagen', it.id) || 'offen' })));
    h += `<h3>7. Unterlagen</h3><div class="tbl-wrap"><table class="tbl"><tbody>${ul.map((u) => `<tr><td>${esc(u.t)}</td><td class="nowrap">${esc(u.s)}</td></tr>`).join('')}</tbody></table></div>`;

    // Fragen
    const q = state.answers.arztfragen || {};
    const qs = [...(q.q_diag || []), ...(isDraft() ? (q.q_2026 || []) : []), ...(q.q_beh || []), ...(q.q_folge || [])];
    h += `<h3>8. Fragen für den Termin</h3>${qs.length || filled(q.q_eigen) ? `<ul class="plain">${qs.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>${filled(q.q_eigen) ? `<p>${esc(q.q_eigen)}</p>` : ''}` : '<p class="muted">Keine Fragen ausgewählt.</p>'}`;
    if (rec) h += `<h3>9. Unverbindliche Einschätzung aus der Selbstauskunft</h3><p>${esc(LEVEL_TEXT[rec.level].h)}${rec.pres ? ` – ${esc(rec.pres)}` : ''}.</p>${rec.icd11 ? `<p class="small">Erscheinungsbild nach ICD-11: ${esc(rec.icd11)}. Die Kodierung legt allein die Ärztin oder der Arzt fest; abgerechnet wird in Deutschland bislang nach ICD-10-GM.</p>` : ''}`;
    h += `<p class="disclaimer">Selbstauskunft zur Vorbereitung. Die Fragebögen dieser App sind eigene Formulierungen in Anlehnung an DSM-5 und etablierte Instrumente (ASRS, WURS-K, DIVA-5, WRI, WFIRS) und ersetzen diese nicht. PHQ-9, GAD-7 und AUDIT-C entsprechen den frei verwendbaren Originalen.</p>`;
    h += `<h3>Quellen</h3><ul class="plain src">${(isDraft() ? SOURCES_2026.concat(SOURCES) : SOURCES).map((s) => `<li>${esc(s.t)}: <a href="${s.u}" target="_blank" rel="noopener">${esc(s.u)}</a></li>`).join('')}</ul>`;
    h += `<p class="rep-credit">Erstellt mit „Kopf sortiert. Dein ADHS-Lotse“ · made by ${BRAND}</p>`;
    return h;
  }

  /* Klartext-Bericht für die Zwischenablage */
  function reportText() {
    const tmp = document.createElement('div');
    const r = compute(); const rec = allRequiredDone() ? recommend(r) : null;
    tmp.innerHTML = reportHtml(r, rec);
    tmp.querySelectorAll('tr').forEach((tr) => { tr.insertAdjacentText('beforeend', '\n'); tr.querySelectorAll('th,td').forEach((c, i) => { if (i) c.insertAdjacentText('afterbegin', ' | '); }); });
    tmp.querySelectorAll('h2,h3,h4').forEach((x) => { x.insertAdjacentText('afterbegin', '\n\n' + (x.tagName === 'H3' ? '## ' : x.tagName === 'H4' ? '### ' : '# ')); x.insertAdjacentText('beforeend', '\n'); });
    tmp.querySelectorAll('li,p,.exq,.exl').forEach((x) => { x.insertAdjacentText('afterbegin', x.tagName === 'LI' ? '\n- ' : '\n'); });
    return tmp.textContent.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  }

  /* ---------- Navigation ---------- */
  function navHtml(current) {
    const groups = [...new Set(mods().map((m) => m.group))];
    return groups.map((g) => `<div class="ngroup"><p class="nlabel">${esc(g)}</p>${mods().filter((m) => m.group === g).map((m) => {
      const p = progress(m); const c = complete(m);
      const badge = m.type === 'report' ? (allRequiredDone() ? '<span class="dot ok" aria-label="bereit"></span>' : '') : p.total ? `<span class="nb ${c ? 'ok' : p.done ? 'wip' : ''}" data-nb="${m.id}">${c ? '✓' : p.done + '/' + p.total}</span>` : '';
      return `<a href="#${m.id}" class="nlink ${m.id === current ? 'active' : ''}" ${m.id === current ? 'aria-current="page"' : ''}><span>${esc(m.title)}</span>${badge}</a>`;
    }).join('')}</div>`).join('');
  }
  const BRAND = 'BLsolutions';
  function footerHtml() {
    return `<footer class="site-foot"><span class="foot-app">Kopf sortiert.</span><span class="foot-sep" aria-hidden="true">·</span><span>Dein ADHS-Lotse</span><span class="foot-sep" aria-hidden="true">·</span><span class="foot-brand">made by <b>${BRAND}</b></span></footer>`;
  }
  function current() { const h = (location.hash || '').slice(1); return MOD[h] && onlyOk(MOD[h]) ? h : 'start'; }
  function render() {
    const id = current(); const m = MOD[id];
    $('#nav').innerHTML = navHtml(id);
    const views = { dashboard: viewDashboard, ablauf: () => viewAblauf(m), form: () => viewForm(m), scale: () => viewScale(m), dsm: () => viewDsm(m), fremd: () => viewFremd(m), checklist: () => viewChecklist(m), report: viewReport };
    $('#main').innerHTML = (isFocus(m) ? viewFocus(m) : views[m.type]()) + footerHtml();
    $('#mobile-title').textContent = m.title;
    closeNav(false);
    if (m.required || m.recommended) { state.last = id; save(); }
    doneBefore[id] = complete(m);
    applyUi();
    updateTopProgress();
  }
  const doneBefore = {};
  function applyUi() {
    const r = document.documentElement;
    r.dataset.text = state.ui.text;
    document.body.classList.toggle('calm', !!state.ui.calm);
    const llp = $('#ll-pill'); if (llp) llp.hidden = !isDraft();
    const p = $('#settings'); if (!p) return;
    p.querySelectorAll('[data-ui]').forEach((el) => {
      const k = el.dataset.ui;
      if (el.type === 'checkbox') el.checked = !!state.ui[k];
      else if (el.type === 'radio') el.checked = state.ui[k] === el.value;
    });
  }
  function toast(html, ms = 6000) {
    const t = $('#toast'); if (!t) return;
    t.innerHTML = `<div class="toast-in"><span>${html}</span><button class="icon-btn" data-act="toast-x" aria-label="Hinweis schließen">✕</button></div>`;
    t.hidden = false;
    clearTimeout(toast.tm); if (ms) toast.tm = setTimeout(() => { t.hidden = true; }, ms);
  }
  function updateTopProgress() {
    const req = requiredMods(); const done = req.filter(complete).length;
    $('#top-prog').style.width = Math.round((done / req.length) * 100) + '%';
    $('#top-prog-txt').textContent = `${done}/${req.length} Pflichtmodule`;
  }
  function refreshProgress(mid) {
    const m = MOD[mid]; const p = progress(m); const c = complete(m);
    const pb = document.querySelector(`[data-prog="${mid}"]`);
    if (pb) { pb.querySelector('.bar span').style.width = Math.round((p.done / p.total) * 100) + '%'; pb.querySelector('.ptxt').textContent = `${p.done} von ${p.total} beantwortet`; }
    const nb = document.querySelector(`[data-nb="${mid}"]`);
    if (nb) { nb.textContent = c ? '✓' : `${p.done}/${p.total}`; nb.className = `nb ${c ? 'ok' : p.done ? 'wip' : ''}`; }
    const rp = document.querySelector(`[data-rest="${mid}"]`); if (rp) rp.textContent = restLabel(m, minutesLeft(m));
    // Fokus-Ansicht: Punkte und Weiter-Knopf aktualisieren, ohne die Eingabe zu stören
    const f = $('#focus');
    if (f && f.dataset.mod === mid) {
      const steps = stepsOf(m); const i = posOf(m);
      f.querySelectorAll('.f-dots span').forEach((d, k) => { d.className = k === i ? 'cur' : stepDone(m, steps[k]) ? 'ok' : ''; });
      const nb2 = f.querySelector('[data-act="f-next"]');
      if (nb2 && steps[i]) { const ok = stepDone(m, steps[i]); nb2.classList.toggle('primary', ok); nb2.textContent = ok ? 'Weiter →' : 'Später beantworten →'; }
    }
    if (c && !doneBefore[mid]) {
      const nxt = nextModule(mid);
      if (!isFocus(m)) toast(`<b>Geschafft: ${esc(m.title)}</b>${nxt ? ` · Als Nächstes: <a href="#${nxt.id}">${esc(nxt.title)}</a>` : ''}`);
    }
    const slot = $('#result-slot');
    if (slot && slot.dataset.mod === mid) slot.innerHTML = c ? resultInner(m) : '';
    doneBefore[mid] = c;
    updateTopProgress();
  }

  /* ---------- Eingaben ---------- */
  function onInput(e) {
    const el = e.target;
    if (el.dataset.ui) {
      if (e.type !== 'change') return;
      const k = el.dataset.ui;
      if (k === 'leitlinie') { setLeitlinie(el.value); applyUi(); return; }
      state.ui[k] = el.type === 'checkbox' ? el.checked : el.value; save();
      if (k === 'speak') render(); else applyUi();
      return;
    }
    if (el.dataset.ablauf) { state.ablauf[el.dataset.ablauf] = el.checked; el.closest('.step').classList.toggle('is-done', el.checked); save(); return; }
    if (el.dataset.px !== undefined) { state.praxen[Number(el.dataset.px)][el.dataset.pk] = el.value; save(); return; }
    const mid = el.dataset.mod, key = el.dataset.key; if (!mid || !key) return;
    const a = A(mid);
    if (el.dataset.kind === 'checks') {
      const set = new Set(a[key] || []);
      el.checked ? set.add(el.value) : set.delete(el.value);
      // „Nichts davon“/„Keine“-Optionen schließen andere aus
      const excl = ['Nichts davon', 'Keinem Bereich', 'Niemand bekannt', 'Keine bekannt'];
      if (el.checked && excl.includes(el.value)) { set.clear(); set.add(el.value); }
      else if (el.checked) excl.forEach((x) => set.delete(x));
      a[key] = [...set];
      el.closest('.checks').querySelectorAll('input').forEach((c) => { c.checked = set.has(c.value); });
    } else if (el.type === 'radio') {
      a[key] = isNaN(Number(el.value)) ? el.value : Number(el.value);
      const fs = el.closest('.item'); if (fs) fs.classList.add('is-done');
      if (mid === 'phq9' && key === 'p9') { const slot = $('#crisis-slot'); if (slot) slot.outerHTML = crisisBox(true); }
      if (e.type === 'change' && fs) autoAdvance(fs);
      const m = MOD[mid];
      if (el.closest('.f-opts') && isFocus(m) && state.ui.autoNext && !hasExample(m)) {
        const at = posOf(m);
        clearTimeout(onInput.tm);
        onInput.tm = setTimeout(() => { if (posOf(m) === at && current() === mid) goStep(m, at + 1); }, reduceMotion() ? 120 : 320);
      }
    } else if (el.type === 'range') {
      a[key] = Number(el.value); el.dataset.touched = '1'; const o = el.parentElement.querySelector('output'); if (o) o.textContent = el.value;
    } else {
      a[key] = el.value;
    }
    save(); refreshProgress(mid);
  }
  function autoAdvance(fs) {
    // nächste unbeantwortete Frage sanft in den Blick holen
    let n = fs.nextElementSibling;
    while (n && !(n.classList && n.classList.contains('item'))) n = n.nextElementSibling;
    if (n && !n.classList.contains('is-done')) {
      const r = n.getBoundingClientRect();
      if (r.top > window.innerHeight * 0.75) n.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'center' });
    }
  }

  function msg(t) { document.querySelectorAll('.tool-msg').forEach((m) => { m.textContent = t; }); }
  async function copy(text, okMsg) {
    try { await navigator.clipboard.writeText(text); msg(okMsg); }
    catch (e) {
      openSettings('speichern');
      const ta = $('#imp-text'); if (ta) { ta.closest('details').open = true; ta.value = text; ta.focus(); ta.select(); }
      msg('Kopieren wurde blockiert. Der Text ist unten markiert – bitte mit Strg+C bzw. „Kopieren“ übernehmen.');
    }
  }
  function importData(obj) {
    if (!obj || typeof obj !== 'object' || !obj.answers) throw new Error('Kein gültiger Datensatz');
    state = Object.assign(blank(state.ui), obj, { ui: Object.assign({}, UI_DEFAULT, obj.ui || state.ui) }); save(); render(); msg('Daten geladen.');
  }


  /* ---------- Verschlüsselte Sicherung (Web Crypto: PBKDF2-SHA-256 + AES-256-GCM) ---------- */
  const BACKUP_FORMAT = 'kopf-sortiert-sicherung';
  const KDF_ITER = 600000;
  const b64enc = (buf) => { const b = new Uint8Array(buf); let str = ''; for (let i = 0; i < b.length; i += 0x8000) str += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000)); return btoa(str); };
  const b64dec = (str) => Uint8Array.from(atob(str), (c) => c.charCodeAt(0));
  const cryptoOk = () => !!(window.crypto && crypto.subtle && window.isSecureContext !== false);
  async function deriveKey(pw, salt, iterations) {
    const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }
  async function encryptBackup(obj, pw) {
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const key = await deriveKey(pw, salt, KDF_ITER);
    const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(obj)));
    return JSON.stringify({
      format: BACKUP_FORMAT, v: 1, hinweis: 'Verschlüsselte Sicherung von „Kopf sortiert.“ – nur mit Passwort in der App lesbar.',
      kdf: { name: 'PBKDF2', hash: 'SHA-256', iterations: KDF_ITER, salt: b64enc(salt) },
      cipher: { name: 'AES-GCM', iv: b64enc(iv) }, data: b64enc(ct)
    });
  }
  async function decryptBackup(o, pw) {
    const it = Number(o.kdf && o.kdf.iterations);
    if (!o.kdf || !o.cipher || !o.data || !(it >= 10000 && it <= 5000000)) throw new Error('format');
    const key = await deriveKey(pw, b64dec(o.kdf.salt), it);
    let pt;
    try { pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64dec(o.cipher.iv) }, key, b64dec(o.data)); }
    catch (e) { throw new Error('passwort'); }
    return JSON.parse(new TextDecoder().decode(pt));
  }
  // Download: in der Online-Version über die Download-Freigabe des Viewers, sonst über einen normalen Datei-Link
  let dlApi = null;
  (async () => { try { if (window.claude && window.claude.use) dlApi = await window.claude.use('downloads'); } catch (e) { dlApi = null; } })();
  const backup = { text: null, url: null, name: null };
  function resetBackup() {
    if (backup.url) URL.revokeObjectURL(backup.url);
    backup.text = backup.url = backup.name = null;
    const r = $('#bk-ready'); if (r) r.hidden = true;
  }
  async function createBackup() {
    const pw = $('#bk-pw').value, pw2 = $('#bk-pw2').value;
    if (!cryptoOk()) { msg('Verschlüsselung ist in diesem Browser nicht verfügbar. Bitte öffne die App über https (z. B. die Online-Version) in einem aktuellen Browser.'); return; }
    if (pw.length < 8) { msg('Bitte wähle ein Passwort mit mindestens 8 Zeichen.'); $('#bk-pw').focus(); return; }
    if (pw !== pw2) { msg('Die beiden Passwörter stimmen nicht überein.'); $('#bk-pw2').focus(); return; }
    resetBackup();
    const btn = $('#bk-create'); btn.disabled = true; btn.textContent = 'Verschlüssele …'; msg('');
    try {
      backup.text = await encryptBackup(state, pw);
      backup.name = `kopf-sortiert-sicherung-${new Date().toISOString().slice(0, 10)}.json`;
      backup.url = URL.createObjectURL(new Blob([backup.text], { type: 'application/json' }));
      const a = $('#bk-file'); a.href = backup.url; a.setAttribute('download', backup.name);
      $('#bk-pw').value = ''; $('#bk-pw2').value = '';
      const ready = $('#bk-ready'); ready.hidden = false;
      if (FRAMED && !dlApi) { a.hidden = true; $('#bk-hint').textContent = 'Herunterladen ist in dieser Ansicht nicht möglich. Kopiere den Code und speichere ihn z. B. in einer Notiz – er ist ebenfalls verschlüsselt.'; }
      else a.hidden = false;
      a.focus({ preventScroll: true });
    } catch (e) { msg('Die Sicherung konnte nicht erstellt werden.'); }
    finally { btn.disabled = false; btn.textContent = 'Sicherung verschlüsseln'; }
  }
  function downloadBackup(e) {
    if (!backup.text) { e.preventDefault(); return; }
    if (dlApi) {
      e.preventDefault();
      dlApi.save({ filename: backup.name, data: backup.text }).then(
        () => msg('Sicherung gespeichert. Bewahre die Datei und dein Passwort getrennt voneinander auf.'),
        (err) => {
          const c = err && err.code;
          if (c === 'declined') msg('Speichern abgebrochen.');
          else if (c === 'rate_limited') msg('Bitte einen Moment warten und dann erneut tippen.');
          else if (c === 'host_unavailable') msg('Diese App kann keine Dateien speichern. Öffne die Seite im Browser oder kopiere den Code.');
          else msg('Herunterladen ist hier nicht möglich. Kopiere stattdessen den Code.');
        });
      return;
    }
    if (FRAMED) { e.preventDefault(); msg('Herunterladen ist in dieser Ansicht nicht möglich. Kopiere stattdessen den Code.'); return; }
    msg('Download gestartet. Bewahre die Datei und dein Passwort getrennt voneinander auf.');
  }
  let importRaw = null;
  async function importBackup() {
    const raw = importRaw || $('#imp-text').value.trim();
    if (!raw) { msg('Bitte wähle eine Datei aus oder füge den Code ein.'); return; }
    let o;
    try { o = JSON.parse(raw); } catch (e) { msg('Die Sicherung konnte nicht gelesen werden. Bitte den vollständigen Code bzw. die richtige Datei verwenden.'); return; }
    if (o && o.format === BACKUP_FORMAT) {
      const pw = $('#imp-pw').value;
      if (!pw) { msg('Diese Sicherung ist verschlüsselt. Bitte gib das Passwort ein.'); $('#imp-pw').focus(); return; }
      if (!cryptoOk()) { msg('Entschlüsseln ist in diesem Browser nicht verfügbar.'); return; }
      const btn = $('#imp-btn'); btn.disabled = true; btn.textContent = 'Entschlüssele …';
      try {
        const data = await decryptBackup(o, pw);
        importData(data); $('#imp-pw').value = ''; $('#imp-text').value = ''; importRaw = null; $('#imp-file').value = '';
        msg('Sicherung entschlüsselt und geladen.');
      } catch (e) {
        msg(e.message === 'passwort' ? 'Das Passwort ist falsch oder die Datei wurde verändert.' : 'Die Sicherung ist unvollständig oder beschädigt.');
      } finally { btn.disabled = false; btn.textContent = 'Sicherung laden'; }
      return;
    }
    if (o && o.answers) { try { importData(o); importRaw = null; msg('Ältere, unverschlüsselte Sicherung geladen. Lege am besten gleich eine neue, verschlüsselte Sicherung an.'); } catch (e) { msg('Die Sicherung ist ungültig.'); } return; }
    msg('Das ist keine Sicherung von „Kopf sortiert.“.');
  }

  function onClick(e) {
    const b = e.target.closest('[data-act]'); if (!b) return;
    const act = b.dataset.act;
    if (act === 'px-add') { state.praxen.push({ name: '', datum: new Date().toISOString().slice(0, 10), status: 'angefragt', notiz: '' }); save(); render(); }
    if (act === 'px-del') { state.praxen.splice(Number(b.dataset.i), 1); save(); render(); }
    if (act === 'copy-report') copy(reportText(), 'Bericht kopiert. Du kannst ihn z. B. in eine E-Mail oder ein Dokument einfügen.');
    if (act === 'bk-create') createBackup();
    if (act === 'bk-download') downloadBackup(e);
    if (act === 'bk-copy' && backup.text) copy(backup.text, 'Verschlüsselter Code kopiert. Ohne dein Passwort ist er nicht lesbar.');
    if (act === 'import') importBackup();
    if (act === 'print') window.print();
    if (act === 'reset-ask') {
      const slot = $('#reset-confirm');
      if (slot) slot.innerHTML = 'Wirklich alles löschen? <button class="btn small danger" data-act="reset">Ja, löschen</button> <button class="btn small ghost" data-act="reset-no">Abbrechen</button>';
      else { state = blank(state.ui); save(); render(); }
    }
    if (act === 'reset-no') $('#reset-confirm').innerHTML = '';
    if (act === 'reset') { state = blank(state.ui); try { localStorage.removeItem(STORE_KEY); } catch (err) { /* */ } render(); showSaveStatus(); msg('Alle Angaben wurden gelöscht.'); }
    if (act === 'menu') { if (document.body.classList.contains('nav-open')) closeNav(true); else openNav(); }
    if (act === 'close-menus') { closeNav(true); closeSettings(); }
    const m = MOD[current()];
    if (act === 'mode') { state.ui.mode = b.dataset.v; save(); render(); const f = $('#focus') || $('.items'); if (f && b.dataset.v === 'liste') window.scrollTo(0, 0); }
    if (act === 'f-prev') goStep(m, posOf(m) - 1);
    if (act === 'f-next') goStep(m, posOf(m) + 1);
    if (act === 'f-open') goStep(m, firstOpen(m));
    if (act === 'speak') speak();
    if (act === 'toast-x') $('#toast').hidden = true;
    if (act === 'settings') { const p = $('#settings'); if (!p.hidden && !b.dataset.tab) closeSettings(); else openSettings(b.dataset.tab); }
    if (act === 'settings-close') closeSettings();
    if (act === 'leitlinie') setLeitlinie(b.dataset.v);
    if (act === 'tab') showTab(b.dataset.tab, true);
    if (act === 'resume') { const t = resumeTarget(); location.hash = t.id; }
  }
  /* Menüs: Auf dem Handy öffnen sie oben auf der Seite und scrollen mit der Seite
     (keine eigene Scrollfläche, kein 100vh) – das vermeidet die iOS-Safari-Probleme. */
  const isSmall = () => matchMedia('(max-width: 860px)').matches;
  let menuScrollY = null;
  function menuOpened() {
    if (menuScrollY === null && isSmall()) { menuScrollY = window.scrollY; window.scrollTo(0, 0); }
    syncBackdrop();
  }
  function menuClosed(restore) {
    if (document.body.classList.contains('nav-open') || !$('#settings').hidden) { syncBackdrop(); return; }
    if (restore && menuScrollY !== null) window.scrollTo(0, menuScrollY);
    menuScrollY = null; syncBackdrop();
  }
  function syncBackdrop() {
    const open = document.body.classList.contains('nav-open') || !$('#settings').hidden;
    $('#backdrop').hidden = !open;
    document.body.classList.toggle('menu-open', open);
  }
  function openNav() {
    if (!$('#settings').hidden) closeSettings(false);
    document.body.classList.add('nav-open'); $('.menu-btn').setAttribute('aria-expanded', 'true');
    menuOpened();
    const a = $('#nav .nlink.active') || $('#nav .nlink'); if (a) a.focus({ preventScroll: true });
  }
  function closeNav(restore) {
    if (!document.body.classList.contains('nav-open')) return;
    document.body.classList.remove('nav-open'); $('.menu-btn').setAttribute('aria-expanded', 'false');
    menuClosed(restore);
  }
  function openSettings(tab) {
    closeNav(false);
    const p = $('#settings'); p.hidden = false; $('.set-btn').setAttribute('aria-expanded', 'true');
    menuOpened();
    resetBackup(); applyUi(); showSaveStatus(); showTab(tab || openSettings.last || 'ansicht', !isSmall());
  }
  function closeSettings(restore = true) {
    const p = $('#settings'); if (p.hidden) return;
    p.hidden = true; $('.set-btn').setAttribute('aria-expanded', 'false');
    menuClosed(restore);
    if (restore) $('.set-btn').focus({ preventScroll: true });
  }
  function showTab(tab, focus) {
    openSettings.last = tab;
    document.querySelectorAll('#settings [role="tab"]').forEach((t) => { const on = t.dataset.tab === tab; t.setAttribute('aria-selected', String(on)); t.tabIndex = on ? 0 : -1; if (on && focus) t.focus(); });
    document.querySelectorAll('#settings [role="tabpanel"]').forEach((pn) => { pn.hidden = pn.id !== 'pane-' + tab; });
  }
  function speak() {
    try {
      const f = $('#focus'); if (!f) return;
      const q = f.querySelector('.f-q'); if (!q) return;
      const opts = [...f.querySelectorAll('.f-opt span')].map((x) => x.textContent.replace(/^\d/, '')).join(', ');
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance((f.querySelector('.f-lead') ? f.querySelector('.f-lead').textContent + ' ' : '') + q.textContent + (opts ? '. Antworten: ' + opts : ''));
      u.lang = 'de-DE'; u.rate = 0.95; speechSynthesis.speak(u);
    } catch (e) { /* Sprachausgabe nicht verfügbar */ }
  }
  function resumeTarget() {
    const last = state.last && MOD[state.last];
    if (last && !complete(last)) return last;
    return requiredMods().find((x) => !complete(x)) || mods().find((x) => x.recommended && !complete(x)) || MOD.auswertung;
  }
  function onKey(e) {
    const f = $('#focus'); if (!f || e.altKey || e.ctrlKey || e.metaKey) return;
    const t = e.target; if (t.matches && t.matches('textarea, input[type="text"], input[type="number"], input[type="date"], select')) return;
    const m = MOD[f.dataset.mod];
    if (/^[1-9]$/.test(e.key)) {
      const ins = f.querySelectorAll('.f-opt input'); const el = ins[Number(e.key) - 1];
      if (el) { el.checked = true; el.dispatchEvent(new Event('change', { bubbles: true })); el.focus({ preventScroll: true }); e.preventDefault(); }
    } else if (e.key === 'ArrowRight' && !t.matches('input[type="radio"]')) { goStep(m, posOf(m) + 1); e.preventDefault(); }
    else if (e.key === 'ArrowLeft' && !t.matches('input[type="radio"]')) { goStep(m, posOf(m) - 1); e.preventDefault(); }
    else if (e.key === 'Enter' && t.matches('input[type="radio"]')) { goStep(m, posOf(m) + 1); e.preventDefault(); }
  }

  /* ---------- Start ---------- */
  load();
  document.addEventListener('change', onInput);
  document.addEventListener('input', (e) => { if (['text', 'number', 'textarea', 'range', 'date'].includes(e.target.type) || e.target.tagName === 'TEXTAREA') onInput(e); });
  document.addEventListener('click', onClick);
  document.addEventListener('change', (e) => {
    if (e.target.id !== 'imp-file' || !e.target.files[0]) return;
    const f = e.target.files[0]; const fr = new FileReader();
    fr.onload = () => {
      importRaw = String(fr.result);
      let enc = false; try { enc = JSON.parse(importRaw).format === BACKUP_FORMAT; } catch (err) { /* wird beim Laden gemeldet */ }
      msg(`Datei „${f.name}“ ausgewählt.${enc ? ' Sie ist verschlüsselt – gib das Passwort ein und tippe auf „Sicherung laden“.' : ' Tippe auf „Sicherung laden“.'}`);
      if (enc) $('#imp-pw').focus();
    };
    fr.onerror = () => msg('Die Datei konnte nicht gelesen werden.');
    fr.readAsText(f);
  });
  document.addEventListener('keydown', onKey);
  window.addEventListener('pagehide', () => { try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) { /* */ } });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { closeSettings(); closeNav(true); }
    if ((e.key === 'ArrowRight' || e.key === 'ArrowLeft') && e.target.matches('#settings [role="tab"]')) { showTab(e.target.dataset.tab === 'ansicht' ? 'speichern' : 'ansicht', true); e.preventDefault(); }
  });
  document.addEventListener('click', (e) => { const p = $('#settings'); if (p && !p.hidden && !e.target.closest('#settings, [data-act="settings"]')) closeSettings(); });
  document.addEventListener('click', (e) => { const l = e.target.closest('#nav a'); if (l && l.getAttribute('href') === (location.hash || '#start')) closeNav(false); });
  document.addEventListener('change', (e) => { if (e.target.id === 'bk-show') ['#bk-pw', '#bk-pw2'].forEach((q) => { $(q).type = e.target.checked ? 'text' : 'password'; }); });
  document.addEventListener('input', (e) => { if (e.target.id === 'imp-text') importRaw = null; if (e.target.id === 'bk-pw' || e.target.id === 'bk-pw2') resetBackup(); });
  showSaveStatus();
  window.addEventListener('hashchange', () => { render(); window.scrollTo(0, 0); try { speechSynthesis.cancel(); } catch (e) { /* */ } });
  // Pausen-Erinnerung: zählt nur Minuten, in denen tatsächlich geantwortet wurde
  let lastAct = 0, activeMin = 0, nextPause = 20;
  document.addEventListener('change', () => { lastAct = Date.now(); });
  setInterval(() => {
    if (Date.now() - lastAct < 90000) activeMin += 1;
    if (state.ui.pause && activeMin >= nextPause) {
      nextPause = activeMin + 20;
      toast(`<b>Du bist seit ${activeMin} Minuten dabei.</b> Alles ist gespeichert. Eine kurze Pause (Wasser, Bewegung) ist jederzeit möglich – du machst danach genau hier weiter.`, 0);
    }
  }, 60000);
  render();
})();
