// Test hors n8n des photos d'évolution sur le VPS (workflow v72, secours Telegram retiré en v73) : Build Photo API, Photo Row API,
// Build Photo Get, Build Photo Gerer API, Reponse Photo Gerer, et le câblage des nœuds fichier.
// Lit n8n/Agent_Nutrition.json (absent du dépôt : node tools/recup_workflow.mjs). Données synthétiques.
// Usage : node tests/n8n_photos_vps.cjs
const fs = require('fs');
if (!fs.existsSync('n8n/Agent_Nutrition.json')) { console.log('n8n/Agent_Nutrition.json absent : test sauté (node tools/recup_workflow.mjs).'); process.exit(0); }
const w = JSON.parse(fs.readFileSync('n8n/Agent_Nutrition.json', 'utf8'));
const N = Object.fromEntries(w.nodes.map(n => [n.name, n])), C = w.connections;
const helpers = { prepareBinaryData: async (buf, nom, mime) => ({ data: buf.toString('base64'), fileName: nom, mimeType: mime }) };
const run = async (name, refs, input = []) => new Function('$input', '$', '$getWorkflowStaticData', 'return (async function(){' + N[name].parameters.jsCode + '}).call(this)')
  .call({ helpers }, { first: () => input[0], all: () => input }, n => { if (!(n in refs)) throw new Error('nœud non exécuté : ' + n); return { first: () => refs[n][0], all: () => refs[n] }; }, () => ({}));
