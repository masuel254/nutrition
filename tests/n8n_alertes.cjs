// Test hors n8n des alertes et notifications dans l'appli, et de la sauvegarde sur le VPS (workflow v73) :
// Format Alerte (tools/alertes_n8n.js), Notif Admin I/R, Build Admin API (alertes, vu, sauvegarde),
// Build Sauvegarde, câblage. Lit n8n/Agent_Nutrition.json (absent du dépôt : node tools/recup_workflow.mjs).
// Données synthétiques. Usage : node tests/n8n_alertes.cjs
const fs = require('fs');
if (!fs.existsSync('n8n/Agent_Nutrition.json')) { console.log('n8n/Agent_Nutrition.json absent : test sauté (node tools/recup_workflow.mjs).'); process.exit(0); }
const w = JSON.parse(fs.readFileSync('n8n/Agent_Nutrition.json', 'utf8'));
const N = Object.fromEntries(w.nodes.map(n => [n.name, n])), C = w.connections;
const vers = (a, i = 0) => (((C[a] || {}).main || [])[i] || []).map(c => c.node);
let ko = 0; const t = (c, m) => { console.log((c ? '  ok   ' : '  ÉCHEC ') + m); if (!c) ko++; };
const helpers = fichier => ({
  prepareBinaryData: async (buf, nom, mime) => ({ data: buf.toString('base64'), fileName: nom, mimeType: mime }),
  getBinaryDataBuffer: async () => { if (fichier == null) throw new Error('pas de binaire'); return Buffer.from(fichier, 'utf8'); } });
const run = async (js, refs, st, fichier) => new Function('$input', '$', '$getWorkflowStaticData', 'return (async function(){' + js + '}).call(this)')
  .call({ helpers: helpers(fichier) }, { first: () => ({ json: {} }), all: () => [] },
    n => { if (!(n in refs)) throw new Error('nœud non exécuté : ' + n); return { first: () => ({ json: refs[n][0] }), all: () => refs[n].map(j => ({ json: j })) }; }, () => st);
