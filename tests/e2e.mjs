// Tests de non-régression de l'appli (index.html), sans serveur : le webhook n8n est simulé
// avec des données fictives générées ici (aucune donnée personnelle dans le dépôt).
// Lancement : npm i -D playwright && npx playwright install chromium && node tests/e2e.mjs
import { chromium, devices } from 'playwright';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ICI = dirname(fileURLToPath(import.meta.url));
const HTML = readFileSync(join(ICI, '..', 'index.html'));
const p2 = n => String(n).padStart(2, '0');
const iso = x => x.getFullYear() + '-' + p2(x.getMonth() + 1) + '-' + p2(x.getDate());
const jour = n => { const x = new Date(); x.setHours(12, 0, 0, 0); x.setDate(x.getDate() + n); return iso(x); };
const lundi = s => { const x = new Date(s + 'T12:00:00'); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return iso(x); };

// ---------- données fictives ----------
const AL = {
  pdj: [{ nom: 'Tartines complètes', quantite: '2 tranches', kcal: 150, prot: 6, lip: 2, gluc: 26, fibres: 4, sucres: 2, sodium: 250, famille: 'cereales_completes', grammes: 60, purines: 36, purines_risque: 0, alcool: 0, sucree: 0 },
        { nom: 'Yaourt nature', quantite: '1 pot', kcal: 75, prot: 5, lip: 4, gluc: 6, fibres: 0, sucres: 6, sodium: 60, famille: 'laitier', grammes: 125, purines: 6, purines_risque: 0, alcool: 0, sucree: 0 }],
  midi: [{ nom: 'Blanc de poulet', quantite: '150 g', kcal: 225, prot: 45, lip: 5, gluc: 0, fibres: 0, sucres: 0, sodium: 100, famille: 'volaille', grammes: 150, purines: 225, purines_risque: 225, alcool: 0, sucree: 0 },
         { nom: 'Riz basmati cuit', quantite: '200 g', kcal: 260, prot: 5, lip: 1, gluc: 57, fibres: 1, sucres: 0, sodium: 5, famille: 'cereales_raffinees', grammes: 200, purines: 60, purines_risque: 0, alcool: 0, sucree: 0 }]
};
const tot = als => als.reduce((t, a) => { ['kcal', 'prot', 'lip', 'gluc', 'purines', 'purines_risque'].forEach(k => t[k] += a[k]); return t; }, { kcal: 0, prot: 0, lip: 0, gluc: 0, purines: 0, purines_risque: 0 });
const LIGNES = [];
for (let n = -60; n <= -1; n++) {
  const d = jour(n);
  [['Matin', AL.pdj], ['Midi', AL.midi]].forEach(([r, als], k) => {
    const t = tot(als);
    LIGNES.push(Object.assign({ id: 'test' + (-n) + k, ia: k === 1 ? 'claude' : (n % 2 ? 'flash' : ''), date: d, repas: r, detail: als.map(a => a.nom + ' (' + a.quantite + ')').join(', '), nutriscore: '', fibres: 5, sucres: 8, sodium: 400, alcool: n % 9 && n !== -4 ? 0 : 12, boissons_sucrees: 0, aliments: (n % 9 && n !== -4) || k ? als : als.concat([{ nom: 'Vin rouge', quantite: '1 verre', kcal: 0, alcool: 12 }]) }, t));
  });
}
// notes : lettre de l'IA sur les repas analysés (claude, flash) ; une ligne sans IA notée = produit scanné
LIGNES.forEach(l => { const n = +l.id.slice(4, -1); l.nutriscore = l.ia === 'claude' ? 'abbcd'[n % 5] : l.ia === 'flash' ? 'b' : (n === 2 ? 'a' : ''); });
const depuis = (() => { const l = lundi(jour(0)); const x = new Date(l + 'T12:00:00'); x.setDate(x.getDate() - 7); return iso(x); })();
const jours = [...new Set(LIGNES.map(l => l.date))].sort().map(d => {
  const ls = LIGNES.filter(l => l.date === d), k = ls.reduce((t, l) => t + l.kcal, 0);
  return { date: d, kcal: k, prot: 61, lip: 12, gluc: 89, repas: ls.length, cible: 2100, tdee: 2700, ecart: k - 2700, valide: true,
    purines: ls.reduce((t, l) => t + l.purines, 0), purines_risque: ls.reduce((t, l) => t + l.purines_risque, 0), alcool: ls.reduce((t, l) => t + l.alcool, 0), boissons_sucrees: 0 };
});
jours.forEach((j, i) => { j.satures = i >= jours.length - 10 ? 18 + i % 9 : null; j.sucres_ajoutes = j.satures === null ? null : 25; j.sodium = 1800; j.fibres = 20; if (i < jours.length - 10) j.alcool = null; });
const DATA = {
  ok: true, profil: { prenom: 'Test', sexe: 'H', taille: 180, naissance: 1980, age: 46, role: 'administrateur', telegram: true },
  reference: { date: jour(0), poids: 100, mb: 1900, tdee: 2700, cible: 2100, activite: 'Sedentaire', facteur: 1.2, mode: 'Seche', ecart: -600, repartition: '25/40/5/30', macros: '30/30/40', purines_max: 400, objectif_poids: 90, objectif: 'seche', ecart_kcal: -600 },
  cibles: { kcal: 2100, prot: 158, lip: 70, gluc: 210 },
  aujourdhui: { date: jour(0), kcal: 900, prot: 50, lip: 30, gluc: 90, repas: 2, fibres: 12, sodium: 1500, satures: 26, sucres_ajoutes: 20, purines: 0, purines_risque: 0, alcool: 0, boissons_sucrees: 0, parRepas: {} },
  moyennes: { j3: {}, j7: {}, j30: {} }, deficit: { cumule: [] },
  poids: [-40, -30, -20, -10, -1].map((n, i) => ({ date: jour(n), poids: 102 - i * 0.5, mb: 1900, tdee: 2700 })),
  jours, journal: LIGNES.filter(l => l.date >= depuis).reverse(), journal_depuis: depuis,
  catalogue: [...AL.pdj, ...AL.midi].map((a, i) => Object.assign({}, a, { k: a.nom.toLowerCase(), n: 10 - i, cr: { matin: i < 2 ? 5 : 0, midi: i >= 2 ? 5 : 0, encas: 0, soir: 0 }, mode: a.quantite.endsWith('g') ? 'p' : 'n', u: a.quantite.replace(/^\d+\s*/, '').replace(/s$/, ''), up: a.quantite.replace(/^\d+\s*/, '') })),
  crises: [{ id: 'g1', date: jour(-5), articulation: 'gros orteil', intensite: 4, remarque: '' }],
  ia_jours: [-1, -2, -3, -4, -5, -40].map((n, i) => ({ d: jour(n), c: i === 5 ? { '?': 2 } : { flash: 2, groq: i % 2, claude: i === 0 ? 1 : 0 } })),
  suggestions: {}, parametres: [], activite: [2000, 3000, 4000, 5000, 6000, 8000, 13736, 131].map((p, i) => ({ date: jour(i - 7), pas: p })), mesures: [], photos: []
};

// ---------- banc de test ----------
let echecs = 0;
const ok = (cond, msg) => { console.log((cond ? '  ok   ' : '  ÉCHEC ') + msg); if (!cond) echecs++; };
const navigateur = await chromium.launch();
const page = await (await navigateur.newContext({ ...devices['iPhone 13'], viewport: { width: 390, height: 844 } })).newPage();
const erreurs = []; page.on('pageerror', e => erreurs.push(e.message));
const PHOTOS = {}; let nPhotos = 0;
const PRODUITS = {
  111: { nom: 'Yaourt nature', marque: 'Danone', nutriscore: 'b', portion: 125, paquet: 500, per100: { kcal: 64, prot: 4, lip: 2.4, gluc: 6.4, fibres: 0, sucres: 6.4, sodium: 50, satures: 1.6 } },
  222: { nom: 'Pain complet', marque: '', nutriscore: 'a', portion: 0, paquet: 0, per100: { kcal: 250, prot: 9, lip: 3, gluc: 45, fibres: 7, sucres: 4, sodium: 400, satures: 0.6 } },
  333: { nom: 'Jambon blanc', marque: '', nutriscore: '', portion: 0, paquet: 0, per100: { kcal: 120, prot: 20, lip: 4, gluc: 1, fibres: 0, sucres: 1, sodium: 900, satures: 1.5 } },
  4006381333931: { nom: 'Biscuits test', marque: '', nutriscore: 'c', portion: 30, paquet: 0, per100: { kcal: 450, prot: 6, lip: 18, gluc: 65, fibres: 3, sucres: 25, sodium: 300, satures: 8 } }
};
const COMPTES = [{ uid: 'u1', prenom: 'Test', statut: 'actif', role: 'administrateur', telegram: true, ia: true, niveau: 'oui', claude: { a: 5, c: 2, h: 6, s: 1 } },
  { uid: 'u2', prenom: 'Hugo', statut: 'actif', role: 'utilisateur', telegram: false, ia: false, niveau: 'non', claude: { a: 0, c: 0, h: 0, s: 0 } }];
const ALERTES = Array.from({ length: 7 }, (_, i) => ({ t: Date.now() - i * 3600000, type: i === 1 ? 'inscription' : 'erreur', texte: i === 1 ? '👋 Hugo vient de créer son compte' : 'Erreur dans Agent Nutrition · nœud Read Users API : quota ' + i }));
let alVu = Date.now() - 3.5 * 3600000;
let supprDelai = 0, supprRefus = ''; const supprOte = [];
let enrDelai = 0, enrRefus = '', enr503 = false, dataDelai = 0, noteKO = false; // dataDelai : action data lente (réveil le matin) // enregistrer : réponse lente, refus, panne serveur
const appels = []; let reponseVide = 1, ia503 = true, secoursTest = false, menuKO = false, ancienFav = false, iaRep = null;
await page.route('https://app.test/**', r => {
  const img = new URL(r.request().url()).pathname.match(/^\/(img\/(?:imc\/[fh]-\d+|ico\/[a-z]+)\.webp)$/); // vraies images du dépôt
  if (img) { try { return r.fulfill({ status: 200, contentType: 'image/webp', body: readFileSync(join(ICI, '..', img[1])) }); } catch { return r.fulfill({ status: 404, body: '' }); } }
  return r.fulfill({ status: 200, contentType: 'text/html', body: HTML });
});
// bibliothèque de scan : la vraie (node_modules), servie à la place du CDN
await page.route(/cdn\.jsdelivr\.net\/.*zxing/, r => r.fulfill({ status: 200, contentType: 'application/javascript', body: readFileSync(join(ICI, '..', 'node_modules', '@zxing', 'browser', 'umd', 'zxing-browser.min.js')) }));
await page.route('https://api.test/**', async r => {
  const q = JSON.parse(r.request().postData() || '{}'); q.t = Date.now(); appels.push(q);
  const json = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
  if (q.action === 'journal' && (new Date(q.fin) - new Date(q.debut)) / 864e5 > 62) return json({ ok: false, erreur: 'Période trop longue (62 jours maximum).' }); // comme le serveur
  if (q.action === 'journal') return json({ ok: true, journal: LIGNES.filter(l => l.date >= q.debut && l.date <= q.fin) });
  if (q.action === 'enregistrer') { if (enrDelai) await new Promise(f => setTimeout(f, enrDelai));
    if (enr503) return json({ ok: false }, 503); if (enrRefus) return json({ ok: false, erreur: enrRefus });
    if (reponseVide-- > 0) return r.fulfill({ status: 200, body: '' }); return json({ ok: true, enregistre: true, id: q.id, date: q.date, repas: q.repas, kcal: q.kcal }); }
  if (q.action === 'repas' && /^Oeufs durs \(2 pièces\)/.test(q.description || '')) { // note IA d'un repas composé (aliments des tests)
    if (noteKO) return json({ ok: false, ia: true, erreur: 'IA indisponible.' }, 503);
    return json({ ok: true, enregistre: false, ia: 'flash', evaluation: { lettre: 'B', titre: 'Bon équilibre', phrase: 'Protéines correctes, peu de sucres ajoutés.' },
      aliments: [{ nom: 'Autre estimation', quantite: '1', kcal: 999 }], ligne: { nutriscore: 'b', kcal: 999 } }); }
  if (q.action === 'repas' && iaRep) return json(iaRep);
  if (q.action === 'repas' && secoursTest) return json({ ok: true, enregistre: false, repas: 'Soir', date: jour(0), secours: 'claude', ia: 'claude', echecs: 'Flash : 429 quota', incertitude: 'moyenne', note: '', aliments: [{ nom: 'Poulet', quantite: '200 g', kcal: 400, prot: 50, lip: 20, gluc: 0 }], total: { kcal: 400, prot: 50, lip: 20, gluc: 0 }, ligne: { repas: 'Soir', detail: 'Poulet (200 g)', kcal: 400, prot: 50, lip: 20, gluc: 0 } });
  if (q.action === 'repas' && ia503) return json({ ok: false, ia: true, erreur: "L'IA de Google est indisponible pour le moment." }, 503);
  if (q.action === 'menu') return menuKO ? json({ ok: false, ia: true, erreur: 'Menu trop flou pour être lu.' }, 503)
    : json({ ok: true, menu: true, ia: 'flash', note: 'Portions standard de restaurant.', illisible: ['Plat du jour (ligne coupée)'],
      plats: [{ nom: 'Burger du chef', description: 'boeuf, cheddar, frites', kcal: 1020, prot: 42, lip: 58, gluc: 75, confiance: 'moyenne', purines_risque: 320, type: 'plat', lettre: 'D' },
        { nom: 'Salade chèvre chaud', description: '', kcal: 640, prot: 24, lip: 41, gluc: 38, confiance: 'haute', purines_risque: 40, type: 'plat', lettre: 'B' },
        { nom: 'Tarte aux pommes', description: '', kcal: 420, prot: 5, lip: 18, gluc: 60, confiance: 'faible', purines_risque: 0, type: 'dessert' }] });
  if (q.action === 'conseil') return json({ ok: true, texte: 'Bien vu, prends la salade.' });
  if (q.action === 'barcode') return json(PRODUITS[q.code] ? { ok: true, trouve: true, produit: PRODUITS[q.code] } : { ok: true, trouve: false, message: 'Produit introuvable.' });
  if (q.action === 'suppr') { if (supprDelai) await new Promise(f => setTimeout(f, supprDelai));
    if (supprRefus) return json({ ok: false, erreur: supprRefus });
    const k = DATA.journal.findIndex(l => (q.id && l.id === q.id) || (!q.id && l.detail === q.detail && l.date === q.date)); if (k >= 0) supprOte.push([k, DATA.journal.splice(k, 1)[0]]);
    return json({ ok: true }); }
  if (q.action === 'poids') return json({ ok: true, poids: q.poids });
  if (q.action === 'crise') return json({ ok: true });
  if (q.action === 'photo') { const f = 'F' + (++nPhotos) + '#1:' + nPhotos; PHOTOS[f] = q.photo; DATA.photos = DATA.photos.filter(p => !(p.type === q.type && p.date === q.date)).concat([{ date: q.date, type: q.type, fichier: f }]).sort((a, b) => a.date.localeCompare(b.date)); return json({ ok: true, fichier: f, date: q.date, type: q.type }); }
  if (q.action === 'photo_get') return PHOTOS[q.fichier] ? json({ ok: true, photo: PHOTOS[q.fichier], mime: 'image/jpeg' }) : json({ ok: false, erreur: 'Photo introuvable.' });
  if (q.action === 'photo_gerer') {
    const p = DATA.photos.find(x => x.type === q.type && x.date === q.date); if (!p) return json({ ok: false, erreur: 'Photo introuvable.' });
    if (q.op === 'suppr') { DATA.photos = DATA.photos.filter(x => x !== p); return json({ ok: true, op: 'suppr', archive: true }); }
    const rem = DATA.photos.some(x => x.type === q.type && x.date === q.nouvelle_date); DATA.photos = DATA.photos.filter(x => !(x.type === q.type && x.date === q.nouvelle_date)); p.date = q.nouvelle_date;
    DATA.photos.sort((a, b) => a.date.localeCompare(b.date)); return json({ ok: true, op: 'date', remplace: rem });
  }
  if (q.action === 'favoris') return json(ancienFav ? { ok: true, favoris: q.favoris } : { ok: true, favoris: q.favoris, repas_favoris: q.repas_favoris || [] });
  if (q.action === 'invite') return q.profil ? json({ ok: true, token: 'TOKNEUF', prenom: q.profil.prenom }) : (q.invite === 'ABCD-EFGH' ? json({ ok: true, besoin_profil: true, prenom: 'Hugo' }) : json({ ok: false, erreur: 'Code inconnu.' }));
  if (q.action === 'admin') { if (q.op === 'vu') alVu = Date.now();
    if (q.op === 'sauvegarde') return json({ ok: true, sauvegarde: JSON.stringify({ sauvegarde: '2026-01-04', feuilles: { Users: [], Journal: [] } }) });
    if (q.op === 'ia') { const u = COMPTES.find(x => x.uid === q.uid); if (u) { u.niveau = q.niveau; u.ia = q.niveau !== 'non'; } }
    return json({ ok: true, comptes: COMPTES, invitations: [], alertes: ALERTES, alertes_vu: alVu, cree: q.op === 'inviter' ? { code: 'ZR4T-8HNW', type: 'inscription', prenom: q.prenom, expire: jour(7) } : undefined }); }
  if (q.action === 'params') { if (q.reperes) DATA.reference.reperes = q.reperes; return json({ ok: true, objectif: q.objectif, cible: 3000, activite: 'Sedentaire', mode: 'Prise de masse' }); }
  if (q.action === 'data' && dataDelai) await new Promise(f => setTimeout(f, dataDelai));
  return json(DATA);
});
await page.addInitScript(() => localStorage.setItem('suivi.config', JSON.stringify({ api: 'https://api.test/x', token: 't' })));
await page.goto('https://app.test/index.html');
await page.waitForSelector('nav button');
const texte = async s => (await page.locator(s).first().innerText()).replace(/\s+/g, ' ');
// navigation : Progrès (ex-Courbes et Corps), Coach en onglet, saisies Pesée / Pas / Crise sur Jour
const vaJourRac = async k => { await page.click('nav button[data-vue="jour"]'); if (!(await page.locator('.vue.on [data-jr="' + k + '"].on').count())) await page.click('.vue.on [data-jr="' + k + '"]'); };
const vaProgres = async (o, ko) => { await page.click('nav button[data-vue="courbes"]'); await page.click('.vue.on [data-cong="' + o + '"]'); if (ko) await page.click('.vue.on [data-ko="' + ko + '"]'); };
const vaCoach = () => page.click('nav button[data-vue="coach"]');

console.log('Jour');
// mesures de mise en page : attendre IBM Plex Sans (Google Fonts), la police de secours est plus large et fait passer des lignes à la ligne
await page.evaluate(() => document.fonts.ready);
ok(await page.evaluate(() => { const d = document.getElementById('defile'), v = document.querySelector('.v-jour .vg'), s = v ? v.closest('section') : null; const h = s ? s.getBoundingClientRect().height + parseFloat(getComputedStyle(s).marginBottom) : 0; return d.scrollHeight - h <= d.clientHeight + 1; }), 'Jour : tout tient sans défiler (390 × 844, qualité du jour affichée, hors bannière goutte)');
ok(await page.evaluate(() => [...document.querySelectorAll('.v-jour .hero .hm-l')].every(e => e.getBoundingClientRect().height < 24)) && await page.evaluate(() => Math.round(document.querySelector('.v-jour .hero .cal-anneau svg').getBoundingClientRect().width)) === 148, 'Jour : grand cercle (148 px), protéines, lipides, glucides chacun sur une ligne');
ok(await page.locator('.cal-pastille').count() === 1, 'pastille des calories');
ok(await page.locator('.hero .hm').count() === 3, 'barres des trois macros');
ok(await page.locator('.seg .on[data-jo="repas"]').count() === 1, 'onglet Repas ouvert par défaut');
await page.click('[data-jo="objectif"]');
ok(/Objectif 90 kg/.test(await texte('.obj')), 'onglet Objectif : carte objectif');
ok(/vers le/.test(await texte('.obj')), 'projection datée');
ok(await page.locator('.proj #pj-svg').count() === 1 && await page.locator('#pj-date').count() === 1, 'Objectif : bloc « Où en serai-je ? » avec courbe et champ de date');
{ const kg = async () => Number((await texte('.proj .pj-res .kg')).replace(',', '.').replace(/[^0-9.]/g, ''));
  await page.click('.proj [data-pj]:has-text("+1 mois")');
  const k1 = await kg();
  ok(k1 > 98.2 && k1 < 98.7 && /−1,\d kg/.test(await texte('.proj .pj-res .dt')), 'Objectif : à +1 mois, poids prévu au rythme actuel (~98,4 kg)');
  ok(await page.inputValue('#pj-date') === jour(30), 'Objectif : le champ de date suit le raccourci');
  await page.fill('#pj-date', jour(60)); await page.dispatchEvent('#pj-date', 'change');
  ok(await kg() < k1 && await page.inputValue('#pj-date') === jour(60), 'Objectif : une date plus lointaine donne un poids plus bas');
  await page.click('.proj [data-pj]:has-text("Objectif")');
  ok(await kg() === 90 && /objectif atteint/.test(await texte('.proj .pj-res .dt')), 'Objectif : à la date d\'atteinte, le poids prévu est l\'objectif (jamais en dessous)');
  const sv = await page.locator('#pj-svg').boundingBox(); await page.mouse.click(sv.x + sv.width * 0.6, sv.y + sv.height * 0.5);
  ok(await kg() > 90 && await kg() < 100, 'Objectif : toucher la courbe choisit une date');
  const dx = await page.evaluate(() => { const x = document.getElementById('defile'); return x.scrollWidth - x.clientWidth; });
  ok(dx <= 0, 'Objectif : projection sans débordement horizontal'); }
await page.click('[data-jo="purines"]');
ok(await page.locator('.pur-tete').count() === 1, 'onglet Purines');
await page.click('[data-jo="repas"]');

console.log('Jour : marge de marche');
ok(await page.locator('#pas-t').count() === 0, 'marge de marche : rien quand les pas du jour sont sous la moyenne (131 pas)');
{ const pasInit = DATA.activite[DATA.activite.length - 1].pas;
  const recharger = async pas => { DATA.activite[DATA.activite.length - 1].pas = pas; await page.reload(); await page.waitForSelector('nav button'); };
  await recharger(11200); // moyenne 7 jours précédents 5 962, 100 kg et 180 cm = 0,03735 kcal par pas : (11 200 − 5 962) × 0,03735 ≈ 196
  ok(await page.locator('#pas-t').count() === 1 && /11.200 pas/.test(await texte('#pas-t')) && /\+196 kcal gagnées/.test(await texte('#pas-t')) && await page.locator('.pas-d').count() === 0, 'marge de marche : ligne repliée « 11 200 pas · +196 kcal gagnées »');
  ok(/sur 2.100/.test(await texte('.cal-anneau')) && /1.200 kcal restantes/.test(await texte('.cal-pastille')), 'marge de marche : l\'anneau et la pastille gardent la cible 2 100');
  await page.click('#pas-t');
  const det = await texte('.pas-d');
  ok(/5.962 pas/.test(det) && /\+5.238 pas/.test(det) && /\+196 kcal/.test(det) && /cible reste 2.100 kcal/.test(det) && /jusqu’à 2.296/.test(det), 'marge de marche : détail déplié (moyenne, pas en plus, kcal, cible inchangée)');
  await page.click('#pas-t');
  ok(await page.locator('.pas-d').count() === 0, 'marge de marche : se replie au second toucher');
  const dx = await page.evaluate(() => { const x = document.getElementById('defile'); return x.scrollWidth - x.clientWidth; });
  ok(dx <= 0, 'marge de marche : pas de débordement horizontal');
  await recharger(pasInit);
  ok(await page.locator('#pas-t').count() === 0, 'marge de marche : disparaît quand les pas repassent sous la moyenne'); }

console.log('Courbes et Corps');
await page.click('nav button[data-vue="courbes"]');
ok(await page.locator('[data-cong="poids"].on').count() === 1 && await page.locator('[data-cper="30"].on').count() === 1, 'Courbes : onglet Poids et 30 jours par défaut');
ok(await page.locator('.vue.on .tu').count() === 3, 'Courbes : trois tuiles de synthèse');
await page.evaluate(() => { window._defS = S.data.deficit; S.data.deficit = Object.assign({}, S.data.deficit, { cumule: [] }); rendre(); });
ok(/pas assez de repas notés/.test(await texte('.vue.on .tuiles')) && !/—\s*d’après ton écart/.test(await texte('.vue.on .tuiles')), 'Courbes : tuile Théorique vide expliquée (pas assez de repas notés)');
await page.evaluate(() => { S.data.deficit = window._defS; rendre(); });
ok(await page.locator('.vue.on #p-envoi').count() === 0, 'Courbes : plus de saisie de pesée');
await page.click('[data-cong="calories"]'); await page.click('[data-cper="7"]');
ok(/Sous besoins/i.test(await texte('.vue.on .tuiles')) && await page.locator('[data-cper="7"].on').count() === 1, 'Courbes : onglet Calories sur 7 jours');
ok(await page.evaluate(() => [...document.querySelectorAll('.vue.on .tu small')].every(e => e.scrollWidth <= e.clientWidth + 1)) && /Écart/i.test(await texte('.vue.on .tuiles')), 'Courbes : titres des tuiles entiers (Écart, plus coupé)');
ok(/Régularité/.test(await texte('.vue.on')) && !/Qualité des produits scannés/.test(await texte('.vue.on')), 'Courbes : onglet Calories sans le bloc « Qualité des produits scannés » (retiré)');
await page.click('[data-cper="3"]');
ok(await page.locator('[data-cper="3"].on').count() === 1 && /\/ 3/.test(await texte('.vue.on .tuiles')), 'Courbes : période 3 jours sur les calories');
await page.click('[data-cper="7"]');
await page.click('[data-cong="purines"]');
ok(/Plafond/i.test(await texte('.vue.on .tuiles')), 'Courbes : onglet Purines');
await page.click('[data-cong="poids"]'); await page.click('[data-cper="30"]');
ok(/Toutes mes pesées/.test(await texte('.vue.on')) && await page.locator('.vue.on #p-envoi').count() === 0, 'Progrès › Poids : historique des pesées, sans saisie');
await vaProgres('corps');
ok(await page.locator('.vue.on [data-ko="mesures"].on').count() === 1 && await page.locator('.vue.on .cg-per').count() === 0, 'Progrès › Corps : Mesures par défaut, pas de choix de période');
await page.click('.vue.on [data-ko="pas"]'); await page.waitForTimeout(150);
{ const t = (await page.locator('.vue.on .prog.trois .col').allInnerTexts()).map(x => x.replace(/\s+/g, ' '));
  ok(t.length === 3 && /131/.test(t[0]) && /9.245/.test(t[1]) && /↑ \+55 % vs 7 j/.test(t[1]) && /5.962/.test(t[2]), 'Pas : aujourd hui, moyenne 3 j avec tendance, moyenne 7 j'); }