let ko = 0; const t = (c, m) => { console.log((c ? '  ok   ' : '  ÉCHEC ') + m); if (!c) ko++; };
const vers = (a, i = 0) => ((C[a] || {}).main || [])[i] || [];
(async () => {
  const auth = c => [{ json: { uid: 'u-test_1', prenom: 'Test', chat_id: '', corps: c } }];
  const b64 = Buffer.alloc(3000, 7).toString('base64');
  // enregistrement
  let r = await run('Build Photo API', { 'Auth API': auth({ type: 'face', photo: b64, date: '2026-01-05' }) });
  const j = r[0].json;
  t(j.valide && /^photo_u-test_1_2026-01-05_face_[0-9a-f]{16}\.jpg$/.test(j.chemin) && r[0].binary.data.fileName, 'Build Photo API : nom de fichier sur le VPS, sans Telegram (compte sans chat_id accepté)');
  t(!/Telegram/.test(N['Build Photo API'].parameters.jsCode.split('\n').filter(l => !l.startsWith('//')).join('\n')), 'Build Photo API : plus de dépendance à Telegram');
  r = await run('Photo Row API', { 'Build Photo API': [{ json: j }] });
  t(r[0].json.fichier === 'vps:' + j.chemin && r[0].json.cle === 'u-test_1|2026-01-05|photo_face', 'Photo Row API : Mesures.fichier = vps:<nom>');
  t(vers('Photo ok?')[0].node === 'Photo Ecrit API' && vers('Photo Ecrit API')[0].node === 'Photo Row API' && vers('Photo Ecrit API', 1)[0].node === 'Respond Photo KO'
    && N['Photo Ecrit API'].parameters.fileName.includes('/home/node/.n8n-files/') && !N['Photo Send API'], 'câblage : écriture sur le VPS, erreur vers Respond Photo KO, plus de Photo Send API');
  // lecture
  const lignes = [{ json: { uid: 'u-test_1', type: 'photo_face', fichier: 'vps:photo_u-test_1_x.jpg' } }, { json: { uid: 'u-test_1', type: 'photo_profil', fichier: 'AgACtg#123:45' } }, { json: { uid: 'autre', fichier: 'vps:photo_autre.jpg' } }];
  r = await run('Build Photo Get', { 'Auth API': auth({ fichier: 'vps:photo_u-test_1_x.jpg' }), 'Read Mesures G': lignes });
  t(r[0].json.valide && r[0].json.vps === true && r[0].json.chemin === 'photo_u-test_1_x.jpg', 'Build Photo Get : photo du VPS');
  r = await run('Build Photo Get', { 'Auth API': auth({ fichier: 'AgACtg#123:45' }), 'Read Mesures G': lignes });
  t(r[0].json.valide && r[0].json.vps === false && r[0].json.fichier === 'AgACtg', 'Build Photo Get : ancienne photo Telegram (secours)');
  r = await run('Build Photo Get', { 'Auth API': auth({ fichier: 'vps:photo_autre.jpg' }), 'Read Mesures G': lignes });
  t(!r[0].json.valide, 'Build Photo Get : la photo d un autre compte est refusée');
  r = await run('Build Photo Get', { 'Auth API': auth({ fichier: 'vps:../../etc/passwd' }), 'Read Mesures G': [{ json: { uid: 'u-test_1', fichier: 'vps:../../etc/passwd' } }] });
  t(r[0].json.chemin === '....etcpasswd', 'Build Photo Get : pas de remontée de dossier dans le chemin');
  t(vers('Photo Get ok?')[0].node === 'Photo VPS?' && vers('Photo VPS?')[0].node === 'Photo Lit API' && vers('Photo VPS?', 1)[0].node === 'Respond Photo Get KO'
    && vers('Photo Lit API')[0].node === 'Photo B64 API' && vers('Photo Lit API', 1)[0].node === 'Respond Photo Get KO', 'câblage : lecture sur le VPS (plus de secours Telegram)');
  // suppression
  const mes = [{ json: { uid: 'u-test_1', type: 'photo_face', date: '2026-01-05', row_number: 7, fichier: 'vps:photo_u-test_1_a.jpg' } }, { json: { uid: 'u-test_1', type: 'photo_profil', date: '2026-01-05', row_number: 8, fichier: 'AgAC#99:12' } }];
  r = await run('Build Photo Gerer API', { 'Auth API': auth({ op: 'suppr', type: 'face', date: '2026-01-05' }), 'Read Mesures PG': mes });
  t(r[0].json.valide && r[0].json.vps === 'photo_u-test_1_a.jpg' && !r[0].json.msg_arch && r[0].json.reponse.archive === true, 'Build Photo Gerer API : suppression d une photo du VPS');
  const bg = r[0].json;
  r = await run('Build Photo Gerer API', { 'Auth API': auth({ op: 'suppr', type: 'profil', date: '2026-01-05' }), 'Read Mesures PG': mes });
  t(r[0].json.msg_arch === '12' && r[0].json.chat_arch === '99' && !r[0].json.vps, 'Build Photo Gerer API : ancienne photo Telegram inchangée');
  r = await run('Reponse Photo Gerer', { 'Build Photo Gerer API': [{ json: bg }], 'Photo Efface API': [{ json: { fileName: 'x' } }] });
  t(r[0].json.reponse.archive === true, 'Reponse Photo Gerer : fichier du VPS effacé');
  r = await run('Reponse Photo Gerer', { 'Build Photo Gerer API': [{ json: bg }], 'Photo Efface API': [{ json: { error: 'disque' } }] });
  t(r[0].json.reponse.archive === false, 'Reponse Photo Gerer : échec d effacement signalé');
  r = await run('Photo Vide API', { 'Build Photo Gerer API': [{ json: bg }] });
  t(r[0].json.chemin === 'photo_u-test_1_a.jpg' && r[0].binary.data, 'Photo Vide API : contenu vide pour écraser le fichier');
  t(vers('Archive a effacer?')[0].node === 'Archive VPS?' && vers('Archive VPS?')[0].node === 'Photo Vide API' && vers('Photo Vide API')[0].node === 'Photo Efface API'
    && vers('Photo Efface API')[0].node === 'Reponse Photo Gerer' && vers('Archive VPS?', 1)[0].node === 'Reponse Photo Gerer'
    && !w.nodes.some(n => /telegram/i.test(n.type)), 'câblage : effacement sur le VPS, plus aucun nœud Telegram');
  console.log(ko ? ko + ' échec(s)' : 'Tout est vert.'); process.exit(ko ? 1 : 0);
})();