const lireBin = b => JSON.parse(Buffer.from(b.data, 'base64').toString('utf8'));
(async () => {
  // ---- Format Alerte ----
  const FA = fs.readFileSync('tools/alertes_n8n.js', 'utf8');
  const erreur = m => ({ 'Error Trigger': [{ workflow: { name: 'Agent Nutrition' }, execution: { id: '42', lastNodeExecuted: 'Read Users API', error: { message: m } } }] });
  const stE = {};
  let r = await run(FA, erreur('quota'), stE, null);
  let L = lireBin(r[0].binary.data);
  t(L.length === 1 && L[0].type === 'erreur' && /Read Users API : quota/.test(L[0].texte) && L[0].exec === '42' && r[0].binary.data.fileName === 'alertes.json', 'Format Alerte : première alerte, fichier absent');
  r = await run(FA, erreur('quota'), stE, JSON.stringify(L));
  t(r.length === 0, 'Format Alerte : même erreur moins de 30 min après, ignorée');
  r = await run(FA, erreur('autre'), stE, JSON.stringify(Array.from({ length: 50 }, (_, i) => ({ t: i + 1, type: 'erreur', texte: 'x' + i }))));
  L = lireBin(r[0].binary.data);
  t(L.length === 50 && L[0].texte === 'x1' && /autre/.test(L[49].texte), 'Format Alerte : 50 dernières gardées');
  r = await run(FA, erreur('illisible'), {}, 'pas du json');
  t(lireBin(r[0].binary.data).length === 1, 'Format Alerte : fichier abîmé repris à zéro');
  // ---- Notifications admin ----
  const stW = {};
  for (const nm of ['Notif Admin I', 'Notif Admin R']) {
    r = await run(N[nm].parameters.jsCode, { 'Build Invite API': [{ etape: nm.endsWith('I') ? 'inscription' : 'reconnexion', notif: '👋 Alice ' + nm }] }, stW);
    t(r[0].json.ok && N[nm].type === 'n8n-nodes-base.code' && vers(nm)[0] === 'Respond Invite', nm + ' : notification gardée, plus de Telegram');
  }
  t(stW.notifsAdmin.length === 2 && stW.notifsAdmin[1].type === 'reconnexion', 'notifications rangées dans staticData.notifsAdmin');
  // ---- Build Admin API ----
  const BA = N['Build Admin API'].parameters.jsCode;
  const users = [{ uid: 'a1', prenom: 'Admin', statut: 'actif', role: 'administrateur' }, { uid: 'b2', prenom: 'Bob', statut: 'actif', role: 'utilisateur' }];
  const refs = (op, role = 'administrateur') => ({ 'Auth API': [{ uid: 'a1', role, corps: { op } }], 'Users API': users, 'Read Invitations A': [] });
  const fichierAlertes = JSON.stringify([{ t: 1000, type: 'erreur', texte: 'Erreur ancienne' }, { t: 9e12, type: 'erreur', texte: 'Erreur récente' }]);
  r = await run(BA, refs('liste'), stW, fichierAlertes);
  let rep = r[0].json.reponse;
  t(rep.ok && rep.alertes.length === 4 && rep.alertes[0].texte === 'Erreur récente' && rep.alertes[3].texte === 'Erreur ancienne' && rep.alertes.some(a => a.type === 'inscription') && rep.alertes_vu === 0,
    'Build Admin API : erreurs du fichier et notifications, plus récentes d abord');
  r = await run(BA, refs('liste'), {}, null);
  t(r[0].json.reponse.ok && r[0].json.reponse.alertes.length === 0, 'Build Admin API : sans fichier d alertes, liste vide');
  r = await run(BA, refs('vu'), stW, fichierAlertes);
  t(r[0].json.reponse.ok && stW.alertesVu > 0 && r[0].json.reponse.alertes_vu === stW.alertesVu && !r[0].json.ecrire, 'Build Admin API : op vu retient l heure de lecture');
  const sauv = JSON.stringify({ sauvegarde: '2026-01-04', feuilles: { Users: [] } });
  r = await run(BA, refs('sauvegarde'), stW, sauv);
  t(r[0].json.reponse.ok && r[0].json.reponse.sauvegarde === sauv && !r[0].json.ecrire, 'Build Admin API : sauvegarde renvoyée');
  r = await run(BA, refs('sauvegarde'), stW, null);
  t(!r[0].json.reponse.ok && /chaque nuit/.test(r[0].json.reponse.erreur), 'Build Admin API : pas encore de sauvegarde');
  r = await run(BA, refs('sauvegarde', 'utilisateur'), stW, sauv);
  t(!r[0].json.reponse.ok && !r[0].json.reponse.sauvegarde, 'Build Admin API : sauvegarde refusée à un invité');
  // ---- Build Sauvegarde ----
  const BS = N['Build Sauvegarde'].parameters.jsCode;
  const S = { 'Read Users S': [{ uid: 'a1', prenom: 'Admin', token: 'secret-synthetique', row_number: 2 }], 'Read Journal S': [{ uid: 'a1', aliment: 'pomme' }], 'Read Poids S': [], 'Read Params S': [], 'Read Activite S': [], 'Read Mesures S': [] };
  const RD = global.Date;
  const fixe = iso => { global.Date = class extends RD { constructor(...a) { super(...(a.length ? a : [iso])); } static now() { return new RD(iso).getTime(); } }; };
  fixe('2026-01-06T02:17:00Z'); r = await run(BS, S, {}); global.Date = RD;
  t(r.length === 1 && r[0].json.chemin === 'sauvegarde_derniere.json' && !/secret-synthetique/.test(Buffer.from(r[0].binary.data.data, 'base64').toString()) && lireBin(r[0].binary.data).feuilles.Journal.length === 1,
    'Build Sauvegarde : un fichier en semaine, sans jeton');
  fixe('2026-01-04T02:17:00Z'); r = await run(BS, S, {}); global.Date = RD;
  t(r.length === 2 && /^sauvegarde_s[0-7]\.json$/.test(r[1].json.chemin), 'Build Sauvegarde : le dimanche, copie tournante sur 8 semaines');
  // ---- câblage ----
  t(vers('Read Invitations A')[0] === 'Lit Fichier A' && vers('Lit Fichier A')[0] === 'Build Admin API' && N['Lit Fichier A'].executeOnce && N['Lit Fichier A'].onError === 'continueRegularOutput'
    && /sauvegarde_derniere\.json/.test(N['Lit Fichier A'].parameters.fileSelector) && /alertes\.json/.test(N['Lit Fichier A'].parameters.fileSelector), 'câblage : fichier lu avant Build Admin API');
  t(vers('Build Sauvegarde')[0] === 'Ecrit Sauvegarde' && N['Ecrit Sauvegarde'].parameters.operation === 'write' && /3 \* \* \*$/.test(N['Planif Sauvegarde'].parameters.rule.interval[0].expression), 'câblage : sauvegarde écrite chaque nuit sur le VPS');
  t(!w.nodes.some(n => /telegram/i.test(n.type)), 'plus aucun nœud Telegram');
  console.log(ko ? ko + ' échec(s)' : 'Tout est vert.'); process.exit(ko ? 1 : 0);
})();