await vaJourRac('pesee');
ok(await page.locator('.vue.on .jr-p #p-val').count() === 1 && await page.locator('#p-val').count() === 1, 'Jour › Pesée : saisie sur place, un seul exemplaire');
await page.click('#p-envoi'); await page.waitForTimeout(300);
ok(appels.some(a => a.action === 'poids' && a.poids === 100) && /100 kg enregistrés/.test(await texte('.vue.on .bien')), 'Jour › Pesée : pesée envoyée');
await page.click('.vue.on [data-jr="pesee"]');
ok(await page.locator('.vue.on .jr-p').count() === 0, 'Jour › Pesée : un second toucher referme');
await vaJourRac('pas');
ok(await page.locator('.vue.on .jr-p #k-pas').count() === 1 && await page.locator('#k-pas').count() === 1, 'Jour › Pas : saisie sur place, un seul exemplaire');
await page.fill('#k-pas', '8500'); await page.click('#k-pas-ok'); await page.waitForTimeout(300);
ok(appels.some(a => a.action === 'activite' && a.pas === 8500 && a.date === jour(0)), 'Jour › Pas : pas du jour envoyés');
await page.click('.vue.on [data-jr="pas"]');

console.log('Qualité et goutte');
await page.click('nav button[data-vue="jour"]');
ok(/Saturées 26/.test(await texte('.qj')) && /3 g en trop/.test(await texte('.qj')), 'Jour : qualité du jour (saturées au-dessus du plafond)');
await page.click('nav button[data-vue="courbes"]'); await page.click('[data-cong="qualite"]');
ok(await page.locator('.vue.on .tuiles.t2 .tu').count() === 5 && await page.locator('[data-cnut="satures"].on').count() === 1, 'Courbes : onglet Qualité, quatre tuiles + alcool');
await page.click('[data-cnut="fibres"]');
ok(await page.locator('[data-cnut="fibres"].on').count() === 1, 'Courbes : choix du nutriment');
await page.click('[data-cnut="alcool"]');
ok(/verres? (la semaine derni[eè]re|cette semaine)/i.test(await texte('.vue.on .tu-large')) && (await page.locator('.vue.on .alc .alc-c').count()) >= 14 && (await page.locator('.vue.on .alc .alc-auj').count()) === 1, 'Courbes : alcool jour par jour (grille par semaine, aujourd hui en cours)');
ok(/aujourd.hui en cours : 26 g/i.test(await texte('.vue.on .tuiles.t2')), 'Courbes : tuiles Qualité avec la journée en cours');
ok((await page.locator('.vue.on .alc .alc-ns').count()) > 0 && /suivi depuis le/i.test(await texte('.vue.on .alc')), 'Courbes : alcool, jours d avant le suivi en non suivi');
{ const nAlc = await page.evaluate(() => semainesAlcool(S.data, 6).flatMap(s => s.jours).filter(e => !e.futur && e.st === 'ok' && e.g > 0).length);
  ok(nAlc > 0 && await page.locator('.vue.on .alc button[data-alj]').count() === nAlc && await page.locator('.vue.on .alc-det').count() === 0 && /Touche un jour avec de l’alcool/.test(await texte('.vue.on .alc')), 'Alcool : seuls les jours avec de l alcool se touchent, pas de détail au départ');
  await page.click('.vue.on [data-alj="' + jour(-4) + '"]');
  const det = await texte('.vue.on .alc-det');
  ok(await page.locator('.vue.on .alc-sel[aria-pressed="true"]').count() === 1 && new RegExp(jour(-4).slice(8, 10) + '/' + jour(-4).slice(5, 7)).test(det) && /2 verres · 24 g d’alcool/.test(det), 'Alcool : le jour touché est entouré, détail sous la grille (date, verres, grammes)');
  ok(await page.locator('.vue.on .alc-det li').count() === 2 && /Vin rouge\s*Matin · 1 verre\s*1 verre/.test(await texte('.vue.on .alc-det li:first-child')) && /total du repas/.test(await texte('.vue.on .alc-det li:nth-child(2)')), 'Alcool : chaque boisson avec son repas et sa quantité, un ancien repas sans détail avec son total');
  ok(await page.evaluate(() => document.getElementById('defile').scrollWidth <= document.getElementById('defile').clientWidth), 'Alcool : aucun débordement horizontal');
  await page.click('.vue.on [data-alj="' + jour(-4) + '"]');
  ok(await page.locator('.vue.on .alc-det').count() === 0, 'Alcool : toucher à nouveau le jour referme le détail'); }
await page.click('[data-cong="purines"]');
ok(await page.locator('.vue.on svg path[fill="var(--rouge)"]').count() === 1, 'Purines : repère de la crise sur le graphique');
await page.click('[data-cper="30"]');
await page.locator('.vue.on [data-bar="pur|' + jour(-1) + '"]').click();
ok(/Midi\s*225 mg/.test(await texte('.vue.on .jd')) && /Blanc de poulet · 150 g\s*225/.test(await texte('.vue.on .jd')) && await page.locator('.vue.on .pur-top').count() === 0, 'Purines : barre touchée, détail du jour par repas et par aliment');
const nJ = appels.filter(a => a.action === 'journal').length;
await page.locator('.vue.on [data-bar="pur|' + jour(-20) + '"]').click(); await page.waitForTimeout(600);
ok(appels.filter(a => a.action === 'journal').length <= nJ + 1 && /Blanc de poulet/.test(await texte('.vue.on .jd')), 'Purines : jour ancien, détail affiché (semaine chargée à la demande si besoin)');
await page.click('.vue.on [data-bar-off="pur"]');
ok(await page.locator('.vue.on .jd').count() === 0 && await page.locator('.vue.on .pur-top').count() === 1, 'Purines : retour aux repas les plus chargés');
ok(/Goutte/.test(await texte('.vue.on [data-cong="purines"]')), 'Progrès : l onglet des purines s appelle Goutte quand des crises sont notées');
await vaJourRac('crise');
ok(await page.locator('.vue.on .jr-p #g-form').count() === 1 && await page.locator('#g-form').count() === 1, 'Jour › Crise : formulaire sur place, un seul exemplaire');
await page.click('[data-gq="hier"]'); await page.click('[data-ga="cheville"]'); await page.click('[data-gi="3"]'); await page.click('#g-noter'); await page.waitForTimeout(300);
const cr = appels.filter(a => a.action === 'crise').pop();
ok(cr && cr.op === 'ajouter' && cr.date === jour(-1) && cr.articulation === 'cheville' && cr.intensite === 3, 'Jour › Crise : crise notée (hier, cheville, 3)');
ok(!('id' in cr), 'Jour › Crise : nouvelle crise envoyée sans id');
ok(cr.duree === '', 'Jour › Crise : sans durée choisie, crise envoyée en cours (durée vide)');
await vaProgres('purines');
ok(await page.locator('.crise').count() === 1 && /gros orteil/.test(await texte('.crise')) && await page.locator('#g-form').count() === 1, 'Progrès › Goutte : courbe, crise listée avec son analyse, formulaire');
await page.locator('.crise [data-gmod="g1"]').last().click();
ok(/Modifier la crise/.test(await texte('#g-form')) && await page.locator('[data-ga="gros orteil"].on').count() === 1 && await page.locator('[data-gi="4"].on').count() === 1 && await page.locator('[data-gq="autre"].on').count() === 1 && (await page.inputValue('#g-date')) === jour(-5), 'Goutte : Modifier préremplit le formulaire (date, articulation, intensité)');
ok(/Enregistrer la modification/.test(await texte('#g-noter')) && await page.locator('#g-annule').count() === 1, 'Goutte : bouton Enregistrer la modification et Annuler');
await page.click('[data-gi="2"]'); await page.fill('#g-rem', 'côté gauche'); await page.click('#g-noter'); await page.waitForTimeout(300);
const crM = appels.filter(a => a.action === 'crise').pop();
ok(crM.op === 'ajouter' && crM.id === 'g1' && crM.date === jour(-5) && crM.articulation === 'gros orteil' && crM.intensite === 2 && crM.remarque === 'côté gauche', 'Goutte : modification envoyée avec l id de la crise');
ok(/modifiée/.test(await texte('#g-form')) && /Noter une crise/.test(await texte('#g-form')) && await page.locator('#g-annule').count() === 0, 'Goutte : confirmation, le formulaire repasse en Noter une crise');
await page.locator('.crise [data-gmod="g1"]').last().click(); await page.click('#g-annule');
ok(/Noter une crise/.test(await texte('#g-form')) && await page.locator('[data-gi].on').count() === 0, 'Goutte : Annuler la modification vide le formulaire');
// durée : en cours par défaut, à compléter par Modifier
ok(/En cours \? durée à compléter/.test(await texte('.crise')), 'Goutte : crise sans durée affichée « En cours ? »');
ok(/Repas des 3 jours avant la crise/.test(await texte('.crise')) && !/jours notés\)/.test(await texte('.crise')), 'Goutte : carte, « Repas des 3 jours avant la crise » (plus de « 3 jours notés » à côté de la durée)');
await page.locator('.crise [data-gmod="g1"]').last().click();
ok(await page.locator('#g-duree [data-gd="0"].on').count() === 1, 'Goutte : Modifier, durée sur En cours');
await page.click('#g-duree [data-gd="3"]');
ok(new RegExp('Crise du ' + jour(-5).slice(8) + '/' + jour(-5).slice(5, 7) + ' au ' + jour(-3).slice(8) + '/' + jour(-3).slice(5, 7)).test(await texte('#g-form')), 'Goutte : 3 jours, période affichée');
await page.click('#g-duree [data-gd="5"]');
ok((await page.inputValue('#g-dur')) === '5', 'Goutte : 5 jours et +, champ du nombre de jours');
await page.fill('#g-dur', '8'); await page.locator('#g-dur').dispatchEvent('change');
const nC = appels.filter(a => a.action === 'crise').length; await page.click('#g-noter'); await page.waitForTimeout(200);
ok(appels.filter(a => a.action === 'crise').length === nC && /finirait après aujourd/.test(await texte('#g-form')), 'Goutte : 8 jours depuis il y a 5 jours, refusé (finirait après aujourd hui)');
await page.click('#g-duree [data-gd="3"]');
DATA.crises[0].duree = 3;
await page.click('#g-noter'); await page.waitForTimeout(300);
const crD = appels.filter(a => a.action === 'crise').pop();
ok(crD.id === 'g1' && crD.duree === 3, 'Goutte : durée de 3 jours envoyée avec l id');
ok(/3 jours/.test(await texte('.crise .du-p')) && /du \d\d\/\d\d au \d\d\/\d\d/.test(await texte('.crise .du-l')), 'Goutte : la carte affiche 3 jours et la période');
await page.locator('.crise [data-gmod="g1"]').last().click();
ok(await page.locator('#g-duree [data-gd="3"].on').count() === 1, 'Goutte : Modifier reprend la durée enregistrée');
await page.click('#g-annule'); delete DATA.crises[0].duree; await page.evaluate(() => rafraichir());
await page.click('.vue.on [data-cong="poids"]');

console.log('Réglages');
const nAdmAvantRegl = appels.length;
await page.click('#b-reglages'); await page.waitForTimeout(300);
ok((await page.inputValue('#g-ecart')) === '-600' && /Besoins 2.280 kcal . 600 = <?b?>?\s*cible 1.680 kcal|Besoins 2.280 kcal . 600 = cible 1.680 kcal/.test(await texte('#g-apercu')) && !/plus de 25 %/.test(await texte('#g-apercu')) && /Attention, ta cible est sous ton métabolisme/.test(await texte('#g-apercu')), 'objectif sèche : -600 reste sous le métabolisme mais au-dessus du plancher (cible 1 680), avertissement sans plafonnement');
await page.fill('#g-ecart', '-1000'); await page.dispatchEvent('#g-ecart', 'input');
ok(/Besoins 2.280 kcal . 1.000 = 1.280, plus de 25 % sous ton métabolisme \(1.900\)/.test(await texte('#g-apercu')) && /cible 1.425 kcal/.test(await texte('#g-apercu')) && /écart réel de -855/.test(await texte('#g-apercu')) && /Attention, ta cible est sous ton métabolisme/.test(await texte('#g-apercu')), 'objectif sèche : plancher à 75 % du métabolisme (25 % sous) expliqué, avertissement');
await page.fill('#g-ecart', '-600'); await page.dispatchEvent('#g-ecart', 'input');
ok(await page.evaluate(() => { const c = getComputedStyle(document.querySelector('#g-apercu .plancher')).color, j = getComputedStyle(document.documentElement).getPropertyValue('--jaune').trim(); const t = document.createElement('i'); t.style.color = j; document.body.appendChild(t); const cj = getComputedStyle(t).color; t.remove(); return c !== cj; }), 'avertissement du plancher : jaune assombri (lisible)');
await page.click('[data-ob="prise"]');
ok((await page.inputValue('#g-ecart')) === '+300', 'prise de masse : écart proposé +300');
await page.click('#g-envoi'); await page.waitForTimeout(400);
const pa = appels.filter(a => a.action === 'params').pop();
ok(pa && pa.objectif === 'prise' && pa.ecart_kcal === 300 && !('cible' in pa), 'objectif et écart envoyés (plus de cible fixe)');
ok(await page.locator('#rg-onglets [data-rg]').count() === 5 && await page.locator('[data-rgp="reperes"]').isHidden(), 'Réglages en onglets (5 pour l administrateur)');
await page.click('[data-rg="reperes"]');
ok(await page.locator('#ch-macros').isVisible() && await page.locator('#g-ecart').isHidden(), 'onglet Repères : macros visibles, objectif masqué');
ok(await page.locator('#b-reglages.pt-al').count() === 1 && await page.locator('[data-rg="inviter"].pt-al').count() === 1 && appels.filter(a => a.action === 'admin').length >= 1, 'alertes : pastille sur Réglages et sur l onglet Inviter (4 non lues)');
ok(!appels.slice(nAdmAvantRegl).some(a => a.action === 'admin'), 'Réglages : comptes pas lus tant que l onglet Inviter n est pas ouvert (pas de « flash »)');
await page.click('[data-rg="inviter"]'); await page.waitForSelector('#adm-al');
ok(await page.locator('#adm-al .adm-al-l').count() === 5 && await page.locator('#adm-al .adm-al-l.neuf').count() === 4 && /4 nouvelles/i.test(await texte('[data-rgp="inviter"]')) && /👋 Hugo/.test(await texte('#adm-al')), 'alertes : 5 dernières affichées, 4 nouvelles, notification d inscription comprise');
await page.click('#adm-al-tout');
ok(await page.locator('#adm-al .adm-al-l').count() === 7, 'alertes : « Voir les 7 alertes »');
await page.click('#adm-al-lu'); await page.waitForTimeout(300);
ok(appels.some(a => a.action === 'admin' && a.op === 'vu') && await page.locator('.adm-al-l.neuf').count() === 0 && await page.locator('#b-reglages.pt-al').count() === 0 && await page.locator('#adm-al-lu').count() === 0, 'alertes : tout marquer comme lu efface les pastilles');
await page.click('#adm-sauv'); await page.waitForSelector('#adm-sauv-f');
ok(/sauvegarde_nutrition_2026-01-04\.json/.test(await texte('#adm-sauv-f')) && /Sauvegarde du 04\/01 prête/.test(await texte('[data-rgp="inviter"]')) && appels.some(a => a.op === 'sauvegarde'), 'sauvegarde : téléchargée depuis le serveur, prête à enregistrer');
await page.click('#adm-inviter'); await page.waitForSelector('#adm-creer');
ok(await page.locator('[data-niv-i="non"].on').count() === 1, 'IA payantes : nouvelle invitation à « Aucune » par défaut');
await page.fill('#adm-prenom', 'Hugo'); await page.click('#adm-creer'); await page.waitForTimeout(300);
ok(/ZR4T-8HNW/.test(await texte('.adm-lien')) && await page.locator('[data-adm-part="ZR4T-8HNW"]').count() > 0, 'invitation créée et prête à envoyer');
const ivt = appels.filter(a => a.op === 'inviter').pop();
ok(ivt.niveau === 'non' && ivt.ia === false && ivt.prenom === 'Hugo', 'IA payantes : invitation envoyée sans IA payante');
ok(/≈ 0,11 €/.test(await texte('.adm-sum')) && /Haiku 6 · 0,06 €/.test(await texte('.adm-sum')), 'IA payantes : résumé du mois Haiku/Sonnet en euros');
ok(/Gratuit/.test(await texte('[data-adm-ouv="u2"]')) && /H \+ S.*0,11 €/.test(await texte('[data-adm-ouv="u1"]')), 'IA payantes : pastille de niveau et montant par compte');
await page.click('[data-adm-ouv="u1"]'); await page.waitForSelector('#adm-volet');
ok(await page.locator('[data-niv-c]:disabled').count() === 3 && await page.locator('#adm-rec-v').count() === 0, 'IA payantes : administrateur bloqué dans son volet');
await page.click('#adm-volet', { position: { x: 10, y: 10 } });
await page.click('[data-adm-ouv="u2"]'); await page.click('[data-niv-c="haiku"]'); await page.waitForTimeout(300);
const ia = appels.filter(a => a.op === 'ia').pop();
ok(ia && ia.uid === 'u2' && ia.niveau === 'haiku' && await page.locator('#adm-volet [data-niv-c="haiku"].on').count() === 1 && /Haiku/.test(await texte('[data-adm-ouv="u2"] .adm-chip')), 'IA payantes : Hugo passé à « Haiku » seul (volet et liste)');
await page.click('#adm-volet', { position: { x: 10, y: 10 } });
ok(await page.locator('#adm-volet').count() === 0, 'IA payantes : volet fermé');
await page.click('[data-rg="objectif"]');
ok(await page.locator('#rg-barre').isHidden(), 'Réglages : barre Enregistrer cachée tant que rien ne change');
const ec0 = parseInt(await page.inputValue('#g-ecart'), 10);
await page.click('#g-ec-m');
ok(parseInt(await page.inputValue('#g-ecart'), 10) === ec0 - 50 && await page.locator('#rg-barre').isVisible(), 'Réglages : − retire 50 kcal, barre Enregistrer visible');
await page.click('[data-ob="seche"]'); await page.click('[data-ecp="-750"]');
ok((await page.inputValue('#g-ecart')) === '-750' && /cible/.test(await texte('#g-apercu')), 'Réglages : raccourci d écart');
ok(/×1,2|×1,3|×1,375|×1,55/.test(await texte('#act-desc')), 'Réglages : niveau d activité expliqué');
await page.click('[data-rg="reperes"]');
await page.fill('#ch-repart input[data-rp="soir"]', '20');
ok(/il manque 10 %/.test(await texte('#repart-tot')), 'Réglages : total de répartition en direct');
await page.click('#rp-ajuste');
ok((await page.inputValue('#ch-repart input[data-rp="soir"]')) === '30' && /100 %/.test(await texte('#repart-tot')), 'Réglages : ajuster le soir');
await page.click('[data-pmx="300"]');
ok((await page.inputValue('#g-purmax')) === '300', 'Réglages : raccourci plafond de purines');
ok(/Auto · 30/.test(await page.getAttribute('[data-qr="fibres"]', 'placeholder')), 'Repères qualité : case vide = Auto (30 g de fibres)');
await page.fill('[data-qr="fibres"]', '25'); await page.fill('[data-qr="sodium"]', '99999'); await page.locator('.g-envoi:visible').first().click(); await page.waitForTimeout(200);
ok(/Sodium : entre 500/.test(await texte('.rg-p:not([hidden])')) && (await page.inputValue('[data-qr="fibres"]')) === '25', 'Repères qualité : sodium hors bornes refusé, saisie gardée');
await page.fill('[data-qr="sodium"]', ''); await page.locator('.g-envoi:visible').first().click(); await page.waitForTimeout(400);
const rq = appels.filter(a => a.action === 'params').pop().reperes;
ok(rq && rq.fibres_min === 25 && rq.sodium_max === 0 && await page.evaluate(() => seuilsQualite(S.data).fibres.max) === 25, 'Repères qualité : fibres 25 g enregistrées et appliquées');
delete DATA.reference.reperes;
await page.click('[data-rg="appli"]');
ok(/Version \d+ · mise à jour le \d{2}\/\d{2}\/\d{4} à \d{2}h\d{2}/.test(await texte('.vue.on')), 'Réglages › Appli : numéro de version et date de mise à jour');
ok(await page.locator('#r-token').isHidden(), 'Réglages : connexion repliée');
await page.click('.rg-cnx summary');
ok((await page.getAttribute('#r-token', 'type')) === 'password', 'Réglages : code d accès masqué');
await page.click('[data-rg="objectif"]');
await page.click('#b-reglages');

console.log('Journal');
await page.click('nav button[data-vue="journal"]');
ok(await page.locator('.bilan-s').count() === 1, 'bilan de la semaine dernière');
ok(await page.locator('.jn-sem').count() >= 3, 'semaines précédentes repliées');
await page.click('#jn-plus');
const vieux = await page.evaluate(() => { const b = [...document.querySelectorAll('[data-st]')].pop(); b.click(); return b.dataset.st; });
await page.waitForTimeout(100);
await page.locator(`.jn-sem [data-st="${vieux}"]`).locator('xpath=..').locator('[data-jt]').first().click();
await page.waitForTimeout(400);
ok(appels.some(a => a.action === 'journal' && a.debut === vieux), 'détail ancien chargé à la demande');
{ // suppression d'un repas : retiré tout de suite, serveur lent ; refus : le repas revient avec le message
  const nJ = () => page.evaluate(() => S.data.journal.length);
  const n0 = await nJ(); supprDelai = 1500;
  await page.evaluate(() => [...document.querySelectorAll('[data-sup]')].find(b => b.offsetParent).click());
  await page.click('#modale-hote [data-mod="oui"]'); await page.waitForTimeout(150);
  ok(await nJ() === n0 - 1 && appels.some(a => a.action === 'suppr'), 'Journal : repas supprimé retiré de l écran sans attendre le serveur');
  await page.waitForTimeout(1800);
  ok(await nJ() === n0 - 1, 'Journal : suppression confirmée après relecture');
  supprDelai = 300; supprRefus = 'Ligne introuvable.';
  await page.evaluate(() => [...document.querySelectorAll('[data-sup]')].find(b => b.offsetParent).click());
  await page.click('#modale-hote [data-mod="oui"]'); await page.waitForTimeout(100);
  ok(await nJ() === n0 - 2, 'Journal : second repas retiré tout de suite');
  await page.waitForSelector('#modale-hote'); 
  ok(await nJ() === n0 - 1 && /Ligne introuvable/.test(await texte('#modale-hote')), 'Journal : refus du serveur, le repas revient avec le message');
  await page.click('#modale-hote button');
  supprDelai = 0; supprRefus = '';
  while (supprOte.length) { const [k, l] = supprOte.pop(); DATA.journal.splice(k, 0, l); }
  await page.evaluate(() => rafraichir().then(rendre));
}
ok(await page.locator('.vue.on .jn-rt').count() >= 2 && /Matin/.test(await page.locator('.vue.on .jn-rt').first().textContent()), 'Journal : bandeau coloré par repas, dans l\'ordre de la journée');
ok(await page.locator('.jn-det .ligne').count() > 0, 'repas affichés après chargement');
{
  const tags = await page.locator('.jn-det .ia-tag').allTextContents(), sec = await page.locator('.jn-det .ia-tag.sec').allTextContents();
  const lignes = await page.locator('.jn-det .ligne').count();
  ok(sec.length > 0 && sec.every(t => t === 'Claude Haiku') && (tags.includes('Flash') || tags.length < lignes) && tags.every(t => t === 'Flash' || t === 'Claude Haiku'), 'Journal : étiquette de l IA (Flash en gris, Claude Haiku en orange, rien pour un ancien repas)');
  const coupe = await page.evaluate(() => [...document.querySelectorAll('.jn-det .ia-w')].every(e => getComputedStyle(e).whiteSpace === 'nowrap'));
  ok(coupe, 'Journal : le « · » reste collé à l étiquette');
}

console.log('Ajouter');
const nSupprAjout = appels.filter(a => a.action === 'suppr').length;
await page.click('nav button[data-vue="ajout"]');
await page.click('#rac-tr');
await page.click('[data-rf-aj="0"]');
await page.waitForTimeout(2500);
const enr = appels.filter(a => a.action === 'enregistrer');
ok(enr.length === 2 && enr[0].id && enr[0].id === enr[1].id, 'réponse vide rejouée avec le même identifiant (pas de doublon)');
ok(/enregistrées/.test(await texte('.resu')), 'repas enregistré');
await page.click('#e-modif'); await page.click('#e-auj'); await page.waitForTimeout(500);
ok(appels.filter(a => a.action === 'enregistrer').pop().id === enr[0].id && appels.filter(a => a.action === 'suppr').length === nSupprAjout, 'modifier met à jour la même ligne');
ok(enr[0].ia === 'manuel', 'Refaire : enregistré avec ia = manuel');
await page.click('#a-nouveau');
if (!(await page.locator('#rac-tc').count())) await page.click('nav button[data-vue="ajout"]');
await page.click('#rac-tc'); await page.click('#rac-crc button[data-cr="tous"]');
await page.locator('[data-cp]').first().click(); await page.locator('[data-cp]').first().click();
ok(/2 unités/.test(await texte('#rac-valide')), 'composer : compteur d\'unités');
const barre = await page.locator('#rac-valide').boundingBox(), navH = await page.locator('nav').boundingBox();
ok(barre && navH && barre.y + barre.height <= navH.y + 1 && barre.y > navH.y - 120, 'composer : barre de validation collée au-dessus du menu');
await page.locator('.rac-l:not([hidden]) [data-fav]').nth(1).click(); await page.waitForTimeout(1200);
const fv = appels.filter(a => a.action === 'favoris').pop();
ok(await page.locator('.rac-l.fav').count() === 1 && /Mes favoris · 1/i.test(await texte('#rac-grille')) && fv && fv.favoris.length === 1, 'composer : ★ met en favori en tête de liste et l\'envoie au serveur');
await page.locator('.rac-l.fav [data-fav]').click(); await page.waitForTimeout(1200);
ok(await page.locator('.rac-l.fav').count() === 0 && appels.filter(a => a.action === 'favoris').pop().favoris.length === 0, 'composer : retoucher ★ retire le favori');
await page.fill('#rac-q', 'zzz'); await page.click('#rac-ferme'); await page.click('#rac-tc');
ok(await page.inputValue('#rac-q') === '' && await page.locator('#rac-vide').isHidden(), 'composer : recherche effacée en fermant puis rouvrant');
await page.fill('#rac-q', 'zzz'); await page.click('nav button[data-vue="jour"]'); await page.click('nav button[data-vue="ajout"]');
ok(await page.inputValue('#rac-q') === '', 'composer : recherche effacée en changeant d\'onglet');
await page.click('#rac-crc button[data-cr="tous"]');
await page.click('#rac-valide');
ok(await page.locator('.resu-al li').count() >= 2, 'composer : résultat construit sans IA');
await page.click('#a-nouveau');
ok(await page.locator('.histo .br-l').count() === 1 && /Brouillons non enregistrés · 1/.test(await texte('.histo')), 'brouillons : le repas non enregistré passe en ligne compacte');
const nEnr = appels.filter(a => a.action === 'enregistrer').length;
await page.click('[data-histo-ok="0"]'); await page.waitForTimeout(500);
ok(appels.filter(a => a.action === 'enregistrer').length === nEnr + 1 && await page.locator('.histo .br-l').count() === 0 && /enregistrées/.test(await texte('.histo')), 'brouillons : ✓ enregistre le brouillon et le retire de la liste');
await page.fill('#a-desc', 'test'); await page.click('#a-envoi'); await page.waitForTimeout(300);
ok(/indisponible/.test(await texte('.alerte')), 'message clair si l\'IA est indisponible');

console.log('Sans IA : saisie à la main et repas en attente');
ok(await page.locator('.att-ko #att-plus').count() === 1 && await page.locator('.att-ko #man-depuis').count() === 1, 'IA indisponible : analyser plus tard ou saisir à la main');
await page.click('#att-plus'); await page.waitForTimeout(200);
const att = await page.evaluate(() => JSON.parse(localStorage.getItem('suivi.attente') || '[]'));
ok(att.length === 1 && att[0].desc === 'test' && att[0].date && att[0].id, 'repas mis en attente sur l iPhone');
await page.click('nav button[data-vue="jour"]');
ok(/1 repas en attente/i.test(await texte('.att-z')), 'Jour : bandeau du repas en attente');
ia503 = false;
await page.click('#att-go'); await page.waitForTimeout(800);
const enrAtt = appels.filter(a => a.action === 'enregistrer').pop();
ok(enrAtt && enrAtt.id === att[0].id && enrAtt.date === att[0].date && /analysé/i.test(await texte('.att-z')) && (await page.evaluate(() => JSON.parse(localStorage.getItem('suivi.attente') || '[]').length)) === 0, 'IA revenue : analysé et enregistré au jour d origine, file vidée');
await page.click('#att-ok');
await page.click('nav button[data-vue="ajout"]');
if (await page.locator('#a-nouveau').count()) await page.click('#a-nouveau');
await page.click('#rac-tm');
await page.fill('[data-mf="0.nom"]', 'Poulet rôti'); await page.fill('[data-mf="0.quantite"]', '230 g'); await page.fill('[data-mf="0.kcal"]', '500');
await page.fill('[data-mf="0.prot"]', '58'); await page.fill('[data-mf="0.lip"]', '29'); await page.selectOption('[data-mf="0.famille"]', 'volaille');
ok(/500 kcal/.test(await texte('#man-tot')), 'saisie à la main : total en direct');
await page.click('#man-plus'); await page.click('#man-ok');
ok(/Aliment 2/.test(await texte('.alerte')), 'saisie à la main : aliment incomplet refusé');
await page.click('[data-mdel="1"]'); await page.click('#man-ok');
ok(/500 kcal/.test(await texte('#e-total')) && /Saisi à la main/.test(await texte('.resu')), 'saisie à la main : écran de résultat habituel');
ok((await page.locator('.resu .ia-tag').allTextContents()).join() === 'manuel' && !/Estimé par/.test(await texte('.resu')), 'saisie à la main : étiquette « manuel » sur la carte');
await page.click('#e-auj'); await page.waitForTimeout(500);
const enrMan = appels.filter(a => a.action === 'enregistrer').pop();
const alm = enrMan && enrMan.aliments && enrMan.aliments[0];
ok(alm && alm.famille === 'volaille' && alm.grammes === 230 && alm.purines === 345 && alm.purines_risque === 345 && enrMan.kcal === 500 && enrMan.ia === 'manuel', 'saisie à la main : purines calculées (230 g de volaille = 345 mg) et enregistrée');
ok(!appels.some(a => a.action === 'repas' && a.description === 'Poulet rôti'), 'saisie à la main : aucun appel à l IA');
secoursTest = true;
await page.click('#a-nouveau').catch(() => {});
if (!(await page.locator('#a-desc').count())) await page.click('nav button[data-vue="ajout"]');
await page.fill('#a-desc', 'poulet'); await page.click('#a-envoi'); await page.waitForTimeout(400);
ok(/modèle de secours \(Claude Haiku, payant\)/.test(await texte('.resu')) && /Pourquoi : Flash : 429 quota/.test(await texte('.resu')), 'analyse par un modèle de secours : signalée à l écran, avec la cause');
ok(/Estimé par Claude Haiku/.test(await texte('.resu .ia-l')) && await page.locator('.resu .ia-tag.sec').count() === 1, 'carte résultat : « Estimé par Claude Haiku » avant d enregistrer');
ok(JSON.stringify(appels.filter(a => a.action === 'repas').pop().ia_ordre) === JSON.stringify(['flash', 'lite', 'groq', 'haiku', 'gemma']), 'analyse : profil Défaut envoyé (Flash, Flash-Lite, Groq, Claude Haiku, Gemma)');
await page.click('#e-auj'); await page.waitForTimeout(500);
ok(appels.filter(a => a.action === 'enregistrer').pop().ia === 'claude', 'secours : enregistré avec ia = claude');
console.log('Profil IA');
await page.click('nav button[data-vue="ajout"]');
if (await page.locator('#a-nouveau').count()) await page.click('#a-nouveau');
ok(/Profil IA : Défaut/.test(await texte('#pia-t')) && await page.locator('[data-pia-s]').count() === 0, 'profil IA : accordéon fermé, « Défaut »');
await page.click('#pia-t'); await page.click('[data-pia-p="complexe"]');
ok(/Complexe/.test(await texte('#pia-t')) && await page.locator('.pia-l:not(.off)').count() === 1, 'profil IA : « Complexe » = Claude Sonnet seul');
await page.fill('#a-desc', 'lasagne'); await page.click('#a-envoi'); await page.waitForTimeout(400);
ok(JSON.stringify(appels.filter(a => a.action === 'repas').pop().ia_ordre) === '["sonnet"]', 'profil IA : Complexe envoyé');
await page.click('#a-nouveau').catch(() => {});
ok(/Complexe/.test(await texte('#pia-t')), 'profil IA : gardé tant qu on reste sur Ajouter');
await page.click('[data-pia-p="gratuits"]'); await page.click('[data-pia-b="0"]');
ok(/Sur mesure/.test(await texte('#pia-t')), 'profil IA : ordre changé → « Sur mesure »');
while (await page.locator('.pia-s.on').count()) await page.locator('.pia-s.on').first().click();
const nRepas = appels.filter(a => a.action === 'repas').length;
await page.fill('#a-desc', 'riz'); await page.click('#a-envoi'); await page.waitForTimeout(200);
ok(/aucune IA choisie/.test(await texte('#pia-t')) && appels.filter(a => a.action === 'repas').length === nRepas, 'profil IA : aucune IA → analyse bloquée');
await page.click('nav button[data-vue="jour"]'); await page.click('nav button[data-vue="ajout"]');
if (await page.locator('#a-nouveau').count()) await page.click('#a-nouveau');
ok(/Profil IA : Défaut/.test(await texte('#pia-t')), 'profil IA : revient à Défaut après un changement d écran');
// invité autorisé à Haiku seulement
{ const pH = await (await navigateur.newContext({ ...devices['iPhone 13'], viewport: { width: 390, height: 844 } })).newPage();
  pH.on('pageerror', e => erreurs.push(e.message));
  const DH = JSON.parse(JSON.stringify(DATA)); DH.profil.role = 'utilisateur'; DH.profil.ia_payante = true; DH.profil.ia_haiku = true; DH.profil.ia_sonnet = false;
  await pH.route('https://app.test/**', r => r.fulfill({ status: 200, contentType: 'text/html', body: HTML }));
  await pH.route('https://api.test/**', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(DH) }));
  await pH.addInitScript(() => localStorage.setItem('suivi.config', JSON.stringify({ api: 'https://api.test/x', token: 't' })));
  await pH.goto('https://app.test/index.html'); await pH.waitForSelector('nav button');
  await pH.click('nav button[data-vue="ajout"]'); await pH.click('#pia-t'); await pH.waitForTimeout(100);
  ok(await pH.locator('.pia-l.lock').count() === 1 && await pH.locator('[data-pia-p="complexe"]').count() === 0 && /coupé par l’administrateur/.test(await pH.locator('.pia').innerText()), 'invité niveau Haiku : Sonnet verrouillé, pas de profil Complexe');
  ok(await pH.evaluate(() => piaListe().join()) === 'flash,lite,groq,haiku,gemma', 'invité niveau Haiku : Défaut garde Haiku en secours');
  ok(await pH.evaluate(() => !S.adm.sonde) && await pH.locator('#b-reglages.pt-al').count() === 0, 'invité : pas de lecture des alertes, pas de pastille');
  await pH.close(); }
secoursTest = false;

console.log('Pesées');
await vaProgres('poids');
await page.click('#pes-hist summary');
ok(/Toutes mes pesées \(5\)/.test(await texte('#pes-hist')) && (await page.locator('#pes-hist .pes-l .k').count()) === 5 && /100,0 kg/.test(await texte('#pes-hist .pes-l')), 'Corps : historique dépliable de toutes les pesées, la plus récente en haut');
await page.click('nav button[data-vue="courbes"]'); await page.click('[data-cong="poids"]');
ok(await page.locator('.vue.on .courbe-tabs').count() === 0 && /Variation par semaine/i.test(await texte('.vue.on')), 'Courbes > Poids : courbe et variation par semaine empilées, sans sous-onglets');
ok(await page.locator('.vue.on svg[aria-label="Variation hebdomadaire du poids"] rect[stroke-dasharray]').count() <= 1, 'Régulier ? : au plus une semaine « en cours »');

console.log('Ergonomie');
ok(JSON.stringify(await page.locator('nav button').evaluateAll(l => l.map(b => b.dataset.vue))) === JSON.stringify(['jour', 'ajout', 'courbes', 'journal', 'coach']) && /Progrès/.test(await texte('nav button[data-vue="courbes"]')), 'menu du bas : Jour, Ajouter, Progrès, Journal, Coach');
ok(await page.locator('#b-coach').count() === 0 && await page.locator('#b-maj').count() === 0 && await page.locator('#b-reglages').count() === 1, 'en-tête : Réglages seulement (plus de Coach ni d Actualiser)');
ok(await page.locator('.bandeau.compact').count() === 1 && !/métabolisme/.test(await texte('.bandeau')), 'en-tête compact hors écran Jour');
await vaCoach();
ok(await page.locator('.vue.on .coach-sug button').count() === 4 && /kcal restantes|dépassé ma cible/.test(await texte('.vue.on .coach-sug')), 'Coach : onglet du menu, 4 questions toutes prêtes');
ok(/Coach/.test(await texte('.bandeau h1')) && await page.locator('nav button[data-vue="coach"].on').count() === 1, 'Coach : titre Coach, onglet allumé');
{ const qs = async () => (await page.locator('.vue.on .coach-sug button').allInnerTexts()).map(x => x.replace(/\s+/g, ' '));
  const avant = await qs();
  ok(avant.length === 4 && new Set(avant).size === 4 && avant[0] === 'Fais-moi le bilan du mois en cours' && /kcal restantes|dépassé ma cible/.test(avant[1]), 'Coach : 4 questions toutes prêtes, toutes différentes, le bilan du mois en premier');
  const posee = avant[1];
  await page.locator('.vue.on .coach-sug button').nth(1).click(); await page.waitForSelector('.vue.on .coach-sug button');
  const apres = await qs();
  ok(apres.length === 4 && !apres.includes(posee) && new Set(apres).size === 4 && [0, 2, 3].every(i => apres.includes(avant[i])), 'Coach : la question touchée disparaît, une nouvelle prend sa place, les autres restent');
  // bilan du mois : chiffres calculés par l'appli joints à la question, la conversation n'affiche que la question
  const nB = appels.filter(a => a.action === 'conseil').length;
  await page.locator('.vue.on .coach-sug button').first().click(); await page.waitForSelector('.vue.on .coach-sug button');
  const qB = appels.filter(a => a.action === 'conseil').pop().question;
  ok(appels.filter(a => a.action === 'conseil').length === nB + 1 && /^Fais-moi le bilan du mois en cours\n\n\[Chiffres du mois calculés par l’appli, du 01\//.test(qB), 'Coach › bilan du mois : question envoyée avec les chiffres du mois');
  ok(['Poids : ', 'Alimentation : ', 'Pas : ', 'Crises de goutte : ', 'Alcool : '].every(x => qB.includes('\n' + x)) && /maintenant 100 kg \(pesée du \d\d\/\d\d\)|dernière pesée 100 kg/.test(qB) && /5 rubriques courtes, dans cet ordre : Poids, Alimentation, Pas, Goutte, Alcool/.test(qB), 'Coach › bilan du mois : poids (début, maintenant, écart), alimentation, pas, goutte, alcool, consigne des 5 rubriques');
  ok(!/Chiffres du mois/.test(await page.locator('.vue.on .bulle.moi').last().innerText()) && /Fais-moi le bilan du mois en cours/.test(await page.locator('.vue.on .bulle.moi').last().innerText()), 'Coach › bilan du mois : la bulle n affiche que la question');
  ok((await qs())[0] === 'Fais-moi le bilan du mois en cours', 'Coach › bilan du mois : reste en tête après avoir été posé');
  const nJ = Number((await page.evaluate(() => auj())).slice(8));
  ok(await page.locator('.vue.on .bulle.bm-b .bm').count() === 1 && await page.locator('.vue.on .bm .bm-svg polyline').count() === 1 && await page.locator('.vue.on .bm h3').count() >= 4 && /Bien vu/.test(await texte('.vue.on .bulle.bm-b .bm-txt')), 'Coach › bilan du mois : graphiques (poids, calories, pas, goutte et alcool) en tête de la réponse, puis le texte du coach');
  ok(await page.locator('.vue.on .bm-fr div').count() === nJ, 'Coach › bilan du mois : calendrier goutte et alcool, une case par jour du mois');
  ok(await page.evaluate(() => { const e = document.querySelector('.vue.on .bulle.bm-b'); return e.scrollWidth <= e.clientWidth + 1 && document.getElementById('defile').scrollWidth <= document.getElementById('defile').clientWidth; }), 'Coach › bilan du mois : aucun débordement');
  ok(await page.evaluate(() => { const f = JSON.parse(localStorage.getItem('suivi.chat') || '[]'); return f.some(m => m.bilan && m.bilan.n > 0); }), 'Coach › bilan du mois : graphiques gardés avec la conversation');
  for (let k = 0; k < 6; k++) { await page.locator('.vue.on .coach-sug button').first().click(); await page.waitForSelector('.vue.on .coach-sug button'); }
  const fin = await qs();
  ok(fin.length === 4 && new Set(fin).size === 4, 'Coach : toujours 4 questions différentes, même quand tout a été posé');
  await page.click('#c-vider');
  ok(JSON.stringify(await qs()) === JSON.stringify(avant), 'Coach : « Vider » remet les questions de départ'); }

console.log('Coach : réponses en graphiques (ponts et Sankey)');
{ ok(await page.locator('.vue.on #c-gr[aria-expanded="false"]').count() === 1 && await page.locator('.vue.on [data-cgr]').count() === 0 && /11 questions : écarts, provenance, goutte/.test(await texte('.vue.on #c-gr')), 'Coach › graphiques : accordéon « En graphiques » fermé par défaut (11 questions)');
  await page.click('.vue.on #c-gr');
  const grs = await page.locator('.vue.on .coach-gr button').allInnerTexts();
  ok(grs.length === 11 && /poids ce mois-ci/.test(grs[0]) && /week-end/.test(grs[1]) && /mois dernier/.test(grs[2]) && /^D’où viennent mes purines \?$/.test(grs[3]) && /mon sel/.test(grs[4]) && /sucres ajoutés/.test(grs[5]) && /graisses saturées/.test(grs[6]) && /Quels aliments m’apportent le plus de purines/.test(grs[7]) && /mange le plus/.test(grs[8]) && /Alcool, purines et crises/.test(grs[9]) && /crises de goutte/.test(grs[10]), 'Coach › graphiques : une fois ouvert, 11 questions dans l ordre');
  ok(JSON.stringify(await page.locator('.vue.on .coach-gr-t').allInnerTexts()) === JSON.stringify(['COMPRENDRE UN ÉCART', 'D’OÙ ÇA VIENT', 'GOUTTE']) && await page.locator('.vue.on .coach-gr.gtt button').count() === 2, 'Coach › graphiques : 3 groupes (écarts, provenance, goutte)');
  await page.click('.vue.on #c-gr'); ok(await page.locator('.vue.on [data-cgr]').count() === 0, 'Coach › graphiques : l accordéon se referme'); await page.click('.vue.on #c-gr');
  await page.click('nav button[data-vue="jour"]'); await vaCoach();
  ok(await page.locator('.vue.on #c-gr[aria-expanded="false"]').count() === 1 && await page.locator('.vue.on [data-cgr]').count() === 0, 'Coach › graphiques : ouvert, puis on quitte le Coach et on revient : l accordéon est refermé');
  await page.click('.vue.on #c-gr');
  ok(await page.locator('.vue.on .coach-sug button').count() === 4, 'Coach › graphiques : les 4 questions toutes prêtes ne changent pas');
  // calculs de l'appli, sur les données fictives (2 repas par jour, poulet = volaille 225 mg le midi)
  ok(await page.evaluate(async () => { const r = await grPoids(S.data); if (r.vide) return /deux pesées/.test(r.vide);
    const it = r.g.items, v = x => x[1]; return it.length === 4 && Math.abs(v(it[0]) + v(it[1]) + v(it[2]) - v(it[3])) < 0.11 && /Écart cumulé aux besoins : −\d/.test(r.txt) && /7 000 kcal = 1 kg/.test(r.txt); }), 'Coach › pont du poids : début + calories (écart aux besoins ÷ 7 000) + reste = poids de fin');
  ok(await page.evaluate(async () => { const r = await grWeekend(S.data); if (r.vide) return false;
    const it = r.g.items, last = it[it.length - 1], somme = it.slice(0, -1).reduce((t, x) => t + x[1], 0); return last[0] === 'Semaine' && last[1] === somme && it.some(x => x[0] === 'Samedi') && /Lundi au vendredi/.test(r.txt); }), 'Coach › pont du week-end : lundi-vendredi + samedi + dimanche = semaine (week-end d avant si celui-ci n a pas encore de repas)');
  ok(await page.evaluate(async () => { const r = await grMois(S.data); if (r.vide) return /3 journées complètes/.test(r.vide);
    const it = r.g.items, run = it.slice(0, -1).reduce((t, x) => t + x[1], 0); return it[it.length - 1][1] === run && it.slice(1, -1).every(x => ['Matin', 'Midi', 'En-cas', 'Soir', 'Autre'].includes(x[0])); }), 'Coach › pont mois contre mois dernier : variations par repas qui s additionnent');
  ok(await page.evaluate(async () => { const r = await grPurSemaine(S.data), f = r.g.F[0], a = f.al[0]; return !r.vide && r.g.t === 'treemap' && r.g.u === 'mg' && r.g.F.length === 1 && f.nom === 'Volaille' && f.c === 'var(--over)' && /^100 % · \d+ mg\/j$/.test(f.t) && a[0] === 'Blanc de poulet' && a[1] % 225 === 0 && /Par aliment : Blanc de poulet \d/.test(r.txt); }), 'Coach › treemap provenance des purines : un bloc par famille (volaille, 100 %), ses aliments en liste');
  ok(await page.evaluate(async () => { const r = await grCrises(S.data); return !r.vide && r.g.R.length === 1 && /^Crise du \d\d\/\d\d$/.test(r.g.R[0][0]) && r.g.L[0][0] === 'Volaille' && /3 jours avant/.test(r.txt); }), 'Coach › Sankey avant les crises : familles des 3 jours avant → la crise');
  ok(await page.evaluate(async () => { const r = await grMangePlus(S.data), F = r.g.F, v = F.find(f => f.nom === 'Volaille'), l = F.find(f => f.nom === 'Laitages');
    return !r.vide && r.g.t === 'treemap' && r.g.u === 'kcal' && F.length === 4 && v && v.c === 'var(--over)' && l && l.c === 'var(--peu)' && l.al[0][0] === 'Yaourt nature' && F.every(f => / kcal\/j$/.test(f.t)) && Math.round(F.reduce((t, f) => t + f.v, 0)) > 0 && /Aliments : \D+ \d/.test(r.txt); }), 'Coach › treemap ce que je mange : un bloc par famille (part et kcal/j), couleur selon les purines, aliments de chaque famille');
  ok(await page.evaluate(async () => { const r = await grTopAliments(S.data), g = r.g;
    return !r.vide && g.t === 'treemap' && g.sel === 'purines_risque' && Object.keys(g.V).join() === 'purines_risque,sodium' && g.V.purines_risque.F[0].al[0][0] === 'Blanc de poulet' && /^100 %/.test(g.V.purines_risque.F[0].t) && /Purines à risque des 30 derniers jours : \d/.test(r.txt); }), 'Coach › treemap des purines par famille puis aliment, avec le sel en second choix (sucres ajoutés absents des données)');
  ok(await page.evaluate(() => { const L0 = Array.from({ length: 12 }, (_, k) => ({ nom: 'Aliment ' + k, fam: ['abats', 'petits_poissons', 'poisson_gras', 'poisson_blanc', 'fruits_de_mer', 'viande_rouge', 'porc', 'volaille', 'charcuterie', 'oeuf', 'laitier', 'legumes'][k], v: 1000 - k * 50, n: 1 })); L0.nj = 10;
    const F = grBlocs(L0, L0.reduce((t, a) => t + a.v, 0), 'mg', grCoulPur), t = document.createElement('div'); t.innerHTML = htmlTreemap({ F: F, u: 'mg', titre: 'x' }, 0, 8); const T = [...t.querySelectorAll('text')].map(x => x.textContent);
    return F.length === 9 && F[8].nom === 'Le reste' && F[8].al.length === 4 && t.querySelectorAll('g[data-gtf]').length === 9 && T.length >= 9 && T.every(x => x.length <= 40) && /Le reste/.test(t.querySelector('.tm-fl-t').textContent) && t.querySelectorAll('.tm-fl-r').length === 4 && !t.querySelector('.gr-aussi'); }), 'Coach › treemap : 8 familles au plus (puis « Le reste »), libellés courts, la famille choisie listée dessous');
  ok(await page.evaluate(async () => { const r = await grProv(S.data, 'sodium'), s = await grProv(S.data, 'satures');
    return !r.vide && r.g.t === 'treemap' && r.g.titre === 'Sodium, 7 jours' && r.g.F.flatMap(f => f.al).length === 4 && r.g.F.every(f => / mg\/j$/.test(f.t)) && /repère \d/.test(r.g.sous[2]) && /Sodium des 7 derniers jours : \d/.test(r.txt) && /^Graisses saturées : rien de relevé/.test(s.vide); }), 'Coach › treemap provenance : sel (mg) par famille puis aliment, avec le repère ; message si le nutriment manque (saturées)');
  ok(await page.evaluate(async () => { const r = await grLien(S.data), a0 = auj(), c = S.data.crises[0].date;
    const V = S.data.jours.filter(j => j.date >= plusJours(a0, -90) && j.date < a0 && j.repas > 0 && j.alcool !== null && j.alcool !== undefined && j.alcool !== '');
    const nc = V.filter(j => c > j.date && c <= plusJours(j.date, 3)).length, sF = r.g.F.reduce((t, f) => t + f[2], 0), iC = r.g.R.findIndex(x => /Crise/.test(x[0]));
    return !r.vide && r.g.u === 'j' && sF === V.length && r.g.F.filter(f => f[1] === iC).reduce((t, f) => t + f[2], 0) === nc && r.g.L.every(x => ['Alcool + purines', 'Alcool seul', 'Purines hautes', 'Ni l’un ni l’autre'].includes(x[0])) && /tendance, pas de preuve/.test(r.txt); }), 'Coach › Sankey alcool, purines et crises : chaque jour suivi classé, ceux suivis d une crise dans les 3 jours comptés');
  ok(await page.evaluate(async () => { const d = JSON.parse(JSON.stringify(S.data)); d.journal.forEach(l => { l.aliments = []; }); d.journal_depuis = ''; return /rien de relevé/.test((await grPurSemaine(d)).vide) && /Aucune crise/.test((await grCrises(Object.assign(d, { crises: [] }))).vide) && /Aucune crise de goutte sur les 90/.test((await grLien(d)).vide); }), 'Coach › graphiques : message clair quand les données manquent (pas d appel à l IA)');
  ok(await page.evaluate(() => { const h = svgSankey({ u: 'mg', L: [['A', 'red'], ['B', 'blue'], ['C', 'green']], R: [['X', 'red']], F: [[0, 0, 1000], [1, 0, 5], [2, 0, 3]] }), t = document.createElement('div'); t.innerHTML = h;
    const r = [...t.querySelectorAll('rect')].slice(0, 3).map(x => [+x.getAttribute('y'), +x.getAttribute('height')]); return r.every(x => x[1] >= 24) && r[1][0] >= r[0][0] + r[0][1] && r[2][0] >= r[1][0] + r[1][1]; }), 'Coach › Sankey : un petit nœud garde une hauteur lisible, sans chevauchement');
  // parcours : la question part avec les chiffres, la réponse montre le graphique puis le texte du coach
  const nC = appels.filter(a => a.action === 'conseil').length;
  await page.locator('.vue.on [data-cgr="D’où viennent mes purines ?"]').click(); await page.waitForSelector('.vue.on .bulle.bm-b .gr-treemap');
  const qG = appels.filter(a => a.action === 'conseil').pop().question;
  ok(appels.filter(a => a.action === 'conseil').length === nC + 1 && /^D’où viennent mes purines \?\n\n\[Chiffres calculés par l’appli/.test(qG) && /Purines à risque des 7 derniers jours : \d/.test(qG) && /UN conseil concret/.test(qG), 'Coach › graphiques : question envoyée avec les chiffres calculés et la consigne');
  ok(/Purines à risque, 7 jours/.test(await texte('.vue.on .bulle.bm-b .bm h3')) && /Bien vu/.test(await texte('.vue.on .bulle.bm-b .bm-txt')) && !/Chiffres calculés/.test(await page.locator('.vue.on .bulle.moi').last().innerText()), 'Coach › graphiques : graphique en tête de la réponse, puis le texte du coach ; la bulle n affiche que la question');
  ok(await page.evaluate(() => JSON.parse(localStorage.getItem('suivi.chat') || '[]').some(m => m.graphe && m.graphe.t === 'treemap')), 'Coach › graphiques : graphique gardé avec la conversation');
  const ordre = [['Mon poids', 'poids'], ['Combien', 'weekend'], ['Ce mois-ci', 'mois'], ['D’où vient mon sel', 'sel'], ['Alcool, purines', 'lien'], ['Avant mes crises', 'crises'], ['Qu’est-ce que je mange', 'mange'], ['Quels aliments', 'top']];
  for (const [q, nom] of ordre) {
    await page.locator('.vue.on [data-cgr^="' + q + '"]').click(); await page.waitForSelector('.vue.on #c-envoi:not([disabled])');
    if (process.env.CAPTURE) await page.locator('.vue.on .bulle.coach').last().screenshot({ path: 'maquettes/v111_gr_' + nom + '.png' }); }
  ok(await page.locator('.vue.on .bulle.bm-b .gr-pont').count() + await page.locator('.vue.on .bulle.bm-b .gr-sankey').count() >= 4 && await page.locator('.vue.on .bulle.bm-b .gr-treemap').count() === 4, 'Coach › graphiques : ponts, Sankey et treemaps affichés dans la conversation');
  const top = page.locator('.vue.on .bulle.bm-b').last();
  ok(/Purines à risque, 30 jours/.test(await top.locator('h3').innerText()) && await top.locator('[data-gtm]').count() === 2, 'Coach › treemap des purines : sélecteur Purines / Sel dans la réponse');
  await top.locator('[data-gtm$=":sodium"]').click();
  ok(/Sodium, 30 jours/.test(await page.locator('.vue.on .bulle.bm-b').last().locator('h3').innerText()) && await page.evaluate(() => JSON.parse(localStorage.getItem('suivi.chat') || '[]').some(m => m.graphe && m.graphe.sel === 'sodium')), 'Coach › treemap : le sélecteur passe au sel et le choix est gardé');
  { const b = () => page.locator('.vue.on .bulle.bm-b').last();
    ok(/Touche une famille/.test(await b().innerText()) && await b().locator('.tm-fl').count() === 0, 'Coach › treemap : au départ, les familles seulement');
    await b().locator('g[data-gtf]').first().click();
    ok(await b().locator('.tm-fl').count() === 1 && await b().locator('.tm-fl-r').count() >= 1 && await b().locator('g[data-gtf] rect[stroke]').count() === 1, 'Coach › treemap : toucher une famille l entoure et liste ses aliments dessous');
    await b().locator('g[data-gtf]').first().click();
    ok(await b().locator('.tm-fl').count() === 0, 'Coach › treemap : toucher à nouveau la famille referme la liste'); }
  ok(await page.evaluate(() => [...document.querySelectorAll('.vue.on .bulle.bm-b')].every(e => e.scrollWidth <= e.clientWidth + 1) && document.getElementById('defile').scrollWidth <= document.getElementById('defile').clientWidth), 'Coach › graphiques : aucun débordement horizontal');
  await page.click('#c-vider'); }
ok(await page.evaluate(async () => { const d = JSON.parse(JSON.stringify(S.data)), m0 = auj().slice(0, 8) + '01'; d.journal_depuis = ''; d.crises = [{ id: 'x', date: m0, articulation: 'gros orteil', intensite: 4, duree: 3 }, { id: 'y', date: auj(), articulation: 'cheville', intensite: 2, duree: null }]; d.poids = [{ date: plusJours(m0, -2), poids: 102 }, { date: auj(), poids: 100.4 }];
  const b = await bilanMois(d), t = b.txt, h = carteBilan(b.g), nC = (h.match(/<div class="cr">/g) || []).length, n = b.g.n;
  if (!(b.g.cr[0][1] === 3 && b.g.po.length === 2 && b.g.po[0][0] === 1 && nC === new Set([1, 2, 3].filter(i => i <= n).concat([n])).size)) return false; return /Poids : début du mois 102 kg \(pesée du \d\d\/\d\d\), maintenant 100,4 kg \(pesée du \d\d\/\d\d\), écart -1,6 kg\./.test(t) && /Crises de goutte : 2 \(le 01\/\d\d, gros orteil, intensité 4\/5, 3 jours ; le \d\d\/\d\d, cheville, intensité 2\/5, durée non renseignée\), 3 jours de crise au total\./.test(t); }), 'Coach › bilan du mois : écart de poids depuis la pesée du début du mois, crises avec leur durée');
{ await page.locator('.vue.on .coach-sug button').first().click(); await page.waitForSelector('.vue.on .coach-sug button');
  ok(await page.locator('.vue.on .bulle.moi').count() === 1 && /suivi\.chat/.test(await page.evaluate(() => Object.keys(localStorage).join(' '))), 'Coach : une question posée, conversation visible et mémorisée');
  await page.click('nav button[data-vue="journal"]'); await vaCoach();
  ok(await page.locator('.vue.on .bulle').count() === 0 && await page.evaluate(() => !Object.keys(localStorage).some(k => /chat/.test(k) && localStorage.getItem(k) && localStorage.getItem(k) !== '[]')), 'Coach : quitter par la barre du bas efface la conversation (écran et mémoire)');
  await page.locator('.vue.on .coach-sug button').first().click(); await page.waitForSelector('.vue.on .coach-sug button');
  await page.click('#b-reglages'); await page.click('#b-reglages');
  ok(await page.locator('.vue.on .bulle.moi').count() === 1, 'Coach : ouvrir puis fermer les Réglages garde la conversation');
  await page.click('#c-vider'); }
await page.click('nav button[data-vue="jour"]');
ok(!/métabolisme|besoins/.test(await texte('.bandeau')) && /Seche -600/.test(await texte('.bandeau')) && /reste \d/.test(await texte('.vue.on .repas-liste')), 'Jour : en-tête allégé (pastille Sèche, plus de chiffres), « reste » par repas');
ok(await page.evaluate(() => { const b = document.querySelector('.bandeau.une'), q = b && b.querySelector('.qui'); if (!q) return false; const h = q.getBoundingClientRect().height, t = [q.querySelector('h1'), q.querySelector('.badge'), q.querySelector('#b-reglages')].map(e => e.getBoundingClientRect()); return h <= 40 && t.every(x => x.height > 0 && Math.abs((x.top + x.bottom) / 2 - (t[0].top + t[0].bottom) / 2) < 8) && b.scrollWidth <= b.clientWidth; }) && await page.locator('#b-reglages[aria-label="Réglages"] .ic').count() === 1, 'Jour : en-tête sur une ligne (prénom, date, pastille, roue Réglages), sans débordement');
await page.click('#b-reglages');
ok(/Mes chiffres/.test(await texte('.vue.on')) && /100,0 kg/.test(await texte('.chif')) && /1 ?900/.test(await texte('.chif')) && /2 ?700/.test(await texte('.chif')), 'Réglages : poids, cible, métabolisme et besoins dans « Mes chiffres »');
await page.click('#b-reglages');
await page.click('nav button[data-vue="journal"]');
await page.fill('#jn-q', 'poulet'); await page.waitForTimeout(300);
ok(await page.locator('#jn-semaines').isHidden() && /résultat/.test(await texte('#jn-res')) && await page.locator('#jn-res .jn-rl').count() > 0, 'Journal : recherche par aliment');
const nJ2 = appels.filter(a => a.action === 'journal').length;
// selon le jour de la semaine, la semaine la plus ancienne a déjà été chargée plus haut : plus rien à chercher
if (await page.locator('#jn-loin').count()) {
  await page.click('#jn-loin'); await page.waitForTimeout(600);
  ok(appels.filter(a => a.action === 'journal').length === nJ2 + 1, 'Journal : chercher plus loin charge 8 semaines');
} else {
  const tout = await page.evaluate(() => { const j = S.data.journal.map(r => r.date).sort()[0], p = S.data.jours.map(x => x.date).sort()[0]; return j <= p; });
  ok(tout, 'Journal : tout l historique déjà chargé, pas de bouton « plus loin »');
}
await page.fill('#jn-q', ''); await page.dispatchEvent('#jn-q', 'input');
ok(await page.locator('[data-jf]').count() === 5 && /Au-dessus de la cible/.test(await texte('.jn-f')), 'Journal : 5 filtres (purines, alcool, saturés, sodium, au-dessus de la cible)');
{ // deux jours terminés forcés au-dessus de la cible (2 100) : +380 et +550 ; le jour en cours ne compte jamais
  const j1 = DATA.jours.find(j => j.date === jour(-3)), j2 = DATA.jours.find(j => j.date === jour(-5)), j0 = DATA.jours.find(j => j.date === jour(0));
  const sauve = [j1, j2, j0].map(j => j && j.kcal);
  j1.kcal = 2480; j2.kcal = 2650; if (j0) j0.kcal = 3000;
  await page.reload(); await page.waitForSelector('nav button'); await page.click('nav button[data-vue="journal"]');
  await page.click('[data-jf="cib"]'); await page.waitForTimeout(100);
  const att = DATA.jours.filter(j => j.date < jour(0) && j.kcal > j.cible);
  ok(att.length === 2 && await page.locator('#jn-res .jn-rl').count() === 2 && /2 jours sur \d+ au-dessus/.test(await texte('#jn-res .jn-res-t')), 'Journal : au-dessus de la cible = un jour par ligne, jour en cours exclu');
  ok(/2.480 \/ 2.100 kcal\s*\+380/.test(await texte('#jn-res .jn-rl')), 'Journal : écart « +380 » affiché, le plus récent en premier');
  await page.click('[data-jtri="haut"]'); await page.waitForTimeout(100);
  ok(/\+550/.test(await texte('#jn-res .jn-rl')), 'Journal : tri « Plus élevés » met le plus gros dépassement en premier');
  await page.fill('#jn-q', 'zzzintrouvable'); await page.dispatchEvent('#jn-q', 'input');
  ok(/Aucun jour au-dessus de ta cible avec ce plat/.test(await texte('#jn-res')), 'Journal : texte + au-dessus de la cible, aucun jour pour un plat inconnu');
  await page.fill('#jn-q', ''); await page.dispatchEvent('#jn-q', 'input');
  const dx = await page.evaluate(() => { const x = document.getElementById('defile'); return x.scrollWidth - x.clientWidth; });
  ok(dx <= 0, 'Journal : au-dessus de la cible, pas de débordement horizontal');
  await page.click('[data-jf="cib"]');
  ok(await page.locator('#jn-semaines').isVisible(), 'Journal : filtre au-dessus de la cible retiré, semaines de retour');
  j1.kcal = sauve[0]; j2.kcal = sauve[1]; if (j0) j0.kcal = sauve[2];
  await page.reload(); await page.waitForSelector('nav button'); await page.click('nav button[data-vue="journal"]'); }
await page.click('[data-jf="alc"]');
ok(await page.locator('#jn-res .jn-al').count() > 0 && (await page.locator('#jn-res .jn-al .q').allInnerTexts()).every(t => /^Vin rouge/.test(t)) && /verre/.test(await texte('#jn-res')), 'Journal : filtre alcool = la boisson seule, pas le repas');
await page.click('[data-jf="pur"]');
const purs = await page.locator('#jn-res .jn-al .q').allInnerTexts();
ok(purs.length > 0 && purs.every(t => /^Blanc de poulet/.test(t)) && /225 mg/.test(await texte('#jn-res')), 'Journal : purines élevées = l aliment seul (poulet), pas le riz');
await page.click('[data-jtri="haut"]'); await page.waitForTimeout(100);
ok(await page.locator('[data-jtri="haut"].on').count() === 1 && await page.locator('#jn-res .jn-al').count() === purs.length, 'Journal : tri « Plus élevés »');
await page.click('[data-jf="na"]');
ok(/0 aliment/.test(await texte('#jn-res')), 'Journal : sodium élevé, rien au-dessus de 600 mg');
await page.click('[data-jf="na"]');
ok(await page.locator('#jn-semaines').isVisible(), 'Journal : filtre retiré, semaines de retour');
ok(await page.locator('.vue.on #sia-t').count() === 0, 'Journal : plus de graphique des IA (passé dans Réglages › Appli)');
await page.click('#b-reglages'); await page.click('[data-rg="appli"]');
ok(/30 jours · 13 repas · 1 payant ≈ 1 ct/.test(await texte('#sia-t')) && await page.locator('.sia-b').count() === 0, 'Journal : graphique des IA replié, résumé 30 jours');
await page.click('#sia-t');
ok(await page.locator('.sia-b').count() === 3 && /Gemini Flash/.test(await texte('.sia-b')) && await page.locator('.sia-b.pay').count() === 1, 'Journal : une barre par IA, Claude Haiku en payant');
await page.click('[data-siab="claude"]');
ok(/Claude Haiku : 1 repas sur 13/.test(await texte('.sia-d')), 'Journal : toucher une barre donne le détail');
await page.click('[data-siap="7"]');
ok(/7 jours/.test(await texte('#sia-t')) && /sans l’info/.test(await texte('.sia-p')) === false, 'Journal : période 7 jours');
await page.click('[data-siap="0"]');
ok(/2 sans l’info/.test(await texte('.sia-p')), 'Journal : repas anciens sans IA signalés');
await page.click('#sia-t');
await page.evaluate(d => { S.data.ia_jours.push({ d, c: { manuel: 4, 'code-barres': 2 } }); S.jn.iaPer = 30; S.jn.iaOuv = true; rendre(); }, jour(-1));
ok(await page.locator('.sia-g').count() === 2 && /Sans IA · 6 repas/.test(await texte('.sia-c')) && await page.locator('.sia-b.hors').count() === 2, 'Journal : plats hors IA (manuel, code-barres) montrés à part');
ok(/Analysés par une IA · 13 repas/.test(await texte('.sia-c')), 'Journal : le total IA ne compte pas les plats hors IA');
ok(/non enregistrée n’apparaît pas/.test(await texte('.sia-p')), 'Journal : la note précise que seuls les repas enregistrés sont comptés');
// analyses_jours (feuille Analyses) : toutes les analyses IA, enregistrées ou non, à partir de son premier jour
await page.evaluate(d => { S.data.analyses_jours = [{ d, c: { flash: 5, sonnet: 2 } }]; rendre(); }, jour(-2));
ok(/Analysés par une IA · 14 repas/.test(await texte('.sia-c')) && await page.locator('[data-siab="sonnet"].pay').count() === 1 && await page.locator('[data-siab="claude"]').count() === 0, 'Journal : barres des IA tirées de analyses_jours depuis son 1er jour, ia_jours avant');
ok(/Sans IA · 6 repas/.test(await texte('.sia-c')), 'Journal : manuel et code-barres toujours tirés de ia_jours');
ok(new RegExp('Depuis le ' + jour(-2).slice(8, 10) + '/' + jour(-2).slice(5, 7) + ', les barres des IA comptent toutes les analyses, même non enregistrées').test(await texte('.sia-p')), 'Journal : la note dit que les analyses non enregistrées sont comptées');
await page.evaluate(() => { S.data.analyses_jours = []; rendre(); });
ok(/Analysés par une IA · 13 repas/.test(await texte('.sia-c')) && /non enregistrée n’apparaît pas/.test(await texte('.sia-p')), 'Journal : feuille Analyses vide → repli sur ia_jours');
await page.evaluate(() => { delete S.data.analyses_jours; rendre(); });
ok(/Analysés par une IA · 13 repas/.test(await texte('.sia-c')), 'Journal : ancien workflow (sans analyses_jours) → comme avant');
await page.evaluate(async () => { S.data.analyses_jours = []; await appel({ action: 'menu', photo: 'QUJD' }); rendre(); });
ok(/Analysés par une IA · 14 repas/.test(await texte('.sia-c')) && /Depuis le/.test(await texte('.sia-p')), 'Journal : une analyse réussie apparaît tout de suite, sans rechargement');
await page.evaluate(async () => { delete S.data.analyses_jours; await appel({ action: 'menu', photo: 'QUJD' }); rendre(); });
ok(/Analysés par une IA · 13 repas/.test(await texte('.sia-c')), 'Journal : ancien workflow, rien de compté localement');
await page.click('#sia-t');
await page.click('#b-reglages');

console.log('Inscription par invitation');
const pi = await (await navigateur.newContext({ ...devices['iPhone 13'], viewport: { width: 390, height: 844 } })).newPage();
pi.on('pageerror', e => erreurs.push(e.message));
await pi.route('https://app.test/**', r => r.fulfill({ status: 200, contentType: 'text/html', body: HTML }));
await pi.route('https://api.test/**', async r => { const q = JSON.parse(r.request().postData() || '{}'); appels.push(q);
  if (q.action === 'invite') return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(q.profil ? { ok: true, token: 'TOKNEUF' } : { ok: true, besoin_profil: true, prenom: 'Hugo' }) });
  return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(DATA) }); });
await pi.goto('https://app.test/index.html#invite=ABCD-EFGH&api=' + encodeURIComponent('https://api.test/x'));
await pi.waitForSelector('#w-copier');
ok(/ABCD-EFGH/.test(await pi.locator('.ins-code').innerText()), 'lien ouvert dans Safari : page d accueil avec le code');
ok(await pi.locator('#w-ici').count() === 0 && /appli installée/.test(await pi.locator('.ins').innerText()), 'iPhone hors appli installée : pas de « Continuer ici », avertissement');
// filet : compte créé quand même hors de l'appli installée (iPhone) → copier l'accès pour l'appli
await pi.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'https://app.test' });
await pi.evaluate(() => { S.ins = nouvelleIns({ code: 'ABCD-EFGH', api: 'https://api.test/x' }); entrer({ token: 'abcdefghijkmnpqrstuvwxyz', prenom: 'Hugo' }); });
await pi.waitForSelector('#a-copier'); await pi.click('#a-copier'); await pi.waitForTimeout(100);
const accesCopie = await pi.evaluate(() => navigator.clipboard.readText());
ok(/#acces=abcdefghijkmnpqrstuvwxyz&api=/.test(accesCopie) && /Hugo/.test(await pi.locator('.ins h1').innerText()), 'compte créé hors appli : accès copié pour l appli installée');
await pi.close();
// appli installée (écran d'accueil) : coller l'accès copié → connecté
const pInst = await (await navigateur.newContext({ ...devices['iPhone 13'], viewport: { width: 390, height: 844 } })).newPage();
pInst.on('pageerror', e => erreurs.push(e.message));
await pInst.addInitScript(() => { Object.defineProperty(navigator, 'standalone', { get: () => true }); });
await pInst.route('https://app.test/**', r => r.fulfill({ status: 200, contentType: 'text/html', body: HTML }));
await pInst.route('https://api.test/**', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(DATA) }));
await pInst.goto('https://app.test/index.html'); await pInst.waitForSelector('#i-inv'); await pInst.click('#i-inv');
await pInst.fill('#i-code', accesCopie); await pInst.click('#i-suite'); await pInst.waitForSelector('nav button');
ok(JSON.parse(await pInst.evaluate(() => localStorage.getItem('suivi.config'))).token === 'abcdefghijkmnpqrstuvwxyz', 'appli installée : accès collé, connecté sans nouveau lien');
await pInst.close();
// Android ou ordinateur : « Continuer ici » reste (la mémoire est partagée)
const pd = await (await navigateur.newContext({ ...devices['Pixel 7'] })).newPage();
await pd.route('https://app.test/**', r => r.fulfill({ status: 200, contentType: 'text/html', body: HTML }));
await pd.goto('https://app.test/index.html#invite=ABCD-EFGH&api=' + encodeURIComponent('https://api.test/x')); await pd.waitForSelector('#w-copier');
ok(await pd.locator('#w-ici').count() === 1, 'Android : « Continuer ici sans installer » toujours proposé');
await pd.close();
// inscription normale dans l'appli installée (iPhone)
const pj = await (await navigateur.newContext({ ...devices['iPhone 13'], viewport: { width: 390, height: 844 } })).newPage();
pj.on('pageerror', e => erreurs.push(e.message));
await pj.addInitScript(() => { Object.defineProperty(navigator, 'standalone', { get: () => true }); });
let dejaServi = false;
await pj.route('https://app.test/**', r => r.fulfill({ status: 200, contentType: 'text/html', body: HTML }));
await pj.route('https://api.test/**', async r => { const q = JSON.parse(r.request().postData() || '{}'); appels.push(q);
  if (q.action === 'invite' && dejaServi) return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: false, erreur: 'Ce code a déjà servi. Demande un nouveau lien.' }) });
  if (q.action === 'invite') return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(q.profil ? { ok: true, token: 'TOKNEUF' } : { ok: true, besoin_profil: true, prenom: 'Hugo' }) });
  return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(DATA) }); });
await pj.goto('https://app.test/index.html'); await pj.waitForSelector('#i-inv'); await pj.click('#i-inv');
dejaServi = true; await pj.fill('#i-code', 'https://app.test/index.html#invite=ABCD-EFGH&api=' + encodeURIComponent('https://api.test/x')); await pj.click('#i-suite'); await pj.waitForSelector('.alerte');
ok(/existe sûrement déjà/.test(await pj.locator('.alerte').innerText()) && /reconnexion/.test(await pj.locator('.alerte').innerText()), 'code déjà servi : message qui explique quoi faire');
dejaServi = false;
const pi2 = pj;
await pi2.click('#i-suite'); await pi2.waitForSelector('#i-creer');
ok((await pi2.inputValue('#i-prenom')) === 'Hugo', 'code vérifié : formulaire de profil prérempli');
await pi2.click('#i-creer'); await pi2.waitForTimeout(100);
ok(/sexe|homme/i.test(await pi2.locator('.alerte').innerText()), 'profil incomplet : message clair');
await pi2.click('[data-isx="H"]'); await pi2.fill('[data-if="age"]', '22'); await pi2.fill('[data-if="taille"]', '178'); await pi2.fill('[data-if="poids"]', '68,5'); await pi2.click('[data-iob="prise"]');
await pi2.click('#i-creer'); await pi2.waitForSelector('nav button');
const iv = appels.filter(a => a.action === 'invite').pop();
ok(iv.profil && iv.profil.objectif === 'prise' && iv.profil.ecart_kcal === 300 && iv.profil.poids === 68.5, 'profil envoyé avec objectif et écart');
ok(JSON.parse(await pi2.evaluate(() => localStorage.getItem('suivi.config'))).token === 'TOKNEUF' && (await pi2.evaluate(() => location.hash)) === '', 'compte créé : code enregistré, lien effacé');
await pi2.close();

console.log('Photos');
await vaProgres('corps', 'photos');
ok(await page.locator('#k-ph-import').count() === 1, 'Photos : bouton « depuis la photothèque »');
await page.setInputFiles('#k-ph-fichier', { name: 'p.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAAIAAgDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwCOiiivmj7A/9k=', 'base64') });
await page.waitForSelector('.cam-imp', { timeout: 5000 });
ok(await page.inputValue('#cam-date') === jour(0) && /inconnue/.test(await texte('.cam-imp')), 'Photos : import sans date dans la photo → date du jour à vérifier');
await page.click('[data-cimp="profil"]'); await page.fill('#cam-date', jour(-3)); await page.dispatchEvent('#cam-date', 'change'); await page.click('#cam-retourner'); await page.waitForTimeout(200);
ok(await page.locator('#cam-comparer').isDisabled() && /Pas de photo avant/.test(await texte('#cam-comparer')), 'Photos : « Comparer » grisé sans photo précédente');
await page.click('#cam-recadrer'); await page.waitForTimeout(200);
ok(await page.locator('#rc-cadre').count() === 1 && /pas de photo précédente/.test(await texte('#cam-hote .scan-haut')), 'Photos : recadrage d une photo importée');
await page.locator('#rc-z').fill('1.5'); await page.click('#rc-ok'); await page.waitForTimeout(200);
ok(await page.locator('#rc-cadre').count() === 0 && await page.locator('#cam-garder').count() === 1, 'Photos : recadrage validé, retour à la revue');
await page.click('#cam-garder'); await page.waitForTimeout(500);
const ph = appels.filter(a => a.action === 'photo').pop();
ok(ph && ph.type === 'profil' && ph.date === jour(-3) && ph.photo && /du \d\d\/\d\d enregistrée/.test(await texte('.vue.on .bien')), 'Photos : importée en profil, à la date choisie');

const nPh = appels.filter(a => a.action === 'photo').length;
await page.setInputFiles('#k-ph-fichier', { name: 'p2.jpg', mimeType: 'image/jpeg', buffer: (await page.evaluate(() => null), Buffer.from(appels.filter(a => a.action === 'photo').pop().photo, 'base64')) });
await page.waitForSelector('.cam-imp', { timeout: 5000 }); await page.click('#cam-fermer'); await page.waitForTimeout(200);
ok(await page.locator('#cam-hote').count() === 0 && appels.filter(a => a.action === 'photo').length === nPh, 'Photos : « Annuler » ferme sans rien enregistrer');

// gestion d'une photo : vignettes, volet, remplacer (photothèque), changer la date, supprimer
const imgPh = Buffer.from(appels.filter(a => a.action === 'photo').pop().photo, 'base64');
await page.setInputFiles('#k-ph-fichier', { name: 'p3.jpg', mimeType: 'image/jpeg', buffer: imgPh });
await page.waitForSelector('.cam-imp', { timeout: 5000 }); await page.click('[data-cimp="profil"]'); await page.fill('#cam-date', jour(-1)); await page.dispatchEvent('#cam-date', 'change');
await page.click('#cam-garder'); await page.waitForTimeout(500);
ok(await page.locator('#k-vg [data-vg]').count() === 2 && /\(2\)/.test(await texte('.phv-t')), 'Photos : vignettes du type affiché');
await page.click(`#k-vg [data-vg="${jour(-1)}"]`); await page.waitForSelector('#ph-hote');
ok(await page.locator('#ph-hote [data-pa]').count() === 5 && /contour de la photo du/.test(await texte('#ph-hote')), 'Photos : volet avec les 5 actions');
const [choix] = await Promise.all([page.waitForEvent('filechooser'), page.click('[data-pa="biblio"]')]); await choix.setFiles({ name: 'p4.jpg', mimeType: 'image/jpeg', buffer: imgPh });
await page.waitForSelector('#cam-garder', { timeout: 5000 });
ok(await page.locator('.cam-imp').count() === 0 && /Remplace la photo de profil/.test(await texte('#cam-hote .scan-haut')) && /Comparer au/.test(await texte('#cam-comparer')), 'Photos : remplacement depuis la photothèque, date gardée, comparaison à la précédente');
await page.click('#cam-garder'); await page.waitForTimeout(500);
const rp = appels.filter(a => a.action === 'photo').pop();
ok(rp.date === jour(-1) && rp.type === 'profil' && /remplacée/.test(await texte('.vue.on .bien')), 'Photos : remplacée à la même date');
await page.click(`#k-vg [data-vg="${jour(-1)}"]`); await page.click('[data-pa="date"]'); await page.waitForSelector('#ph-nd');
await page.fill('#ph-nd', jour(-3)); ok(/sera remplacée/.test(await texte('#ph-nd-info')), 'Photos : changer la date prévient si le jour est déjà pris');
await page.fill('#ph-nd', jour(-2)); await page.click('[data-mod="oui"]'); await page.waitForTimeout(500);
const gd = appels.filter(a => a.action === 'photo_gerer').pop();
ok(gd && gd.op === 'date' && gd.nouvelle_date === jour(-2) && await page.locator(`#k-vg [data-vg="${jour(-2)}"]`).count() === 1, 'Photos : date changée');
await page.click(`#k-vg [data-vg="${jour(-2)}"]`); await page.click('[data-pa="suppr"]'); await page.waitForSelector('.modale');
await page.click('[data-mod="oui"]'); await page.waitForTimeout(500);
ok(appels.filter(a => a.action === 'photo_gerer').pop().op === 'suppr' && await page.locator('#k-vg [data-vg]').count() === 1 && /supprimée/.test(await texte('.vue.on .bien')), 'Photos : suppression confirmée');

// évolution animée (au moins 2 photos du type affiché)
await page.setInputFiles('#k-ph-fichier', { name: 'p5.jpg', mimeType: 'image/jpeg', buffer: imgPh });
await page.waitForSelector('.cam-imp', { timeout: 5000 }); await page.click('[data-cimp="profil"]'); await page.fill('#cam-date', jour(-6)); await page.dispatchEvent('#cam-date', 'change');
await page.click('#cam-garder'); await page.waitForTimeout(500);
ok(/2 photos/.test(await texte('#k-evo')), 'Photos : bouton « Voir l’évolution »');
await page.click('#k-evo'); await page.waitForFunction(() => !document.getElementById('evo-msg'), null, { timeout: 5000 });
await page.waitForTimeout(400);
ok(await page.locator('#evo-scene img[src]').count() === 2 && await page.evaluate(() => S.evo.lecture && S.evo.t >= 0), 'Photos : évolution chargée, lecture automatique');
await page.locator('#evo-t').fill('0.5'); await page.waitForTimeout(100);
ok(await page.evaluate(() => !S.evo.lecture && document.querySelectorAll('#evo-scene img')[1].style.opacity === '0.5'), 'Photos : curseur de temps en fondu continu');
await page.click('#evo-fermer'); ok(await page.locator('#evo-hote').count() === 0, 'Photos : évolution fermée');
await page.click(`#k-pdt [data-pdt="${jour(-6)}"]`); await page.waitForTimeout(150);
ok(await page.locator('#k-une').count() === 1 && await page.locator('#k-cmp').count() === 0, 'Photos : une date → une seule photo entière');
await page.click('#k-pdt [data-pdt=""]'); await page.waitForTimeout(150); ok(await page.locator('#k-cmp').count() === 1, 'Photos : retour avant / après');
await page.click('nav button[data-vue="jour"]'); await page.click('nav button[data-vue="courbes"]'); await page.waitForTimeout(150);
ok(await page.locator('#k-une').count() === 1 && /Profil/.test(await texte('#k-cmp-type .on')), 'Photos : au retour sur la page, dernière photo seule (de face, sinon de profil s il n y a pas de face)');

console.log('Coach : menu de 14 plats en 3 rubriques');
await vaCoach();
await page.evaluate(() => {
  const P = (nom, description, section, kcal, prot, lip, gluc, pu) => ({ nom, description, section, type: 'plat', kcal, prot, lip, gluc, purines_risque: pu, confiance: 'moyenne' });
  S.coach.fil.push({ role: 'coach', texte: 'Menu analysé : 14 plats lus.', menu: { tri: 'menu', ia: 'flash', note: '', illisible: [], plats: [
    P('FORMAGGIO CALDO', 'Pizzetta au chèvre chaud fondant, noisettes, carottes rôties, crumble Parmesan pesto', 'Salades', 780, 28, 48, 58, 30),
    P('BURRATINA & FREGOLA SARDA', 'Burratina, fregola sarda assaisonnée aux herbes, artichauts à la romaine', 'Salades', 690, 26, 40, 55, 20),
    P('CÉSAR BY VOLFONI', 'Poulet mariné au pesto et pané, gnocchis frits, Parmesan, salade romaine', 'Salades', 820, 45, 46, 55, 210),
    P('RIGATONI 3 TOMATES', 'Stracciatella, tomates cerise confites, tomates séchées', 'Pâtes & risotto', 720, 24, 28, 92, 25),
    P('SPAGHETTI ALLA CARBONARA TRADITIONNELLE', 'Guanciale (charcuterie italienne), Pecorino, jaune d\'œuf', 'Pâtes & risotto', 880, 34, 42, 90, 90),
    P('MAFALDINE AL TARTUFO', 'Sauce crémeuse aux champignons et à la truffe d\'été', 'Pâtes & risotto', 850, 22, 44, 90, 45),
    P('LASAGNE TRADITIONNELLE', 'Stracciatella, sauce al ragù (bolognaise), béchamel, Parmesan', 'Pâtes & risotto', 760, 38, 38, 66, 160),
    P('SPAGHETTI ALFREDO', 'Poulet mariné au pesto et pané, Parmesan, sauce crémeuse', 'Pâtes & risotto', 950, 46, 48, 85, 200),
    P('MAFALDINE SALMONE', 'Saumon, sauce crémeuse au citron, saumon fumé, citron confit, roquette', 'Pâtes & risotto', 870, 38, 42, 84, 250),
    P('RISOTTO CHAMPIGNONS & BURRATINA', 'Burratina, poêlée de pleurotes et champignons, sauce crémeuse au Parmesan', 'Pâtes & risotto', 780, 24, 38, 85, 50),
    P('POULET AL TARTUFO', 'Filet de poulet mariné thym et ail, sauce crémeuse aux champignons, purée de pomme de terre', 'Plats', 820, 52, 44, 52, 260),
    P('SAUMON VERDURE', 'Pavé de saumon mariné au pesto, sauce crémeuse au citron, poivrons grillés', 'Plats', 760, 44, 46, 40, 320),
    P('ESCALOPE MILANAISE', 'Escalope de veau panée, spaghetti à la sauce tomate, Parmesan', 'Plats', 900, 50, 40, 80, 200),
    P('TAGLIATA DE BŒUF', 'Bœuf Angus, sauce crémeuse au Parmesan, pommes de terre rôties', 'Plats', 880, 55, 50, 45, 300)] } });
  rendre();
});
const mn14 = page.locator('.mn-b').last();
ok(await mn14.evaluate(b => { const T = [...b.querySelectorAll('table.mn')]; return T.length === 3 && T.every(t => getComputedStyle(t).display === 'table' && t.tHead) && [...b.querySelectorAll('table.mn tbody tr')].every(tr => tr.cells.length === 7 && tr.cells[0].getBoundingClientRect().width > 110); }), 'menu 14 plats : chaque ligne a ses 7 colonnes, le nom du plat garde sa largeur');
ok(JSON.stringify(await mn14.locator('.mn-grp-t').allTextContents()) === JSON.stringify(['Salades3 plats', 'Pâtes & risotto7 plats', 'Plats4 plats']), 'menu 14 plats : un bloc par rubrique, dans l ordre de la carte, avec son nombre de plats');
ok(await mn14.evaluate(b => [...b.querySelectorAll('.mn-grp')].every(g => g.getBoundingClientRect().right <= b.getBoundingClientRect().right && g.querySelector('table').getBoundingClientRect().right <= g.getBoundingClientRect().right)), 'menu 14 plats : chaque tableau tient dans son bloc');
ok(await page.evaluate(() => document.getElementById('defile').scrollWidth - document.getElementById('defile').clientWidth) <= 0, 'menu 14 plats : pas de débordement horizontal');
const cs14 = await mn14.locator('.mn-cs').textContent();
console.log('    ' + cs14);
ok(/^Mon conseil : \S.* ou \S.*\)\./.test(cs14) && /Évite SAUMON VERDURE \(320 mg\)\./.test(cs14), 'menu 14 plats : conseil de 2 plats et plat à éviter');
await mn14.locator('[data-mtri$=":kcal"]').click();
ok(JSON.stringify(await page.locator('.mn-b').last().locator('.mn-grp').evaluateAll(l => l.flatMap(g => ['#' + g.querySelector('.mn-grp-t').firstChild.textContent].concat([...g.querySelectorAll('tbody tr')].map(tr => tr.cells[1].textContent))))) === JSON.stringify(['#Salades', '690', '780', '820', '#Pâtes & risotto', '720', '760', '780', '850', '870', '880', '950', '#Plats', '760', '820', '880', '900']), 'menu 14 plats : le tri se fait dans chaque rubrique');
await mn14.locator('[data-mtri$=":menu"]').click();
if (process.env.CAPTURE) { await page.evaluate(() => { const b = document.querySelectorAll('.mn-b'); b[b.length - 1].scrollIntoView(); }); await page.screenshot({ path: 'maquettes/v106_menu14.png' }); }
await page.evaluate(() => { S.coach.fil = []; rendre(); });

console.log('Coach : menus lus (historique)');
await vaCoach();
ok(await page.locator('#c-cam').count() === 0 && await page.locator('#c-photo').count() === 0 && !/Photo d’un menu/.test(await texte('.vue.on')), 'Coach : plus de photo de menu (déplacée dans Ajouter › Menu)');
await page.evaluate(async () => { const r = await appel({ action: 'menu', photo: 'x', mime: 'image/jpeg', ia_ordre: ['flash'] });
  S.coach.fil.push({ role: 'coach', texte: 'Menu analysé : 3 plats lus.', menu: { plats: r.plats, illisible: r.illisible, note: r.note, ia: r.ia, tri: 'menu' } });
  localStorage.setItem(S.chat, JSON.stringify(S.coach.fil.slice(-20))); rendre(); });
await page.waitForSelector('table.mn');
ok(await page.locator('table.mn tbody tr').count() === 3 && /Burger du chef/.test(await texte('table.mn tbody tr')) && /1\D?020/.test(await texte('table.mn tbody tr')), 'menu : un plat par ligne avec ses kcal');
ok(/confiance faible/.test(await texte('table.mn')) && /Plat du jour \(ligne coupée\)/.test(await texte('.mn-ill')) && /Flash/.test(await texte('.mn-b')), 'menu : confiance faible, plat non lu et IA affichés');
await page.click('[data-mtri$=":kcal"]');
ok(/Tarte aux pommes/.test(await texte('table.mn tbody tr')), 'menu : tri par moins de kcal');
await page.click('[data-mtri$=":prot"]');
ok(/Burger du chef/.test(await texte('table.mn tbody tr')), 'menu : tri par plus de protéines');
ok(/Pur\./.test(await texte('table.mn thead')) && await page.locator('td.mn-pu').count() === 3 && /plafond du jour : \d+ mg/.test(await texte('.mn-b')), 'menu : colonne des purines à risque (mg) et légende avec le plafond');
ok(await page.evaluate(() => [...document.querySelectorAll('td.mn-pu')].map(t => t.getAttribute('style')).join()) === 'color:var(--rouge),color:var(--under),color:var(--under)', 'menu : purines en couleur (320 mg rouge, 40 et 0 vert)');
ok(await page.evaluate(() => [149, 150, 300, 301].map(coulPurPlat).join()) === 'var(--under),var(--over),var(--over),var(--rouge)', 'menu : seuils 150 et 300 mg');
await page.click('[data-mtri$=":pur"]');
ok(await page.evaluate(() => [...document.querySelectorAll('table.mn tbody .mn-n')].map(t => [...t.childNodes].find(n => n.nodeType === 3).textContent).join()) === 'Tarte aux pommes,Salade chèvre chaud,Burger du chef', 'menu : tri par moins de purines');
ok(await page.evaluate(() => getComputedStyle(document.querySelector('table.mn')).display === 'table' && document.querySelector('table.mn th').getBoundingClientRect().width > 100), 'menu : le tableau garde sa mise en page (pas de conflit de classe avec la pastille des purines)');
ok(/^Mon conseil : Salade chèvre chaud \(40 mg de purines, 640 kcal, 24 g de protéines\)\. Évite Burger du chef \(320 mg\)\.$/.test(await texte('.mn-cs')), 'menu : conseil parmi les plats (pas le dessert), le plat à plus de 300 mg écarté et cité');
ok(await page.locator('tr.mn-top').count() === 1 && /Salade chèvre chaud/.test(await texte('tr.mn-top')) && await texte('tr.mn-top .mn-rg') === '1', 'menu : le plat conseillé surligné et numéroté');
ok(await page.evaluate(() => { const c = conseilMenu([{ nom: 'A', type: 'plat', kcal: 900, prot: 50, purines_risque: 500 }, { nom: 'B', type: 'plat', kcal: 600, prot: 30, purines_risque: 400 }, { nom: 'T', type: 'dessert', kcal: 300, prot: 3, purines_risque: 0 }]); return c.top.map(p => p.nom).join() === 'B,A' && c.evite.length === 0; }), 'menu : tous les plats au-dessus de 300 mg, le moins chargé conseillé quand même (jamais le dessert)');
ok(await page.locator('.mn-b .mn-grp').count() === 0 && await page.locator('.mn-b table.mn').count() === 1, 'menu sans rubriques : un seul tableau, pas de blocs');
ok(await page.evaluate(() => { const h = bulleMenu({ texte: 'x', menu: { plats: [{ nom: 'A', kcal: 1, prot: 1, lip: 1, gluc: 1 }] } }, 0); return !/Pur\.|:pur"|mn-pu/.test(h) && /<th><\/th>/.test(h); }), 'menu lu par un ancien workflow (sans purines) : ni colonne ni tri des purines');
ok(await page.evaluate(() => document.getElementById('defile').scrollWidth - document.getElementById('defile').clientWidth) <= 0, 'menu : pas de débordement horizontal');
ok((await page.evaluate(() => localStorage.getItem('suivi.chat'))).includes('Burger du chef'), 'menu : gardé dans la conversation');
await page.click('[data-mplat$=":1"]');
ok(await page.locator('.vue.on #e-auj').count() === 1 && /Salade chèvre chaud/.test(await texte('.vue.on .resu')) && /640/.test(await texte('#e-total')), 'menu : « + » ouvre Ajouter avec le plat choisi');
await vaCoach();
await page.click('[data-mplat$=":2"]');
ok(/Tarte aux pommes/.test(await texte('.vue.on .resu')) && /1\D?060/.test(await texte('#e-total')), 'menu : un second plat s\'ajoute au même repas');
const avant = appels.filter(a => a.action === 'enregistrer').length;
await page.click('#e-auj');
await page.waitForTimeout(300);
const enrMenu = appels.filter(a => a.action === 'enregistrer').slice(avant).pop();
ok(enrMenu && enrMenu.kcal === 1060 && /Salade chèvre chaud/.test(enrMenu.detail) && /Tarte aux pommes/.test(enrMenu.detail) && enrMenu.ia === 'flash', 'menu : enregistrement habituel (kcal cumulées, IA)');
ok(enrMenu && enrMenu.purines_risque === 40, 'menu : purines à risque des plats enregistrées avec le repas (40 + 0 mg)');
await vaCoach();
await page.fill('#c-q', 'Je prends quoi ?'); await page.click('#c-envoi');
await page.waitForFunction(() => /prends la salade/.test(document.body.innerText));
const hist = appels.filter(a => a.action === 'conseil').pop().historique;
await page.waitForTimeout(200);
ok(await page.evaluate(() => { const d = document.getElementById('defile').getBoundingClientRect(), b = [...document.querySelectorAll('.vue.on .bulle.coach')].pop().getBoundingClientRect(); return b.top >= d.top - 1 && b.top < d.bottom - 40; }), 'Coach : après la réponse, la page se cale sur la réponse (pas besoin de remonter)');
ok(await page.evaluate(() => { const q = document.getElementById('c-q'), sg = document.querySelector('.vue.on .coach-sug'); return !!(q && sg && (q.compareDocumentPosition(sg) & Node.DOCUMENT_POSITION_FOLLOWING)); }), 'Coach : questions toutes prêtes sous la saisie, plus sous la réponse');
ok(hist.some(m => /Menu analysé : 3 plats lus/.test(m.texte)) && hist.every(m => m.menu === undefined && Object.keys(m).length === 2), 'Coach : envoi d\'une question, historique en texte seul');

console.log('Ajouter › Menu');
await page.click('nav button[data-vue="ajout"]');
await page.evaluate(() => { const A = S.ajout; A.resultat = null; A.etat = null; A.ajoutEnCours = false; A.enregistre = null; A.confirm = null; A.menu = null; rendre(); });
ok(await page.locator('#a-menu').count() === 1 && /photographie la carte/.test(await texte('.vue.on')), 'Ajouter › Menu : bouton Menu et aide présents');
ok(await page.evaluate(() => { const d = document.getElementById('defile'); return d.scrollWidth - d.clientWidth <= 0; }), 'Ajouter › Menu : pas de débordement horizontal avec 3 boutons');
const nbEnreg = () => appels.filter(a => a.action === 'enregistrer').length;
const avantMenu = nbEnreg();
menuKO = true;
await page.setInputFiles('#a-menu-f', { name: 'menuA.jpg', mimeType: 'image/jpeg', buffer: imgPh });
await page.waitForFunction(() => /trop flou/.test(document.body.innerText));
ok(await page.locator('#mj-ferme').count() === 1 && await page.locator('#mj-enreg').count() === 0, 'Ajouter › Menu : erreur de lecture affichée, rien à enregistrer');
await page.click('#mj-ferme'); menuKO = false;
ok(await page.locator('.mj').count() === 0, 'Ajouter › Menu : Fermer retire le panneau');
await page.setInputFiles('#a-menu-f', { name: 'menuB.jpg', mimeType: 'image/jpeg', buffer: imgPh });
await page.waitForSelector('.mj-l');
ok(await page.locator('.mj-l').count() === 3 && /Carte lue · 3 plats/.test(await texte('.mj')), 'Ajouter › Menu : les 3 plats lus sont listés');
ok(await page.locator('.mj-nl').count() === 2 && await page.locator('.mj-l', { hasText: 'Salade chèvre chaud' }).locator('.mj-nl').innerText() === 'B', 'Ajouter › Menu : note A à E affichée par plat (absente si l IA n en donne pas)');
await page.click('[data-mjtri="note"]');
ok(await page.locator('.mj-n b').first().innerText().then(x => /Salade chèvre chaud/.test(x)) && /Tarte aux pommes/.test(await page.locator('.mj-n b').last().innerText()), 'Ajouter › Menu : tri par meilleure note (plat sans note en dernier)');
await page.click('[data-mjtri="menu"]');
ok(await page.locator('#mj-enreg[disabled]').count() === 1, 'Ajouter › Menu : rien de coché, bouton d\'enregistrement désactivé');
await page.click('[data-mjtri="kcal"]');
ok(await page.locator('.mj-n b').first().innerText() === 'Tarte aux pommes', 'Ajouter › Menu : tri par moins de kcal');
await page.locator('.mj-l', { hasText: 'Salade chèvre chaud' }).click();
await page.locator('.mj-l', { hasText: 'Tarte aux pommes' }).click();
ok(await page.locator('.mj-l.on').count() === 2 && /Enregistrer 2 plats/.test(await texte('#mj-enreg')) && /1.060 kcal/.test(await texte('#mj-enreg')), 'Ajouter › Menu : deux plats cochés, total 1 060 kcal sur le bouton');
ok(await page.locator('.mj-l.on input:checked').first().evaluate(e => { const c = getComputedStyle(e), r = e.getBoundingClientRect(); return /svg/.test(c.backgroundImage) && c.backgroundColor === c.borderTopColor && c.backgroundColor !== 'rgba(0, 0, 0, 0)' && Math.round(r.width) === 24 && Math.round(r.height) === 24; })
  && await page.locator('.mj-l:not(.on) input').first().evaluate(e => getComputedStyle(e).backgroundImage === 'none' && getComputedStyle(e).backgroundColor === 'rgba(0, 0, 0, 0)'),
  'Ajouter › Menu : plat coché = case verte pleine avec coche blanche (24 px, même taille que la case vide), plat non coché = case vide');
ok(nbEnreg() === avantMenu, 'Ajouter › Menu : cocher n\'enregistre rien');
await page.click('.mj-bar [data-pf-chg]'); await page.click('.mj-bar [data-pfc="soir"]');
ok(/Soir/.test(await texte('.mj-bar .pf-quand')) && await page.locator('.mj-l.on').count() === 2, 'Ajouter › Menu : créneau changé sans perdre la sélection');
ok(await page.evaluate(() => { const d = document.getElementById('defile'); return d.scrollWidth - d.clientWidth <= 0; }), 'Ajouter › Menu : liste sans débordement horizontal');
await page.click('#mj-enreg');
await page.waitForTimeout(500);
const envMenu = appels.filter(a => a.action === 'enregistrer').pop();
ok(nbEnreg() === avantMenu + 1 && envMenu && envMenu.aliments.length === 2 && envMenu.aliments.reduce((t, x) => t + x.kcal, 0) === 1060 && envMenu.ia === 'flash', 'Ajouter › Menu : les 2 plats cochés sont enregistrés (1 060 kcal, IA du menu)');
ok(/^soir$/i.test(envMenu.repas), 'Ajouter › Menu : créneau Soir transmis');
ok(await page.locator('.mj').count() === 0, 'Ajouter › Menu : panneau refermé après enregistrement');
ok(await page.evaluate(id => lireANoter().some(x => x.l.id === id), envMenu.id), 'Ajouter › Menu : plats du menu mis en file pour la note de l IA');
ok(await page.evaluate(() => !sansNoteIA({ id: 'm', ia: 'flash', nutriscore: 'b', aliments: [{ nom: 'Pâtes', quantite: '1 portion (menu)' }] }) && !sansNoteIA({ id: 'm', ia: 'flash', aliments: [{ nom: 'Pâtes', quantite: '200 g' }] })), 'note IA : plat de menu déjà noté ou repas analysé hors menu, pas remis en file');
await page.evaluate(id => ecrireANoter(lireANoter().filter(x => x.l.id !== id)), envMenu.id);
await page.evaluate(() => { const A = S.ajout; A.resultat = null; A.etat = null; A.enregistre = null; A.confirm = null; rendre(); });
await page.setInputFiles('#a-menu-f', { name: 'menuC.jpg', mimeType: 'image/jpeg', buffer: imgPh });
await page.waitForSelector('.mj-l');
await page.locator('.mj-l', { hasText: 'Salade chèvre chaud' }).click();
await page.click('#mj-enreg'); await page.waitForTimeout(500);
{ const e1 = appels.filter(a => a.action === 'enregistrer').pop();
  ok(e1.aliments.length === 1 && e1.evaluation && e1.evaluation.lettre === 'B' && e1.nutriscore === 'b' && await page.evaluate(id => !lireANoter().some(x => x.l.id === id), e1.id), 'Ajouter › Menu : un seul plat noté sur la carte, sa lettre est enregistrée (pas de nouvelle note IA)'); }

console.log('Jour : repas déplié');
await page.click('nav button[data-vue="jour"]');
await page.locator('.rep-ligne').last().click();
await page.evaluate(() => rendre());
ok(await page.locator('.rep-ligne.ouvert').count() === 1 && await page.locator('.rep-ligne.ouvert').first().getAttribute('aria-expanded') === 'true', 'Jour : un repas déplié le reste après un rendu (arrivée des données)');
await page.locator('.rep-ligne').last().click(); await page.evaluate(() => rendre());
ok(await page.locator('.rep-ligne.ouvert').count() === 0, 'Jour : un repas replié le reste après un rendu');
await vaCoach();

console.log('Rendus réseau : état de l\'écran préservé');
await vaProgres('corps', 'mesures');
await page.fill('#k-taille', '97.5'); await page.evaluate(() => document.activeElement.blur());
await page.evaluate(() => rendreSiLibre());
ok(await page.inputValue('#k-taille') === '97.5', 'rendu réseau : un champ rempli (Corps › Mesures) garde sa valeur');
await vaProgres('poids');
await page.evaluate(() => { localStorage.setItem('suivi.aides', 'oui'); rendre(); });
await page.locator('.vue.on details.aide summary').first().click();
await page.evaluate(() => rendreSiLibre());
ok(await page.locator('.vue.on details.aide[open]').count() === 1, 'rendu réseau : un menu d\'aide déplié (Courbes) reste déplié');
await vaProgres('corps', 'mesures'); await page.fill('#k-taille', '97.5');
await page.click('#k-taille'); await page.evaluate(() => { window.__r = 0; const o = rendre; rendre = function () { window.__r++; return o.apply(this, arguments); }; rendreSiLibre(); });
ok(await page.evaluate(() => window.__r) === 0, 'rendu réseau : différé tant qu\'un champ a le focus');
await page.evaluate(() => document.activeElement.blur()); await page.waitForTimeout(600);
ok(await page.evaluate(() => window.__r) === 1 && await page.inputValue('#k-taille') === '97.5', 'rendu réseau : rejoué dès que le champ perd le focus, valeur intacte');
await page.fill('#k-taille', ''); await page.click('nav button[data-vue="jour"]');
await vaCoach();

console.log('Coach : saisie préservée');
await page.click('#c-q'); await page.keyboard.type('Question en cours de frappe');
await page.evaluate(() => rendre());
ok(await page.inputValue('#c-q') === 'Question en cours de frappe' && await page.evaluate(() => document.activeElement.id) === 'c-q', 'Coach : un rendu complet garde le texte tapé et le focus');
await page.evaluate(() => { window.__rendus = 0; const o = rendre; rendre = function () { window.__rendus++; return o.apply(this, arguments); }; rendreSiLibre(); });
ok(await page.evaluate(() => window.__rendus) === 0, 'Coach : un rendu déclenché par le réseau est différé pendant la saisie');
await page.evaluate(() => document.activeElement.blur()); await page.evaluate(() => rendreSiLibre());
ok(await page.evaluate(() => window.__rendus) === 1, 'Coach : le rendu réseau repasse dès que le champ n\'a plus le focus');
await page.fill('#c-q', 'Autre question'); await page.click('#c-envoi');
await page.waitForFunction(() => document.getElementById('c-envoi') && !document.getElementById('c-envoi').disabled);
ok(await page.inputValue('#c-q') === '', 'Coach : le champ est vide après l\'envoi (pas de brouillon fantôme)');

console.log('Scan code-barres (vidéo en direct, photo en secours)');
{ // dessin d'un code EAN-13 (sert pour la caméra simulée et pour les photos)
  await page.evaluate(() => {
    window.__ean = (x, c, W, H) => {
      const L = ['0001101','0011001','0010011','0111101','0100011','0110001','0101111','0111011','0110111','0001011'];
      const R = L.map(v => v.replace(/./g, b => b === '1' ? '0' : '1')), G = R.map(v => v.split('').reverse().join(''));
      const PAR = ['LLLLLL','LLGLGG','LLGGLG','LLGGGL','LGLLGG','LGGLLG','LGGGLL','LGLGLG','LGLGGL','LGGLGL'];
      const d = c.split('').map(Number), p = PAR[d[0]]; let bits = '101';
      for (let i = 1; i <= 6; i++) bits += (p[i - 1] === 'L' ? L : G)[d[i]];
      bits += '01010'; for (let i = 7; i <= 12; i++) bits += R[d[i]]; bits += '101';
      const m = Math.floor(W * 0.8 / bits.length), x0 = (W - bits.length * m) / 2;
      x.fillStyle = '#000'; [...bits].forEach((b, i) => { if (b === '1') x.fillRect(x0 + i * m, H * 0.3, m, H * 0.4); });
    };
    // caméra simulée : flux d'un canvas (blanc, ou le code window.__codeVu) ; délai et refus réglables
    window.__gum = 0; window.__pistes = []; window.__codeVu = ''; window.__gumDelai = 0; window.__gumRefus = false;
    navigator.mediaDevices.getUserMedia = () => { window.__gum++;
      return new Promise((res, rej) => setTimeout(() => {
        if (window.__gumRefus) { const e = new Error('Permission denied'); e.name = 'NotAllowedError'; return rej(e); }
        const cv = document.createElement('canvas'); cv.width = 640; cv.height = 480; const x = cv.getContext('2d');
        let k = 0; const tick = () => { x.fillStyle = '#fff'; x.fillRect(0, 0, 640, 480); if (window.__codeVu) window.__ean(x, window.__codeVu, 640, 480); x.fillRect(0, 0, 1 + (k++ % 2), 1); };
        tick(); setInterval(tick, 100);
        const st = cv.captureStream(10); window.__pistes.push(...st.getTracks()); res(st);
      }, window.__gumDelai)); };
  });
  const photoCode = code => page.evaluate(c => {
    const cv = document.createElement('canvas'); cv.width = 1200; cv.height = 900; const x = cv.getContext('2d');
    x.fillStyle = '#fff'; x.fillRect(0, 0, 1200, 900); if (c) window.__ean(x, c, 1200, 900);
    return cv.toDataURL('image/png').split(',')[1];
  }, code);
  const photographie = async (sel, code) => {
    const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.click(sel)]);
    await fc.setFiles({ name: 'code.png', mimeType: 'image/png', buffer: Buffer.from(await photoCode(code), 'base64') });
    return fc;
  };
  const lu = () => page.waitForFunction(() => S.ajout.scan.etat === 'pret' && !scanLecture, null, { timeout: 20000 });
  const etat = e => page.waitForFunction(x => S.ajout.scan.etat === x, e, { timeout: 15000 });
  const vives = () => page.evaluate(() => window.__pistes.filter(t => t.readyState === 'live').length);
  const quitteEtRevient = () => page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange'));
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => false }); });
  await page.click('nav button[data-vue="ajout"]');
  await page.evaluate(() => { S.ajout.resultat = null; S.ajout.ajoutEnCours = false; S.ajout.confirm = null; rendre(); });

  await page.click('#sc-ouvre'); await etat('scan');
  await page.waitForFunction(() => document.getElementById('scan-video').videoWidth > 0, null, { timeout: 8000 });
  ok(await page.evaluate(() => window.__gum) === 1 && await page.locator('#racine .scan-overlay').count() === 0 && await page.locator('#scan-hote .scan-overlay').count() === 1
    && await page.locator('#scan-cadre').isVisible() && /Vise le code-barres/.test(await texte('#scan-haut'))
    && await page.locator('#scan-photo.sec').count() === 1 && /Prendre en photo/.test(await texte('#scan-photo')),
    'scan : « Code-barres » ouvre la vidéo en direct avec le cadre de visée, « Prendre en photo » en secours');
  ok(await page.evaluate(() => { const v = document.getElementById('scan-video'); v.dataset.t = '1'; rendre(); rendre();
    const w = document.getElementById('scan-video'); return w.dataset.t === '1' && !!w.srcObject && S.ajout.scan.etat === 'scan'; }),
    'scan : l écran se redessine sans détruire la vidéo (cause de l écran noir)');
  await page.evaluate(() => { window.__codeVu = '4006381333931'; });
  await page.waitForFunction(() => S.ajout.scan.lot.length === 1, null, { timeout: 15000 });
  await page.evaluate(() => { window.__codeVu = ''; });
  ok(/Ajouté : Biscuits test · 30 g · 135 kcal/.test(await texte('#scan-toast')) && await page.evaluate(() => S.ajout.scan.etat) === 'scan',
    'scan : code EAN-13 lu en direct dans la vidéo, produit au panier, la caméra continue');
  await quitteEtRevient();
  ok(await page.evaluate(() => S.ajout.scan.etat) === 'pause' && await vives() === 0 && /Reprendre le scan/.test(await texte('#scan-relance')) && await page.evaluate(() => S.ajout.scan.lot.length) === 1,
    'scan : en quittant l appli la caméra s éteint, le panier reste');
  await page.click('#scan-relance'); await etat('scan');
  ok(await page.evaluate(() => window.__gum) === 2 && await page.evaluate(() => S.ajout.scan.lot.length) === 1, 'scan : « Reprendre le scan » relance la caméra');
  await page.click('#scan-fermer'); await page.click('#modale-hote [data-mod="oui"]');
  ok(await page.locator('.scan-overlay').count() === 0 && await vives() === 0, 'scan : fermer éteint la caméra');

  await page.evaluate(() => { window.__gumDelai = 800; });
  await page.click('#sc-ouvre');
  ok(/Démarrage de la caméra/.test(await texte('#scan-haut')), 'scan : « Démarrage de la caméra… » pendant la demande d accès');
  await page.click('#scan-fermer'); await page.waitForTimeout(1200);
  ok(await page.locator('.scan-overlay').count() === 0 && await vives() === 0, 'scan : fermé pendant la demande d accès, la caméra arrivée ensuite est éteinte');
  await page.evaluate(() => { window.__gumDelai = 0; });
  await page.click('#sc-ouvre'); await etat('scan');
  await page.waitForFunction(() => document.getElementById('scan-video').videoWidth > 0, null, { timeout: 8000 });
  ok(true, 'scan : rouvert juste après, la vidéo démarre (plus besoin de relancer l appli)');
  await page.click('#scan-fermer');

  await page.evaluate(() => { window.__gumRefus = true; });
  await page.click('#sc-ouvre'); await etat('ko');
  ok(/refusé/.test(await texte('#scan-err')) && /Relancer la caméra/.test(await texte('#scan-relance')) && await page.locator('#scan-photo.sec').count() === 0,
    'scan : accès refusé, message clair, « Relancer la caméra » et « Prendre en photo » mis en avant');
  const fc = await photographie('#scan-photo', '4006381333931');
  ok(await fc.element().getAttribute('capture') === 'environment', 'scan : « Prendre en photo » ouvre l appareil photo d iOS (aucune autorisation)');
  await page.waitForFunction(() => S.ajout.scan.lot.length === 1, null, { timeout: 20000 });
  ok(/Ajouté : Biscuits test · 30 g · 135 kcal/.test(await texte('#scan-toast')) && await page.locator('#scan-apercu img').count() === 1
    && !(await page.locator('#scan-video').isVisible()) && /Produit suivant/.test(await texte('#scan-photo')),
    'scan : code EAN-13 lu sur la photo, produit au panier, photo en fond, bouton « Produit suivant »');
  await photographie('#scan-photo', null); await lu();
  ok(await page.evaluate(() => S.ajout.scan.lot.length) === 1 && /illisible/.test(await texte('#scan-toast')) && await page.locator('.scan-overlay').count() === 1,
    'scan : photo sans code lisible, message « reprends la photo », le panier est gardé');
  await quitteEtRevient();
  ok(await page.evaluate(() => S.ajout.scan.ouvert && S.ajout.scan.lot.length === 1), 'scan : passer par une autre appli en mode photo ne ferme pas le scan ni le panier');
  await page.click('#scan-fermer'); await page.click('#modale-hote [data-mod="oui"]');
  ok(await page.locator('.scan-overlay').count() === 0 && await page.evaluate(() => !S.ajout.scan.ouvert && !S.ajout.scan.apercu && !S.ajout.scan.via), 'scan : « Annuler » puis « Abandonner » ferme et libère la photo');
  await page.evaluate(() => { window.__gumRefus = false; });
}

console.log('Scan de plusieurs produits d\'affilée');
{ const lot = () => page.evaluate(() => S.ajout.scan.lot.length);
  const scanne = c => page.evaluate(x => onCodeScanne(x), c);
  const ouvre = () => page.evaluate(() => { const SC = S.ajout.scan; SC.ouvert = true; SC.etat = 'pret'; SC.lot = []; SC.vus = {}; rendre(); }); // comme après une première photo
  await page.click('nav button[data-vue="ajout"]');
  await page.evaluate(() => { S.ajout.resultat = null; S.ajout.ajoutEnCours = false; S.ajout.confirm = null; rendre(); });
  await ouvre();
  ok(await page.locator('.scan-overlay #scan-lot').count() === 1 && await page.locator('#scan-fin').isDisabled() && /Aucun produit/.test(await texte('#scan-lot')), 'scan à la chaîne : caméra ouverte, panier vide, « Terminer » désactivé');
  await scanne('111'); await scanne('222');
  ok(await lot() === 2 && /2 produits scannés/.test(await texte('#scan-lot')) && /330 kcal au total/.test(await texte('#scan-lot')) && /Terminer · 2 produits/.test(await texte('#scan-fin')) && /Annuler/.test(await texte('#scan-fermer')),'scan à la chaîne : 2 produits au panier (portion 125 g, sinon 100 g), total 330 kcal');
  ok(/Ajouté : Pain complet · 100 g · 250 kcal/.test(await texte('#scan-toast')) && await page.locator('.scan-overlay').count() === 1, 'scan à la chaîne : bandeau « Ajouté », la caméra reste ouverte');
  await scanne('111');
  ok(await lot() === 2, 'scan à la chaîne : le même code toujours en vue n\'est pas ajouté deux fois');
  await scanne('999');
  ok(await lot() === 2 && /introuvable/.test(await texte('#scan-toast')) && await page.locator('.scan-overlay').count() === 1, 'scan à la chaîne : produit introuvable, message, on continue');
  await page.click('#scan-fermer');
  ok(await page.locator('#modale-hote').count() === 1 && /Abandonner les 2 produits/.test(await texte('#modale-hote')), 'scan à la chaîne : « Annuler » demande confirmation quand le panier n\'est pas vide');
  await page.click('#modale-hote [data-mod="non"]');
  ok(await lot() === 2 && await page.locator('.scan-overlay').count() === 1, 'scan à la chaîne : « Continuer » garde le panier');
  await page.click('#scan-fin'); await page.waitForSelector('.resu .al-nom');
  const noms = await page.locator('.resu .al-nom').allInnerTexts();
  ok(await page.locator('.scan-overlay').count() === 0 && noms.length === 2 && /Yaourt nature Danone/.test(noms[0]) && /Pain complet/.test(noms[1]), 'scan à la chaîne : « Terminer » ouvre un repas avec un aliment par produit');
  ok(/330 kcal/.test(await texte('#e-total')) && /2 produits scannés/.test(await texte('.resu .note')) && /P 14|Protéines\s*14/.test(await texte('#e-plg')), 'scan à la chaîne : total du repas et macros calculés');
  // mode « Ajouter un aliment » : les produits scannés se greffent sur le repas existant
  await page.click('#e-ajout-al'); await ouvre();
  await scanne('333');
  await page.click('#scan-fin'); await page.waitForSelector('.resu .al-nom');
  ok(await page.locator('.resu .al-nom').count() === 3 && /450 kcal/.test(await texte('#e-total')), 'scan à la chaîne : ajout d\'un produit scanné à un repas existant');
  ok(await page.evaluate(() => S.ajout.resultat.aliments.map(a => a.ns || '-').join('') === 'ba-'), 'scan : chaque produit garde son Nutri-Score (yaourt B, pain A, jambon sans note)');
  await page.locator('.resu [data-ai="0"][data-d="1"]').click();
  ok(await page.evaluate(() => S.ajout.resultat.aliments[0].ns === 'b' && alimentsAEnvoyer(S.ajout.resultat)[0].ns === 'b'), 'scan : le Nutri-Score suit la quantité réglée et part à l enregistrement');
  ok(!(await page.evaluate(() => typeof blocNutriscore !== 'undefined')), 'Qualité des produits scannés : bloc retiré de Progrès › Calories (scans trop rares)');
  await page.evaluate(() => { S.ajout.resultat = null; S.ajout.ajoutEnCours = false; S.ajout.confirm = null; S.ajout.histo = []; rendre(); });
  await page.click('nav button[data-vue="jour"]'); }

console.log('Corps : IMC');
{ // 180 cm, pesées de 102 à 100 kg, objectif 90 kg : IMC 31,5 → 30,9 → 27,8
  const vaMesures = async () => { await vaProgres('corps', 'mesures'); await page.waitForTimeout(150); };
  const srcs = () => page.locator('.vue.on .imc-c img').evaluateAll(l => l.map(i => i.getAttribute('src')));
  await vaMesures();
  ok(await page.locator('.vue.on .imc').count() === 1 && (await texte('.vue.on .imc-v')) === '30,9' && /Obésité modérée/.test(await texte('.vue.on .imc-z')), 'IMC : valeur actuelle 30,9 et zone « Obésité modérée »');
  const cartes = (await page.locator('.vue.on .imc-c').allInnerTexts()).map(t => t.replace(/\s+/g, ' '));
  ok(cartes.length === 3 && /Début 102 kg IMC 31,5/.test(cartes[0]) && /Maintenant 100 kg IMC 30,9/.test(cartes[1]) && /Objectif 90 kg IMC 27,8/.test(cartes[2]), 'IMC : cartes début, maintenant, objectif (kg et IMC)');
  ok(JSON.stringify(await srcs()) === JSON.stringify(['img/imc/h-30.webp', 'img/imc/h-30.webp', 'img/imc/h-27.webp']), 'IMC : silhouette d\'homme du palier le plus proche (30, 30, 27)');
  await page.waitForFunction(() => [...document.querySelectorAll('.vue.on .imc-c img')].every(i => i.complete));
  ok(await page.locator('.vue.on .imc-c img').evaluateAll(l => l.every(i => i.naturalWidth > 200)), 'IMC : les images du dépôt se chargent');
  ok(await page.locator('.vue.on .imc-j .pos span').count() === 3 && /objectif 27,8/.test(await page.locator('.vue.on .imc svg').innerHTML()), 'IMC : jauge avec 3 repères et courbe avec la ligne d\'objectif');
  ok(await page.locator('.vue.on .imc + section h2').first().innerText() === 'Mensurations', 'IMC : placé au-dessus des mensurations');
  DATA.profil.sexe = 'F'; await page.reload(); await page.waitForSelector('nav button'); await vaMesures();
  ok((await srcs()).every(s => /^img\/imc\/f-/.test(s)), 'IMC : silhouettes de femme pour un compte « F »');
  DATA.profil.sexe = 'H'; DATA.profil.taille = 0; await page.reload(); await page.waitForSelector('nav button'); await vaMesures();
  ok(await page.locator('.vue.on .imc').count() === 0 && /Mensurations/.test(await texte('.vue.on')), 'IMC : rien sans taille dans le profil');
  DATA.profil.taille = 180; await page.reload(); await page.waitForSelector('nav button'); await vaMesures();
  const dx = await page.evaluate(() => { const x = document.getElementById('defile'); return x.scrollWidth - x.clientWidth; });
  ok(dx <= 0, 'IMC : pas de débordement horizontal');
  await page.click('.vue.on [data-cong="poids"]'); await page.click('nav button[data-vue="jour"]'); }

console.log('Icônes et calendrier des 7 jours');
await page.click('nav button[data-vue="jour"]');
const chargees = async s => page.evaluate(sel => { const l = [...document.querySelectorAll(sel)]; return l.length > 0 && l.every(i => i.complete && i.naturalWidth > 50); }, s);
ok(await page.locator('nav button .ic').count() === 5 && await page.locator('nav button svg').count() === 0 && await chargees('nav button .ic'), 'barre du bas : 5 icônes images (plus de pictos au trait), toutes chargées');
ok(await page.locator('nav button').evaluateAll(l => l.every(b => b.textContent.trim().length > 2)), 'barre du bas : le libellé reste sous chaque icône');
ok(await page.locator('.vue.on .rep-nom .ic').count() >= 2 && await page.locator('.vue.on .cr-dot').count() === 0 && await chargees('.vue.on .rep-nom .ic'), 'Jour : une icône par repas (plus de pastille de couleur)');
ok(await page.locator('.vue.on .hero .hm .ic').count() === 3 && await page.locator('.vue.on .cal-pastille .ic').count() === 1 && await page.locator('.vue.on .seg-i .ic').count() === 4, 'Jour : icônes des macros, de la pastille et des onglets');
ok(await page.locator('.vue.on .qj .hm .ic').count() >= 4 && await chargees('.vue.on .qj .hm .ic'), 'Qualité du jour : une icône par ligne (saturées, fibres, sodium, sucres)');
ok(await page.locator('#b-reglages .ic').count() === 1 && await page.locator('.vue.on .jr .ic').count() === 3 && await chargees('.vue.on .jr .ic'), 'en-tête : icône Réglages ; Jour : icônes des raccourcis Pesée, Pas, Crise');
ok(await page.locator('.vue.on .sem button').count() === 7 && await page.locator('.vue.on .sem button.auj.on').count() === 1 && /auj/i.test(await page.locator('.vue.on .sem button').last().innerText()), 'calendrier : 7 jours, aujourd hui à droite et sélectionné');
const nb = n => String(Math.round(n)).replace(/(\d)(?=\d{3}$)/, '$1\\s?'); // 2350 -> /2\s?350/ (espace fine de l'appli)
const veille = jour(-1), jv = DATA.jours.find(j => j.date === veille), nVeille = Number(veille.slice(8));
ok((await page.locator('.vue.on .sem button').nth(5).getAttribute('data-jd')) === veille && (await texte('.vue.on .sem button:nth-child(6) b')) === String(nVeille), 'calendrier : la veille est l avant-dernier carré');
await page.click('.vue.on .sem button:nth-child(6)');
ok(await page.locator('.vue.on #j-retour').count() === 1 && await page.locator('.vue.on #j-ajout').count() === 0 && await page.locator('.vue.on .seg-i').count() === 0, 'jour passé : bandeau « Revenir à aujourd hui », sans bouton Ajouter ni onglets');
ok(new RegExp(String(nVeille)).test(await texte('.bandeau .lejour')) && new RegExp(nb(jv.kcal)).test(await texte('.vue.on .anneau, .vue.on .cal-anneau')) && /Cible|au-delà|en dessous/.test(await texte('.vue.on .cal-pastille')), 'jour passé : date de l en-tête, kcal du jour et verdict (plus de « restantes »)');
const repV = LIGNES.filter(l => l.date === veille && l.repas === 'Matin').reduce((t, l) => t + l.kcal, 0);
ok(await page.locator('.vue.on .rep-ligne').count() >= 2 && new RegExp(nb(repV)).test(await texte('.vue.on .rep-ligne')), 'jour passé : détail par repas recomposé depuis le Journal (Matin ' + repV + ' kcal)');
await page.click('nav button[data-vue="courbes"]'); await page.click('nav button[data-vue="jour"]');
ok(await page.locator('.vue.on #j-retour').count() === 1, 'le jour choisi reste choisi en changeant d onglet');
await page.click('.vue.on #j-retour');
ok(await page.locator('.vue.on .seg-i button').count() === 4 && await page.locator('.vue.on .sem button.auj.on').count() === 1 && await page.locator('.vue.on #j-retour').count() === 0, 'Revenir à aujourd hui : écran Jour normal');
await page.click('nav button[data-vue="courbes"]');
ok(await page.locator('.vue.on .seg-i .ic').count() === 5 && await chargees('.vue.on .seg-i .ic') && await page.locator('.vue.on .tu small .ic').count() >= 3, 'Progrès : 5 onglets avec icône, icônes sur les tuiles du Poids');
for (const [o, n] of [['calories', 2], ['purines', 3], ['qualite', 5]]) {
  await page.click('.vue.on [data-cong="' + o + '"]'); await page.waitForTimeout(400);
  ok(await page.locator('.vue.on .tu small .ic').count() >= n && await chargees('.vue.on .tu small .ic'), 'Courbes > ' + o + ' : icônes sur les tuiles');
}
ok(await page.locator('.vue.on .nut-sel .ic').count() === 5, 'Courbes > Qualité : une icône par nutriment, alcool compris');
await page.click('.vue.on [data-cong="poids"]');
await page.evaluate(() => { const a = S.data.aujourdhui; S.data.journal.unshift({ id: 'alc1', date: a.date, repas: 'Midi', detail: 'Poulet, vin', kcal: 300, prot: 40, lip: 5, gluc: 2, alcool: 20, purines_risque: 180, aliments: [] }); a.parRepas.midi = { kcal: 300, prot: 40, lip: 5, gluc: 2, fibres: 1, sucres: 1, sodium: 100, satures: 1 }; rendre(); });
await page.click('nav button[data-vue="jour"]');
await page.locator('.vue.on .rep-ligne').nth(1).click();
ok(/alcool 20 g \(2 verres\)/.test(await texte('.vue.on .rep-ligne:nth-child(2) .rep-micro')) && !/alcool/.test(await texte('.vue.on .rep-ligne:nth-child(1) .rep-micro')), 'Jour : le détail d un repas montre l alcool bu (20 g = 2 verres), pas les repas sans alcool');
ok(/purines à risque 180 mg/.test(await texte('.vue.on .rep-ligne:nth-child(2) .rep-micro')) && !/purines/.test(await texte('.vue.on .rep-ligne:nth-child(1) .rep-micro')), 'Jour : le détail d un repas indique les purines à risque');
for (const [o, n, h2] of [['mesures', 1, '.vue.on section h2 .ic'], ['goutte', 6, '.vue.on .chips .ic']]) {
  if (o === 'goutte') await vaProgres('purines'); else await vaProgres('corps', o);
  if (o === 'goutte') ok(await page.locator('.vue.on label .ic').count() >= 2 && await chargees('.vue.on label .ic'), 'Corps > goutte : icônes calendrier sur Quand et niveau sur Intensité');
  ok(await page.locator(h2).count() >= n && await chargees(h2), 'Corps > ' + o + ' : icônes (' + (o === 'goutte' ? 'une par articulation' : 'titres de section') + ')');
}
await page.click('#b-reglages'); await page.waitForTimeout(400);
ok(await page.locator('#rg-onglets .ic').count() >= 4 && await chargees('#rg-onglets .ic') && await page.locator('.vue.on section h2 .ic').count() >= 2, 'Réglages : icônes sur les onglets et les titres de section');
await page.click('#b-reglages');
await page.click('nav button[data-vue="ajout"]');
if (await page.locator('#a-nouveau').count()) await page.click('#a-nouveau');
ok(await page.locator('.vue.on .aj-photo .ic').count() === 3 && !/📷|🖼/.test(await texte('.vue.on .aj-photo')), 'Ajouter : icônes appareil photo, galerie et menu (plus d émojis)');
ok(await page.locator('.aj-autres .ic').count() === 4 && await chargees('.aj-autres .ic'), 'Ajouter : une icône sur Refaire, Composer, À la main et Code-barres');
await page.click('nav button[data-vue="jour"]');

console.log('Repas préférés');
await page.click('nav button[data-vue="ajout"]');
if (await page.locator('#a-nouveau').count()) await page.click('#a-nouveau');
await page.evaluate(() => { S.prefLoc = null; localStorage.removeItem('suivi.repasfav'); S.data.repas_favoris = []; S.pref = { cr: 'midi', gerer: false }; S.rac.ouvR = false; S.rac.ouvC = false; rendre(); });
ok(await page.locator('.vue.on .aj-photo').count() === 1 && await page.locator('.pf-sec').count() === 0 && await page.evaluate(() => { const p = document.querySelector('.vue.on .aj-photo'), t = document.getElementById('rac-tr'); return !!(p && t && t.closest('.rac') && (p.compareDocumentPosition(t) & Node.DOCUMENT_POSITION_FOLLOWING)); }), 'Ajouter : la photo en tête, Refaire dans Autres façons d ajouter');
await page.click('#rac-tr');
ok(await page.evaluate(() => { const t = document.querySelector('.aj-pan-t b'); return t.getBoundingClientRect().height < 26; }), 'Refaire : titre du panneau sur une ligne');
ok(await page.locator('#rac-tr.on').count() === 1 && await page.locator('.aj-pan .pf-sec').count() === 1 && await page.locator('.aj-pan .rf-sec').count() === 1 && await page.locator('[data-pf-aj]').count() === 0 && await page.locator('#pf-creer').count() === 1 && /Un toucher sur un préféré/.test(await texte('.pf-sec')), 'Refaire : panneau avec Mes repas préférés (vide : Créer un préféré) et les 3 derniers jours');
await page.click('#rac-tr');
ok(await page.locator('.pf-sec').count() === 0 && await page.locator('#rac-tr.on').count() === 0, 'Refaire : un second toucher sur la tuile referme le panneau');
await page.click('#rac-tr');
const jRf = await page.locator('.rf-j').allTextContents();
ok(jRf.length >= 1 && jRf.length <= 3 && !jRf.some(t => /Aujourd/i.test(t)) && await page.locator('.rf-l').count() > 0, 'Refaire : repas des 3 derniers jours, groupés par jour : ' + jRf.join(' / '));
const nFav = appels.filter(a => a.action === 'favoris').length;
await page.locator('[data-rf-pf]').first().click(); await page.waitForTimeout(1200);
const fvR = appels.filter(a => a.action === 'favoris').pop();
ok(appels.filter(a => a.action === 'favoris').length === nFav + 1 && Array.isArray(fvR.repas_favoris) && fvR.repas_favoris.length === 1 && fvR.repas_favoris[0].aliments.length > 0 && Array.isArray(fvR.favoris), 'Refaire : ☆ garde le repas dans les préférés (envoyé avec les favoris d aliments)');
ok(await page.locator('[data-pf-aj]').count() === 1 && await page.locator('[data-rf-pf].on').count() >= 1, 'préféré affiché en tête, étoile allumée dans Refaire');

ok(!(await page.evaluate(() => JSON.parse(localStorage.getItem('suivi.repasfav'))).attente), 'préférés : plus en attente après l envoi');
const pf0 = fvR.repas_favoris[0];
await page.click('[data-pf-chg]'); await page.click('[data-pfc="soir"]');
const nEnrP = appels.filter(a => a.action === 'enregistrer').length;
await page.click('[data-pf-aj]'); await page.waitForTimeout(800);
const enrP = appels.filter(a => a.action === 'enregistrer').pop();
ok(appels.filter(a => a.action === 'enregistrer').length === nEnrP + 1 && enrP.repas === 'Soir' && enrP.date === jour(0) && enrP.kcal === pf0.aliments.reduce((t, a) => t + (a.kcal || 0), 0), 'un toucher sur le préféré : enregistré aujourd hui au créneau choisi (Soir)');
ok(/enregistr/i.test(await texte('.resu')) && /Ton repas préféré/.test(await texte('.resu')), 'confirmation affichée');
ok(/★ Dans mes repas préférés/.test(await texte('#e-pref')), 'résultat : déjà dans les préférés');
await page.click('#a-nouveau');
page.once('dialog', dg => dg.accept('Mon dîner'));
await page.click('#pf-gerer'); await page.click('[data-pf-ren]'); await page.waitForTimeout(1000);
ok(/Mon dîner/.test(await texte('.pf-sec')) && appels.filter(a => a.action === 'favoris').pop().repas_favoris[0].nom === 'Mon dîner', 'Gérer : renommer un préféré');
await page.click('[data-pf-sup]'); await page.click('#modale-hote [data-mod="oui"]'); await page.waitForTimeout(1000);
ok(await page.locator('.pf-sec .pf:not(.creer)').count() === 0 && appels.filter(a => a.action === 'favoris').pop().repas_favoris.length === 0, 'Gérer : retirer un préféré');
// créer depuis un résultat (Composer > Continuer)
await page.click('#pf-creer');
ok(await page.locator('#rac-grille').count() === 1 && /Continuer, puis/.test(await texte('.aj-pan')), 'Créer un préféré : ouvre Composer avec la marche à suivre');
await page.click('#rac-crc button[data-cr="tous"]'); await page.locator('.rac-l:not([hidden]):not(.hors):not(.loin) [data-cp]').first().click(); await page.click('#rac-valide');
page.once('dialog', dg => dg.accept('Mon midi composé'));
await page.click('#e-pref'); await page.waitForTimeout(1000);
const fvC = appels.filter(a => a.action === 'favoris').pop();
ok(fvC.repas_favoris.length === 1 && fvC.repas_favoris[0].nom === 'Mon midi composé' && fvC.repas_favoris[0].aliments.length === 1 && !('__base' in fvC.repas_favoris[0].aliments[0]), 'résultat : ☆ Garder comme repas préféré (nom choisi)');
// ancien workflow : repas_favoris non renvoyé, les préférés restent en attente
ancienFav = true;
await page.click('#e-pref'); await page.waitForTimeout(1000);
ok(await page.evaluate(() => JSON.parse(localStorage.getItem('suivi.repasfav')).attente === true), 'ancien workflow : les préférés restent en attente (pas perdus)');
ancienFav = false;
await page.click('#a-abandon'); if (await page.locator('#modale-hote').count()) await page.click('#modale-hote [data-mod="oui"]');

console.log('Goutte : frise des crises');
await page.evaluate(d => { S.data.crises = [{ id: 'g1', date: d[0], articulation: 'gros orteil', intensite: 4, remarque: '' }, { id: 'g2', date: d[1], articulation: 'genou', intensite: 2, remarque: '' }, { id: 'g3', date: d[2], articulation: 'cheville', intensite: 3, remarque: '' }]; S.gtf = null; rendre(); }, [jour(-5), jour(-25), jour(-60)]);
await vaProgres('purines');
ok(await page.locator('.gf-svg').count() === 1 && await page.locator('.gf-c').count() === 3 && await page.locator('[data-gfp="90"].on').count() === 1, 'Goutte : frise 90 jours, une marque par crise');
ok(/il y a 5 j/.test(await texte('.gf .tuiles')) && /≈ 28 j/.test(await texte('.gf .tuiles')) && /^3/.test((await page.locator('.gf .tu b').first().textContent()).trim()), 'Goutte : tuiles (3 crises, dernière il y a 5 j, écart ≈ 28 j)');
ok(await page.locator('.gf-svg rect[fill="var(--over)"][opacity=".13"]').count() === 3, 'Goutte : 3 jours avant chaque crise teintés');
await page.click('[data-gfp="30"]');
ok(await page.locator('.gf-c').count() === 2, 'Goutte : période 30 jours');
await page.locator('.gf-c[data-gcr="g1"]').dispatchEvent('click');
ok(await page.locator('.gf .crise').count() === 1 && /gros orteil/.test(await texte('.gf .crise')), 'Goutte : toucher une crise montre sa carte (3 jours avant)');
ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth && document.querySelector('.gf-svg').getBoundingClientRect().right <= window.innerWidth), 'Goutte : frise sans débordement');
// graphique B : 3 jours avant une crise face aux autres jours (jours synthétiques)
const joursSauv = await page.evaluate(() => JSON.stringify(S.data.jours));
await page.evaluate(d => { const av = new Set(); d.cr.forEach(c => [1, 2, 3].forEach(n => av.add(c[n]))); S.data.jours = d.j.map(x => av.has(x) ? { date: x, repas: 3, kcal: 2500, purines_risque: 600, alcool: 30, sucres_ajoutes: 22, ecart: -900 } : { date: x, repas: 3, kcal: 2000, purines_risque: 200, alcool: 0, sucres_ajoutes: 20, ecart: -300 });
  S.data.crises = d.cr.map((c, i) => ({ id: 'b' + i, date: c[0], articulation: 'genou', intensite: 2 + i, remarque: '' })); rendre(); },
  { j: Array.from({ length: 40 }, (_, i) => jour(-i - 1)), cr: [[jour(-10), jour(-11), jour(-12), jour(-13)], [jour(-25), jour(-26), jour(-27), jour(-28)]] });
const gb = await texte('.gb');
ok(await page.locator('.gb .gb-l').count() === 4 && /×3/.test(gb) && /jamais sinon/.test(gb) && /600 mg\/j/.test(gb) && /200 mg\/j/.test(gb), 'Goutte (B) : purines ×3 avant une crise, alcool jamais sinon');
ok(!(await page.locator('.gb-x').allInnerTexts()).some(t => /^×(0|1)$/.test(t.trim())) && await page.evaluate(() => [...document.querySelectorAll('.gb-tr')].every(t => { const w = parseFloat(t.querySelector('i').style.width); return w >= 45 || t.classList.contains('gb-cl') || t.classList.contains('gb-o'); })), 'Goutte (B) : ni ×0 ni ×1, texte sombre sur les barres courtes');
ok(await page.locator('.gb .gb-peu').count() === 1 && /Trop peu pour conclure/.test(await texte('.gb .gb-peu')) && /2 crises avec des repas notés avant/.test(await texte('.gb .gb-peu')) && !/À confirmer/.test(gb), 'Goutte (B) : moins de 3 crises exploitables, avertissement en tête');
ok(/3 fois plus de purines/.test(gb) && /3 fois plus de déficit/.test(gb) && !/sucres ajoutés<\/b>/.test(await page.locator('.gb .synth').innerHTML()) && /De l’alcool<\/b> seulement les jours qui précèdent une crise/.test(await page.locator('.gb .synth').innerHTML()) && /pistes, pas des causes/.test(gb), 'Goutte (B) : synthèse (purines, déficit, alcool seulement avant ; peu de crises signalé)');
ok(await page.locator('.gb-mois > div').count() === 12 && await page.locator('.gb-c span').count() === 2, 'Goutte (B) : 12 mois, un point par crise');
ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'Goutte (B) : sans débordement');
await page.evaluate(j => { S.data.jours = JSON.parse(j); }, joursSauv);
await page.evaluate(() => { S.data.crises = []; rendre(); });
ok(await page.locator('.gf').count() === 0, 'Goutte : pas de frise sans crise');
await page.evaluate(d => { S.data.crises = [{ id: 'g1', date: d, articulation: 'gros orteil', intensite: 4, remarque: '' }]; rendre(); }, jour(-5));
await page.click('nav button[data-vue="jour"]');

console.log('Saisie en un toucher, écrans allégés');
await page.click('nav button[data-vue="jour"]');
const crH = await page.evaluate(() => { const cr = repasParHeure(); S.pref = null; S.prefLoc = [{ id: 'pz', nom: 'Mon bol test', cr, src: '', aliments: [{ nom: 'Riz', quantite: '100 g', kcal: 130, prot: 3, lip: 0, gluc: 28 }, { nom: 'Oeuf', quantite: '1', kcal: 70, prot: 6, lip: 5, gluc: 0 }] }]; S.data.aujourdhui.parRepas[cr] = { kcal: 0, prot: 0, lip: 0, gluc: 0 }; rendre(); return cr; });
ok(await page.locator('.vue.on .sug, #j-sug').count() === 0 && !/Mon bol test/.test(await texte('.vue.on')), 'Jour : plus de repas proposé selon l heure, même créneau vide avec un préféré (' + crH + ')');
ok(await page.locator('.vue.on #j-ajout').count() === 0, 'Jour : plus de bouton Ajouter un repas (doublon de l onglet)');
ok(await page.locator('.vue.on svg[aria-label="Répartition des calories par macronutriment"]').count() === 0, 'Jour : plus de barre P/L/G en %');
await page.click('nav button[data-vue="ajout"]'); if (await page.locator('#a-nouveau').count()) await page.click('#a-nouveau');
ok(await page.locator('.pf-rang [data-pf-aj]').count() === 1 && await page.evaluate(() => { const a = document.querySelector('.pf-rang'), b = document.querySelector('.vue.on .aj-photo'); return !!(a && b && (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)); }), 'Ajouter : préférés en tête, avant la photo, sans ouvrir Refaire');
ok(new RegExp('Ajouté en ' + await page.evaluate(c => libelleRepas(c), crH)).test(await texte('.pf-rang')) && await page.locator('.pf-rang [data-pfc]').count() === 0, 'Ajouter : créneau du moment affiché, choix masqué');
await page.click('.pf-rang [data-pf-chg]');
ok(await page.locator('.pf-rang [data-pfc]').count() === 4, 'Ajouter : « changer » montre les 4 créneaux');
await page.click('.pf-rang [data-pfc="matin"]');
ok(/Ajouté en Matin/.test(await texte('.pf-rang')) && await page.locator('.pf-rang [data-pfc]').count() === 0, 'Ajouter : créneau choisi, la ligne se replie');
const nRg = appels.filter(a => a.action === 'enregistrer').length;
await page.click('.pf-rang [data-pf-aj]'); await page.waitForTimeout(800);
ok(appels.filter(a => a.action === 'enregistrer').length === nRg + 1 && appels.filter(a => a.action === 'enregistrer').pop().repas === 'Matin', 'Ajouter : un toucher sur un préféré de la rangée l enregistre (Matin)');
ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'Ajouter : rangée des préférés sans débordement de la page');
await page.click('#a-nouveau');
await page.click('#rac-tr');
ok(await page.locator('.pf-rang').count() === 0 && await page.locator('.pf-sec [data-pf-aj]').count() === 1 && !/ajuster avant/.test(await texte('.rf-sec')), 'Refaire ouvert : préférés une seule fois, aide de Refaire masquée quand il y a des préférés');
await page.click('#rac-tr');
await page.evaluate(() => { S.prefLoc = null; S.pref = null; localStorage.removeItem('suivi.aides'); rendre(); });
await page.click('nav button[data-vue="courbes"]');
ok(await page.locator('.vue.on details.aide').count() === 0, 'aides « Comment lire » masquées pour un compte de plus de 2 semaines');
await page.click('#b-reglages'); await page.click('[data-rg="appli"]');
ok(/Comment ça marche/.test(await texte('[data-rgp="appli"]')) && /Afficher les aides/.test(await texte('#g-aides')) && await page.locator('[data-rgp="appli"] #sia-t').count() === 1, 'Réglages › Appli : « Comment ça marche » toujours là, bouton des aides, graphique des IA');
await page.click('#g-aides');
await page.click('#b-reglages');
ok(await page.locator('.vue.on details.aide').count() >= 1, 'aides réaffichées depuis les Réglages');
await page.evaluate(() => { localStorage.removeItem('suivi.aides'); rendre(); });
await page.click('nav button[data-vue="jour"]');

console.log('IA : estimation incertaine, portions habituelles');
{ const rep = (inc, g) => ({ ok: true, enregistre: false, repas: 'Midi', date: jour(0), ia: 'flash', incertitude: inc, note: '', aliments: [{ nom: 'Riz basmati cuit', quantite: g + ' g', kcal: g * 1.3, prot: 4, lip: 0, gluc: 40 }, { nom: 'Poulet', quantite: '100 g', kcal: 165, prot: 31, lip: 4, gluc: 0 }], total: { kcal: g * 1.3 + 165, prot: 35, lip: 4, gluc: 40 }, ligne: { repas: 'Midi', detail: 'Riz, poulet', kcal: g * 1.3 + 165, prot: 35, lip: 4, gluc: 40 } });
  const analyse = async (inc, g) => { iaRep = rep(inc, g); await page.click('nav button[data-vue="ajout"]'); if (await page.locator('#a-nouveau').count()) await page.click('#a-nouveau'); await page.fill('#a-desc', 'riz poulet'); await page.click('#a-envoi'); await page.waitForSelector('.resu'); };
  await page.evaluate(() => localStorage.removeItem('suivi.portions'));
  await analyse('elevee', 150);
  ok(await page.locator('.resu .incert').count() === 1 && /Estimation incertaine/.test(await texte('.resu .incert')), 'analyse incertaine : avertissement visible avant la liste');
  ok(await page.locator('.resu .port').count() === 0, 'portions : rien à proposer la première fois');
  ok(!/Incertitude elev/.test(await texte('.resu')), 'analyse incertaine : plus de mention « Incertitude elevee » en double');
  for (let n = 0; n < 4; n++) await page.locator('.resu [data-ai="0"][data-d="1"]').click();
  ok(/190 g/.test(await texte('.resu .resu-al li:first-child')), 'portions : riz corrigé à 190 g avec +');
  await page.click('#e-auj'); await page.waitForTimeout(500);
  ok(await page.locator('.resu .incert').count() === 0, 'analyse incertaine : avertissement retiré une fois enregistré');
  ok(await page.evaluate(() => { const o = JSON.parse(localStorage.getItem('suivi.portions')); const k = Object.keys(o); return k.length === 1 && /riz basmati/.test(k[0]) && o[k[0]].n === 190; }), 'portions : la correction est retenue (riz basmati cuit, 190 g), pas le poulet inchangé');
  await analyse('faible', 150);
  ok(await page.locator('.resu .incert').count() === 0, 'analyse sûre : pas d avertissement');
  ok(await page.locator('.resu .port-l').count() === 1 && /Riz basmati cuit : estimé 150 g, d’habitude 190 g/.test(await texte('.resu .port')), 'portions : à l analyse suivante, la portion habituelle est proposée');
  const k0 = await texte('#e-total');
  await page.click('[data-port="0"]');
  ok(/190 g/.test(await texte('.resu .resu-al li:first-child')) && await texte('#e-total') !== k0 && await page.locator('.resu .port').count() === 0, 'portions : Appliquer ajuste la quantité et le total, la proposition disparaît');
  await page.click('#a-abandon'); if (await page.locator('#modale-hote [data-mod="oui"]').count()) await page.click('#modale-hote [data-mod="oui"]');
  await analyse('faible', 190);
  ok(await page.locator('.resu .port').count() === 0, 'portions : rien à proposer quand l IA estime déjà ta portion');
  await page.click('#a-abandon'); if (await page.locator('#modale-hote [data-mod="oui"]').count()) await page.click('#modale-hote [data-mod="oui"]');
  iaRep = null; await page.evaluate(() => localStorage.removeItem('suivi.portions'));
  await page.click('nav button[data-vue="jour"]'); }

console.log('Pièces avec leur poids : nombre et grammes');
{ ok(await page.evaluate(() => { const p = qtePieces('1 pièce (environ 180g)'), o = qtePieces('2 oeufs (120 g)');
    return p.n === 1 && p.g === 180 && p.u === '1 pièce' && o.n === 2 && o.g === 120 && qtePieces('200 g') === null && qtePieces('1 bol de 250 ml') === null
      && qtePiecesTexte('1 pièce (environ 180g)', 2, 440) === '2 pièce (environ 440g)'; }), 'Pièces : nombre et poids lus dans la quantité, rien pour une quantité en grammes seuls');
  iaRep = { ok: true, enregistre: false, repas: 'Midi', date: jour(0), ia: 'flash-lite', incertitude: 'faible', note: '', aliments: [{ nom: 'Steak de boeuf grillé', quantite: '1 pièce (environ 180g)', kcal: 396, prot: 47, lip: 23, gluc: 0 }, { nom: 'Purée', quantite: 'environ 200g', kcal: 218, prot: 4, lip: 9, gluc: 30 }],
    total: { kcal: 614, prot: 51, lip: 32, gluc: 30 }, ligne: { repas: 'Midi', detail: 'Steak purée', kcal: 614, prot: 51, lip: 32, gluc: 30 } };
  await page.click('nav button[data-vue="ajout"]'); if (await page.locator('#a-nouveau').count()) await page.click('#a-nouveau');
  await page.fill('#a-desc', 'steak purée'); await page.click('#a-envoi'); await page.waitForSelector('.resu');
  const li = '.resu .resu-al li:first-child';
  ok(await page.locator(li + ' .al-mm').count() === 4 && await page.locator(li + ' [data-g="1"]').count() === 2 && /1 pièce/.test(await texte(li + ' .al-ctrl')) && /180 g/.test(await texte(li + ' .al-ctrl')), 'Pièces : deux réglages, nombre (1 pièce) et poids (180 g)');
  ok(await page.locator('.resu .resu-al li:nth-child(2) .al-mm').count() === 2, 'Pièces : une quantité en grammes seuls garde un seul réglage');
  for (let n = 0; n < 4; n++) await page.locator(li + ' [data-g="1"][data-d="1"]').click();
  ok(/220 g/.test(await texte(li + ' .al-ctrl')) && /484 kcal/.test(await texte(li + ' .al-kc')) && /1 pièce de 220 g/.test(await texte(li + ' .al-pp')), 'Pièces : poids d une pièce 180 → 220 g, 396 → 484 kcal');
  await page.locator(li + ' [data-ai="0"][data-d="1"]:not([data-g])').click();
  ok(/2 pièce/.test(await texte(li + ' .al-ctrl')) && /220 g/.test(await texte(li + ' .al-ctrl')) && /968 kcal/.test(await texte(li + ' .al-kc')) && /440 g en tout/.test(await texte(li + ' .al-pp')), 'Pièces : une pièce de plus garde 220 g par pièce (440 g, 968 kcal)');
  ok(await page.evaluate(() => S.ajout.resultat.aliments[0].quantite === '2 pièce (environ 440g)'), 'Pièces : la quantité enregistrée porte le nouveau poids total');
  await page.locator(li + ' [data-ai="0"][data-d="-1"]:not([data-g])').click();
  for (let n = 0; n < 30; n++) await page.locator(li + ' [data-g="1"][data-d="-1"]').click();
  ok(/^10 g$/.test((await page.locator(li + ' .al-q').nth(1).innerText()).trim()) && /22 kcal/.test(await texte(li + ' .al-kc')), 'Pièces : le poids ne descend pas sous 10 g');
  ok(await page.evaluate(() => document.getElementById('defile').scrollWidth <= document.getElementById('defile').clientWidth), 'Pièces : aucun débordement horizontal');
  await page.click('#a-abandon'); if (await page.locator('#modale-hote [data-mod="oui"]').count()) await page.click('#modale-hote [data-mod="oui"]');
  iaRep = null; await page.click('nav button[data-vue="jour"]'); }

console.log('Pièces, ordre inverse « 13g (1 pièce) »');
{ ok(await page.evaluate(() => { const p = qtePieces('13g (1 pièce)'), q = qtePieces('39 g (3 pièces)');
    return p.n === 1 && p.g === 13 && p.u === '1 pièce' && q.n === 3 && q.g === 39 && q.u === '3 pièces'
      && qtePiecesTexte('13g (1 pièce)', 3, 39) === '39g (3 pièces)' && qtePiecesTexte('39 g (3 pièces)', 1, 13) === '13 g (1 pièce)'
      && qtePiecesTexte('1 pièce (environ 180g)', 2, 440) === '2 pièce (environ 440g)'
      && qtePieces('150 g (2 tranches)').n === 2 && qtePiecesTexte('150 g (2 tranches)', 1, 75) === '75 g (1 tranche)' && qtePiecesTexte('20g (1 biscuit)', 2, 40) === '40g (2 biscuits)'
      && qtePiecesTexte('60 g (3 morceaux)', 1, 20) === '20 g (1 morceau)' && qtePiecesTexte('20 g (1 morceau)', 2, 40) === '40 g (2 morceaux)'
      && qtePiecesTexte('environ 30g (2 tranches fines)', 3, 45) === 'environ 45g (3 tranches fines)'
      && qtePieces('250 g (25 cl)') === null && qtePieces('100 g (2 g)') === null; }),
    'Pièces : les deux ordres lus, « X g (N mot) » réécrit dans le même ordre avec le pluriel (pièce, tranche, biscuit, morceau), pas pour une unité, l ancien format inchangé');
  iaRep = { ok: true, enregistre: false, repas: 'Soir', date: jour(0), ia: 'flash-lite', incertitude: 'faible', note: '', aliments: [{ nom: 'Krisprolls', quantite: '13g (1 pièce)', kcal: 51, prot: 2, lip: 1, gluc: 9 }],
    total: { kcal: 51, prot: 2, lip: 1, gluc: 9 }, ligne: { repas: 'Soir', detail: 'Krisprolls', kcal: 51, prot: 2, lip: 1, gluc: 9 } };
  await page.click('nav button[data-vue="ajout"]'); if (await page.locator('#a-nouveau').count()) await page.click('#a-nouveau');
  await page.fill('#a-desc', 'krisprolls'); await page.click('#a-envoi'); await page.waitForSelector('.resu');
  const li = '.resu .resu-al li:first-child';
  ok(await page.locator(li + ' .al-mm').count() === 4 && /1 pièce/.test(await texte(li + ' .al-ctrl')) && /13 g/.test(await texte(li + ' .al-ctrl')), 'Pièces inverse : deux réglages, nombre (1 pièce) et poids (13 g)');
  await page.locator(li + ' [data-ai="0"][data-d="1"]:not([data-g])').click();
  await page.locator(li + ' [data-ai="0"][data-d="1"]:not([data-g])').click();
  ok(await page.evaluate(() => S.ajout.resultat.aliments[0].quantite === '39g (3 pièces)') && /153 kcal/.test(await texte(li + ' .al-kc')) && /3 pièces de 13 g, 39 g en tout/.test(await texte(li + ' .al-pp')), 'Pièces inverse : 3 pièces → « 39g (3 pièces) », 153 kcal');
  await page.locator(li + ' [data-g="1"][data-d="1"]').click();
  ok(await page.evaluate(() => S.ajout.resultat.aliments[0].quantite === '60g (3 pièces)') && /235 kcal/.test(await texte(li + ' .al-kc')), 'Pièces inverse : poids d une pièce 13 → 20 g, « 60g (3 pièces) »');
  await page.click('#a-abandon'); if (await page.locator('#modale-hote [data-mod="oui"]').count()) await page.click('#modale-hote [data-mod="oui"]');
  iaRep = null; await page.click('nav button[data-vue="jour"]'); }

console.log('Note des repas');
{ const attendu = per => { const debut = per ? jour(-(per - 1)) : jour(-60); const R = LIGNES.filter(l => l.date >= debut && l.ia && /^[a-e]$/.test(l.nutriscore));
    const t = R.map(l => l.nutriscore).sort(); return { R, debut, L: t[Math.floor((t.length - 1) / 2)].toUpperCase(), nD: R.filter(l => l.nutriscore === 'd').length }; };
  const pret = () => page.waitForFunction(() => { const t = document.querySelector('.vue.on .nr'); return t && !/chargement/i.test(t.textContent); }, null, { timeout: 5000 });
  ok(await page.evaluate(() => nrMediane('aaabbcccde'.split('').map(l => ({ l }))) === 'b' && nrMediane('aaabbbccccdd'.split('').map(l => ({ l }))) === 'b' && nrMediane('cdd'.split('').map(l => ({ l }))) === 'd'),
    'Note des repas : lettre médiane (30 % A + 20 % B => B ; C, D, D => D)');
  await page.click('nav button[data-vue="courbes"]'); await page.click('.vue.on [data-cong="qualite"]'); await page.click('.vue.on [data-cper="30"]');
  await pret();
  let a = attendu(30), t = await texte('.vue.on .nr');
  ok(new RegExp('sur ' + a.R.length + ' repas consommés notés par l’IA · 30 derniers jours').test(t) && (await texte('.vue.on .nr .ns-note b')) === a.L && /médiane/.test(await texte('.vue.on .nr .ns-note')), 'Note des repas (30 j) : lettre médiane ' + a.L + ' sur les ' + a.R.length + ' repas consommés');
  ok(appels.some(x => x.action === 'journal' && x.debut === lundi(a.debut)), 'Note des repas : l historique de la période est chargé en une requête');
  ok(await page.evaluate(() => { const v = document.querySelector('.vue.on'), n = v.querySelector('.nr'), q = v.querySelector('.tuiles'); return !!(n && q && (q.compareDocumentPosition(n) & Node.DOCUMENT_POSITION_FOLLOWING) && !n.nextElementSibling); }), 'Note des repas : en dernier, après la qualité');
  ok((await page.locator('.vue.on .nr .nr-sem .nutri').count()) >= 4 && (await texte('.vue.on .nr [data-nrc="matin"]')).endsWith('B') && /–/.test(await texte('.vue.on .nr [data-nrc="soir"]')), 'Note des repas : une lettre par semaine, Matin B, Soir sans repas noté');
  ok(new RegExp('À retravailler D Blanc de poulet, Riz basmati cuit \\(midi\\) · ' + a.nD + ' fois').test(t) && !/\(150 g\)/.test(t), 'Note des repas : les repas D regroupés sans les quantités (' + a.nD + ' fois)');
  ok(await page.locator('.vue.on .nr details.aide .nr-topo li').count() === 5 && /Comment l’IA note un repas/.test(t) && /médiane/.test(await page.locator('.vue.on .nr details.aide').textContent()), 'Note des repas : topo des lettres A à E et de la médiane');
  ok(await page.evaluate(() => { const e = document.querySelector('.vue.on .nr'); return e.scrollWidth <= e.clientWidth; }), 'Note des repas : aucun débordement');
  await page.click('.vue.on [data-cper="7"]'); await pret();
  a = attendu(7); t = await texte('.vue.on .nr');
  ok(new RegExp('sur ' + a.R.length + ' repas consommés notés par l’IA · 7 derniers jours').test(t) && (await texte('.vue.on .nr .ns-note b')) === a.L && await page.locator('.vue.on .nr .nr-sem').count() === 0, 'Note des repas : suit le sélecteur (7 j : ' + a.R.length + ' repas, pas de ligne par semaine)');
  await page.click('.vue.on [data-cper="0"]'); await pret();
  a = attendu(0); t = await texte('.vue.on .nr');
  ok(new RegExp('sur ' + a.R.length + ' repas consommés notés par l’IA · depuis le début').test(t) && (await page.locator('.vue.on .nr .nr-sem .nutri').count()) === 8, 'Note des repas : Tout = depuis le début (' + a.R.length + ' repas), 8 semaines au plus');
  await page.click('.vue.on [data-cper="30"]');
  await page.click('.vue.on [data-cong="calories"]');
  ok(!/produit consommé|Qualité des produits scannés/.test(await texte('.vue.on')) && !/repas consommés notés/.test(await texte('.vue.on')), 'Calories : ni produits scannés (bloc retiré) ni notes IA des repas');
  await page.click('nav button[data-vue="jour"]'); }

console.log('Enregistrement immédiat (envoi en arrière-plan)');
{ const file = () => page.evaluate(() => JSON.parse(localStorage.getItem(S.pending) || '[]').length);
  const nData = () => appels.filter(a => a.action === 'data').length;
  const refaire = async () => {
    await page.click('nav button[data-vue="ajout"]');
    if (await page.locator('#a-nouveau').count()) await page.click('#a-nouveau');
    if (!(await page.locator('#rac-tr').count())) await page.click('nav button[data-vue="ajout"]');
    await page.click('#rac-tr'); await page.click('[data-rf-aj="0"]');
  };
  await page.evaluate(() => { fermerModale(); S.reglages = false; rendre(); });
  enrDelai = 2500; const d0 = nData(), n0 = appels.filter(a => a.action === 'enregistrer').length;
  await refaire(); const t0 = Date.now();
  await page.waitForSelector('.resu .bien', { timeout: 2000 });
  ok(Date.now() - t0 < 1000 && /kcal enregistrées en/.test(await texte('.resu .bien')) && await page.locator('#e-modif').count() === 1,
    'confirmation et « Modifier ce repas » tout de suite, sans attendre le serveur (qui met 2,5 s)');
  ok(await file() === 1, 'le repas est écrit dans la file avant l envoi (renvoyé à la prochaine ouverture si l appli est fermée)');
  const pv = await page.evaluate(() => { const p = S.file[0].payload, a = S.data.aujourdhui, m = a.parRepas[repasCle(p.repas)] || {};
    return { k: p.kcal, id: p.id, tot: a.kcal, m: m.kcal, n: a.repas, ligne: S.data.journal.filter(l => l.id === p.id).length }; });
  ok(pv.k > 0 && pv.tot === 900 + pv.k && pv.m >= pv.k && pv.n === 3 && pv.ligne === 1, 'Jour : repas ajouté tout de suite aux totaux du jour, au repas et au journal (provisoire)');
  await page.click('nav button[data-vue="jour"]');
  ok((await texte('.vue.on')).replace(/\s/g, '').includes(String(900 + pv.k) + 'kcalmangées'), 'Jour : le nouveau total s affiche sans attendre le serveur');
  await page.evaluate(() => { const A = S.ajout; A.enregistre = { id: A.resultat.id }; }); // même repas réenregistré (Modifier) avant la réponse
  await page.click('nav button[data-vue="ajout"]'); await page.click('#e-modif'); await page.click('#e-auj');
  ok(await page.evaluate(() => S.data.aujourdhui.kcal) === 900 + pv.k && await page.evaluate(id => S.data.journal.filter(l => l.id === id).length, pv.id) === 1,
    'Jour : réenregistrer le même repas ne le compte pas deux fois');
  await page.waitForTimeout(6500); // les deux envois passent l'un après l'autre (2,5 s chacun)
  ok(await file() === 0 && nData() > d0 && appels.filter(a => a.action === 'enregistrer').length >= n0 + 1 && await page.evaluate(() => S.data.aujourdhui.kcal) === 900,
    'réponse du serveur : file vidée, chiffres du serveur à la place du provisoire');
  enrDelai = 0; enrRefus = 'Session expirée.';
  await page.click('#e-modif'); await page.click('#e-auj'); await page.waitForTimeout(800);
  ok(/Non enregistré : Session expirée/.test(await texte('.resu .alerte')) && await page.locator('#e-auj').count() === 1 && await file() === 0,
    'refus du serveur : message rouge et bouton Enregistrer de retour, rien ne reste en file');
  enrDelai = 1200;
  await page.click('#e-auj'); await page.click('nav button[data-vue="jour"]'); await page.waitForTimeout(1800);
  ok(await page.locator('#modale-hote').count() === 1 && /n’a pas été enregistré : Session expirée/.test(await texte('#modale-hote')),
    'refus arrivé après avoir quitté Ajouter : une fenêtre prévient');
  await page.click('#modale-hote [data-mod="oui"]');
  ok(await page.evaluate(() => S.vue === 'ajout' && S.ajout.confirm === 'ko') && await page.locator('#e-auj').count() === 1, 'refus : « Voir » ramène au repas, prêt à être réenregistré');
  enrDelai = 0; enrRefus = ''; enr503 = true; const n1 = appels.filter(a => a.action === 'enregistrer').length;
  await page.click('#e-auj'); await page.waitForTimeout(2600);
  ok(/Repas gardé, il sera enregistré dès que possible/.test(await texte('.resu .bien')) && await file() === 1, 'serveur en panne : repas gardé en file');
  enr503 = false; await page.evaluate(() => rejouerPending()); await page.waitForTimeout(800);
  const ids = appels.filter(a => a.action === 'enregistrer').slice(n1).map(a => a.id);
  ok(await file() === 0 && ids.length >= 2 && ids.every(i => i === ids[0]), 'serveur revenu : file rejouée avec le même identifiant (pas de doublon)');
  await page.click('#e-modif'); enrDelai = 1500; await page.click('#e-auj'); await page.click('#a-nouveau').catch(() => {});
  enrRefus = 'Feuille indisponible.'; await page.waitForTimeout(2000);
  ok(/non enregistré : Feuille indisponible/.test(await texte('.histo')) && await page.evaluate(() => S.ajout.histo.length >= 1), 'refus après être passé à un autre repas : il revient en brouillon');
  enrDelai = 0; enrRefus = '';
  await page.evaluate(() => { S.ajout.histo = []; S.ajout.msgHisto = ''; ecrireRepasCache(); fermerModale(); rendre(); });
}

console.log('Nouveau jour (réveil le matin, décalage horaire)');
{ const visible = () => page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => false }); document.dispatchEvent(new Event('visibilitychange')); });
  const hier = await page.evaluate(() => { const x = new Date(); x.setDate(x.getDate() - 1); return isoLocal(x); });
  await page.evaluate(() => { fermerModale(); S.reglages = false; S.jour.date = null; S.vue = 'jour'; rendre(); });
  // les données gardées sont celles d'hier soir (3 127 kcal), le serveur met 2,5 s à répondre
  await page.evaluate(h => { const d = JSON.parse(JSON.stringify(S.data)); d.reference.date = h; d.aujourdhui = Object.assign({}, d.aujourdhui, { date: h, kcal: 3127, prot: 175, repas: 4, parRepas: { soir: { kcal: 2141 } } });
    d.jours = (d.jours || []).filter(j => j.date !== h); S.data = d; }, hier);
  dataDelai = 2500;
  await visible(); await page.waitForTimeout(150);
  const t = (await texte('.vue.on')).replace(/\s/g, '');
  ok(await page.evaluate(() => S.data.aujourdhui.date === auj() && S.data.aujourdhui.kcal === 0 && S.data.aujourdhui.repas === 0) && t.includes('0kcalmangées') && !t.includes('3127'),
    'réveil : aujourd hui repart tout de suite de zéro, sans afficher les repas d hier');
  ok(await page.evaluate(h => (S.data.jours.find(j => j.date === h) || {}).kcal === 3127, hier) && /Ce relevé date du/.test(await texte('.vue.on, header, body')),
    'réveil : la journée d hier passe dans l historique de la semaine, bandeau « se met à jour »');
  await page.waitForTimeout(3000);
  ok(await page.evaluate(() => S.data.aujourdhui.kcal === 900 && S.data.reference.date === auj()), 'réveil : les chiffres du serveur remplacent l affichage provisoire');
  dataDelai = 0;
  // décalage horaire : le serveur (heure de Paris) est déjà au lendemain
  const demain = await page.evaluate(() => { const x = new Date(); x.setDate(x.getDate() + 1); return isoLocal(x); });
  const n0 = appels.filter(a => a.action === 'data').length;
  await page.evaluate(dm => { S.data.reference.date = dm; S.data.aujourdhui.date = dm; rendre(); }, demain);
  ok(!(/Ce relevé date du/.test(await texte('body'))) && await page.evaluate(() => !jourChange()), 'décalage horaire (serveur en avance) : pas de bandeau « relevé daté », pas de rechargement forcé');
  await page.evaluate(() => { S.data.reference.date = auj(); S.data.aujourdhui.date = auj(); rendre(); });
  ok(appels.filter(a => a.action === 'data').length === n0, 'décalage horaire : aucun appel en boucle au serveur');
}

console.log('Note des repas : légende complète sous la barre');
ok(await page.evaluate(() => { const J = [];
    'abbbbbbbbbbbbccdddddddeeeeeee'.split('').forEach((l, i) => J.push({ date: auj(), ia: 'flash', nutriscore: l, id: 'lg' + i }));
    const h = blocNotesRepas({ jours: [{ date: auj(), repas: 1 }], journal: J }, 7), d = document.createElement('div'); d.innerHTML = h;
    const seg = [...d.querySelectorAll('.ns-seg')].map(x => x.textContent), leg = d.querySelector('.nr-leg');
    return seg[0] === '' && seg[2] === 'C' && /C\s*7 %/.test(leg.textContent) && /A\s*3 %/.test(leg.textContent) && leg.querySelectorAll('.nutri').length === 5; }),
  'Note des repas : C à 7 % avec sa lettre dans la barre, A à 3 % sans lettre mais dans la légende des 5 notes');

console.log('Note des repas : historique long chargé par tranches');
{ const j0 = appels.length;
  const r = await page.evaluate(async () => {
    window.__nrPause = 50;
    const d = JSON.parse(JSON.stringify(S.data)); d.__sem = {}; d.journal_depuis = plusJours(auj(), -14);
    d.journal = d.journal.filter(l => l.date >= d.journal_depuis);
    const vrai = S.data; S.data = d; S.nrErr = null;
    await nrCharger(d, plusJours(auj(), -150));
    const res = { err: S.nrErr ? S.nrErr.m : '', manque: nrManque(d, plusJours(auj(), -150)), vieux: d.journal.some(l => l.date < plusJours(auj(), -40)) };
    S.data = vrai; S.nrErr = null; window.__nrPause = 0; return res; });
  const js = appels.slice(j0).filter(a => a.action === 'journal');
  ok(!r.err && !r.manque && r.vieux && js.length >= 3 && js.every(a => (new Date(a.fin) - new Date(a.debut)) / 864e5 <= 62),
    'Note des repas : 150 jours d historique lus par tranches de 8 semaines (le serveur refuse plus de 62 jours), plus de semaine vide');
}

console.log('Modifier un repas d un autre jour : il reste à son jour');
{ const l = { id: 'jm1', ia: 'code-barres', date: jour(-3), repas: 'Soir', detail: 'Filets de harengs (100 g)', kcal: 163, prot: 17, lip: 11, gluc: 0, fibres: 0, sucres: 0, sodium: 2600, satures: 2, sucres_ajoutes: 0,
    aliments: [{ nom: 'Filets de harengs', quantite: '100 g', kcal: 163, prot: 17, lip: 11, gluc: 0, fibres: 0, sucres: 0, sodium: 2600, satures: 2, sucres_ajoutes: 0 }] };
  // comme le crayon du Journal : repas rouvert, ligne d'origine retenue
  await page.evaluate(x => { const A = S.ajout; A.repas = 'soir'; A.dateAutre = x.date; A.enregistre = { id: x.id, date: x.date, repas: x.repas, detail: x.detail, kcal: x.kcal };
    A.resultat = resultatDepuis(alimentsLigne(x), 'soir', 'Repris de ton journal, sans nouvelle analyse.'); A.resultat.ia = x.ia; A.confirm = null; S.vue = 'ajout'; S.reglages = false; rendre(); }, l);
  const lib = await page.evaluate(d => libJourCourt(d).toLowerCase(), l.date);
  ok((await texte('#e-auj')).includes('Soir · ' + lib) && !/aujourd’hui/.test(await texte('#e-auj')), 'repas rouvert depuis le Journal : le bouton principal propose son jour d origine (' + lib + ')');
  const n0 = appels.filter(a => a.action === 'enregistrer').length;
  await page.click('#e-auj'); await page.waitForTimeout(600);
  const p = appels.filter(a => a.action === 'enregistrer').slice(n0)[0] || {};
  ok(p.id === 'jm1' && p.date === l.date, 'enregistré à son jour d origine, même ligne (pas déplacé à aujourd hui)');
  await page.evaluate(() => { const A = S.ajout; A.enregistre = null; A.confirm = null; A.resultat = resultatDepuis([{ nom: 'Pomme', quantite: '1', kcal: 80 }], 'encas', ''); rendre(); });
  ok(/· aujourd’hui/.test(await texte('#e-auj')), 'nouveau repas : le bouton principal reste « aujourd’hui »');
  await page.evaluate(() => { const A = S.ajout; A.resultat = null; A.confirm = null; A.enregistre = null; S.data.journal = S.data.journal.filter(l => l.id !== 'jm1'); S.vue = 'jour'; rendre(); });
}

console.log('Note de l IA pour les nouveaux repas composés');
{ const enrs = () => appels.filter(a => a.action === 'enregistrer');
  const notes = () => appels.filter(a => a.action === 'repas' && /^Oeufs durs \(2 pièces\)/.test(a.description || ''));
  const vieux = { id: 'man1', ia: 'manuel', date: jour(-2), repas: 'Matin', detail: 'Oeufs durs (2 pièces), Krisprolls (26 g)', nutriscore: '', kcal: 257, prot: 17, lip: 13, gluc: 19, fibres: 2, sucres: 1, sodium: 300, satures: 4, sucres_ajoutes: 1,
    aliments: [{ nom: 'Oeufs durs', quantite: '2 pièces', kcal: 155, prot: 13, lip: 11, gluc: 1, fibres: 0, sucres: 1, sodium: 140, satures: 3, sucres_ajoutes: 0 },
      { nom: 'Krisprolls', quantite: '26 g', kcal: 102, prot: 4, lip: 2, gluc: 18, fibres: 2, sucres: 0, sodium: 160, satures: 1, sucres_ajoutes: 1 }] };
  await page.evaluate(r => { S.data.journal.unshift(r); ['suivi.anoter', 'suivi.anoter.etat', 'suivi.anoter.abandon'].forEach(k => localStorage.removeItem(k)); }, vieux);
  ok(await page.evaluate(() => NOTE_PAS) === 20000, 'note IA : 20 s entre deux notations');
  await page.evaluate(() => { window.__noteTest = true; window.__notePas = 300; notePause = 0; });
  const j0 = appels.filter(a => a.action === 'journal').length, n0 = notes().length;
  await page.evaluate(() => noterRepas());
  ok(notes().length === n0 && appels.filter(a => a.action === 'journal').length === j0 && await page.evaluate(() => lireANoter().length === 0),
    'plus de rattrapage : un ancien repas composé sans note n est pas noté, l historique n est pas relu');

  // nouveau repas composé : enregistré, puis noté en tâche de fond par les IA gratuites
  await page.evaluate(r => { const A = S.ajout; A.resultat = resultatDepuis(alimentsLigne(r), 'matin', ''); A.resultat.ia = 'manuel'; A.confirm = null; A.enregistre = null; S.vue = 'ajout'; rendre(); }, vieux);
  await page.evaluate(() => { notePause = Date.now() + 1e9; });   // pas de passage automatique pendant ce test
  await page.click('#e-auj'); await page.waitForTimeout(800);
  const idNouveau = await page.evaluate(() => S.ajout.enregistre.id);
  ok(await page.evaluate(id => lireANoter().some(x => x.l.id === id), idNouveau), 'nouveau repas composé : mis en file pour la note de l IA');
  // le vrai serveur renvoie le repas enregistré avec les données : on le simule
  await page.evaluate(id => { const it = lireANoter().find(x => x.l.id === id); if (it && !S.data.journal.some(l => l.id === id)) S.data.journal.unshift(JSON.parse(JSON.stringify(it.l))); }, idNouveau);
  await page.evaluate(() => { notePause = 0; return noterRepas(); });
  const notesNv = enrs().filter(p => p.id === idNouveau);
  const dernier = notesNv.slice(-1)[0] || {};
  ok(notesNv.length === 2 && notesNv[0].nutriscore === '' && enrs().indexOf(notesNv[0]) < enrs().indexOf(dernier), 'nouveau repas composé : enregistré d abord, puis noté en tâche de fond');
  ok(dernier.id === idNouveau && dernier.nutriscore === 'b' && dernier.evaluation && dernier.evaluation.lettre === 'B' && dernier.ia === 'manuel' && dernier.kcal === 257 && dernier.aliments.length === 2,
    'nouveau repas composé : noté B, même identifiant, aliments, quantités et calories inchangés');
  const q = notes().slice(-1)[0];
  ok(q.description === 'Oeufs durs (2 pièces), Krisprolls (26 g)' && q.photo === '' && q.ia_ordre.every(k => ['flash', 'lite', 'groq', 'gemma'].includes(k)),
    'nouveau repas composé : demande identique à une analyse tapée, IA gratuites seulement');
  ok(await page.evaluate(id => (S.data.journal.find(l => l.id === id) || {}).nutriscore === 'b', idNouveau) && await page.evaluate(() => noteEnAttenteHtml()) === '',
    'note visible tout de suite dans l appli, plus aucune mention une fois la file vide');

  // repas scanné : noté aussi, garde son origine « code-barres », compté dans la Note des repas
  const scan = Object.assign({}, vieux, { id: 'man6', date: jour(0), ia: 'code-barres', nutriscore: '', evaluation: null });
  await page.evaluate(x => { S.data.journal.unshift(x); aNoter(x); notePause = 0; dernierAppel = 0; }, scan);
  await page.evaluate(() => noterRepas());
  const ps = enrs().filter(p => p.id === 'man6').slice(-1)[0] || {};
  ok(ps.nutriscore === 'b' && ps.ia === 'code-barres' && ps.evaluation && ps.evaluation.lettre === 'B', 'repas scanné sans note : noté par l IA, reste marqué code-barres');
  ok(await page.evaluate(() => { const r = S.data.journal.find(l => l.id === 'man6'); return !estScan(r) && /sur 1 repas/.test(blocNotesRepas({ jours: [{ date: auj(), repas: 1 }], journal: [r] }, 7).replace(/<[^>]+>/g, ' ')); }),
    'repas scanné noté : compté dans « Note de tes repas »');
  ok(await page.evaluate(() => estScan({ ia: 'code-barres', nutriscore: 'a' }) && sansNoteIA({ id: 'x', ia: 'code-barres', nutriscore: 'a', aliments: [{ nom: 'Yaourt' }] })),
    'repas scanné avec seulement le Nutri-Score du produit : hors statistiques tant que l IA ne l a pas noté, et mis à noter');
  await page.evaluate(() => { S.data.journal = S.data.journal.filter(l => l.id !== 'man6'); });

  // IA indisponible : pause, rien d'enregistré, la file reste ; l'échec s'affiche avec « Réessayer »
  noteKO = true;
  await page.evaluate(r => { const x = Object.assign({}, r, { id: 'man9', date: auj() }); S.data.journal.unshift(x); aNoter(x); notePause = 0; }, vieux);
  const e1 = enrs().length; await page.evaluate(() => noterRepas());
  ok(enrs().length === e1 && await page.evaluate(() => lireANoter().length === 1 && notePause > Date.now()), 'IA indisponible : rien n est enregistré, le repas reste en file, nouvel essai plus tard');
  await page.click('nav button[data-vue="journal"]');
  ok(/encore 1 repas/.test(await texte('.vue.on .nr-att')) && /IA indisponible/.test(await texte('.vue.on .nr-att')) && /Réessayer/.test(await texte('.vue.on .nr-att')),
    'note IA : « encore 1 repas » et l échec avec son motif et « Réessayer » en haut du Journal');
  // un repas en échec passe en fin de file : le suivant est tenté au passage d'après
  await page.evaluate(r => { const x = Object.assign({}, r, { id: 'man8', date: auj() }); S.data.journal.unshift(x); const f = lireANoter(); f.push({ l: x, t: 0, q: 1 }); ecrireANoter(f); notePause = 0; }, vieux);
  const avant = notes().length; await page.evaluate(() => noterRepas());
  ok(await page.evaluate(() => lireANoter().map(x => x.l.id).join(',')) === 'man8,man9' && notes().length === avant + 1, 'échec sur un repas : il passe en fin de file, le suivant est tenté ensuite');
  for (let k = 0; k < 10; k++) await page.evaluate(() => { notePause = 0; return noterRepas(); });
  ok(await page.evaluate(() => lireANoter().length === 0), 'repas en échec abandonnés après 5 tentatives chacun (la file ne reste pas bloquée)');
  // supprimé entre-temps : jamais recréé
  noteKO = false;
  await page.evaluate(r => { const x = Object.assign({}, r, { id: 'man7', date: auj() }); aNoter(x); S.data.journal = S.data.journal.filter(l => l.id !== 'man7'); notePause = 0; dernierAppel = Date.now() + 1; }, vieux);
  const e2 = enrs().length; await page.evaluate(() => noterRepas());
  ok(enrs().length === e2 && await page.evaluate(() => lireANoter().length === 0), 'repas supprimé avant sa note : retiré de la file, jamais recréé');
  ok(await page.evaluate(async () => { let n = 0; const o = window.noterRepas; window.noterRepas = () => { n++; }; await rafraichir(); await new Promise(r => setTimeout(r, 500)); window.noterRepas = o; return n === 1; }),
    'note IA : lancée dès le rechargement des données, sans attendre le tour d une minute');
  ok(await page.evaluate(async () => { localStorage.setItem('suivi.anoter', '[]'); localStorage.removeItem('suivi.anoter.etat'); notePause = 0; S.vue = 'journal'; rendre();
      let n = 0; const o = window.rendre; window.rendre = () => { n++; o(); }; await noterRepas(); window.rendre = o; return n === 0; }),
    'note IA : rien à noter, pas de réaffichage du Journal (plus de « flash »)');
  await page.evaluate(() => { window.__noteTest = false; localStorage.removeItem('suivi.anoter.etat'); S.data.journal = S.data.journal.filter(l => !/^man/.test(l.id || '')); S.vue = 'jour'; S.ajout.resultat = null; S.ajout.confirm = null; rendre(); });
}

console.log('Affichage');
const deborde = () => page.evaluate(() => { const x = document.getElementById('defile'); return x.scrollWidth - x.clientWidth; });
for (const vue of ['jour', 'ajout', 'courbes', 'journal', 'coach']) {
  await page.click(`nav button[data-vue="${vue}"]`);
  ok(await deborde() <= 0, 'pas de débordement horizontal : ' + vue);
}
for (const o of ['poids', 'calories', 'purines', 'qualite', 'corps']) { await vaProgres(o); ok(await deborde() <= 0, 'pas de débordement horizontal : Progrès › ' + o); }
for (const k of ['pesee', 'pas', 'crise']) { await vaJourRac(k); ok(await deborde() <= 0 && await page.locator('.vue.on .jr-p').count() === 1, 'pas de débordement horizontal : Jour › ' + k + ' ouvert'); }
await page.click('.vue.on [data-jr="crise"]');
const petits = await page.evaluate(() => [...document.querySelectorAll('input,textarea,select')].filter(e => parseFloat(getComputedStyle(e).fontSize) < 16).length);
ok(petits === 0, 'champs en 16 px minimum (pas de zoom iOS)');
ok(erreurs.length === 0, 'aucune erreur JavaScript' + (erreurs.length ? ' : ' + erreurs.join(' | ') : ''));

{ const sw = (await import('node:fs')).readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
  ok(/addAll\(FILES\.map\(u => new Request\(u, \{cache: 'reload'\}\)\)\)/.test(sw) && /fetch\(req\.url, \{cache: 'no-cache'/.test(sw), 'service worker : index.html jamais pris dans le cache HTTP (mise à jour garantie)'); }
await navigateur.close();
console.log(echecs ? `\n${echecs} échec(s)` : '\nTout est vert.');
process.exit(echecs ? 1 : 0);
