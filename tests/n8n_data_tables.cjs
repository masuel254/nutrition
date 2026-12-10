// Test hors n8n de la migration Google Sheets → Data Tables (workflow v74) : nœud de lecture commun
// (tools/dt_lecture_n8n.js), écritures (valeurs en texte, clés d'upsert), suppression d'un repas, câblage.
// Lit n8n/Agent_Nutrition.json (absent du dépôt : node tools/recup_workflow.mjs). Données synthétiques.
// Usage : node tests/n8n_data_tables.cjs
const fs = require('fs');
if (!fs.existsSync('n8n/Agent_Nutrition.json')) { console.log('n8n/Agent_Nutrition.json absent : test sauté (node tools/recup_workflow.mjs).'); process.exit(0); }
const w = JSON.parse(fs.readFileSync('n8n/Agent_Nutrition.json', 'utf8'));
const N = Object.fromEntries(w.nodes.map(n => [n.name, n])), C = w.connections;
const vers = (a, i = 0) => (((C[a] || {}).main || [])[i] || []).map(c => c.node);
let ko = 0; const t = (c, m) => { console.log((c ? '  ok   ' : '  ÉCHEC ') + m); if (!c) ko++; };
const LECT = fs.readFileSync('tools/dt_lecture_n8n.js', 'utf8');
const lire = items => new Function('$input', 'return (function(){' + LECT + '})()')({ all: () => items.map(j => ({ json: j })) }).map(i => i.json);
const DT = w.nodes.filter(n => n.type === 'n8n-nodes-base.dataTable');
// ---- lecture ----
const ligne = { id: 41, createdAt: '2026-01-05T08:00:00.000Z', updatedAt: '2026-01-05T08:00:00.000Z', id_repas: 'r-1767600000000-ab', uid: 'u-test', date: '2026-01-05', kcal: '520', prot: '31.5', fibres: '', satures: null, nutriscore: 'b', detail: '2 œufs', code: '0042', token: '123' };
let r = lire([ligne]);
t(r.length === 1 && r[0].row_number === 41 && r[0].id === 'r-1767600000000-ab' && !('id_repas' in r[0]) && !('createdAt' in r[0]) && !('updatedAt' in r[0]), 'lecture : row_number = identifiant de la ligne, id_repas redevient id, champs système retirés');
t(r[0].kcal === 520 && r[0].prot === 31.5 && r[0].fibres === '' && r[0].satures === '' && r[0].nutriscore === 'b' && r[0].date === '2026-01-05', 'lecture : nombres rendus en nombres, cases vides en texte vide (comme Sheets)');
t(r[0].code === '0042' && r[0].token === '123' && r[0].uid === 'u-test', 'lecture : identifiants laissés en texte');
t(lire([{ id: 3, createdAt: 'x', updatedAt: 'x', id_crise: 'c-9', intensite: '7' }])[0].id === 'c-9', 'lecture : id_crise redevient id');
t(JSON.stringify(lire([{}])) === '[{}]' && JSON.stringify(lire([])) === '[{}]', 'lecture : table vide, un élément vide (comme alwaysOutputData)');
t(lire([{ error: 'quota' }])[0].error === 'quota', 'lecture : erreur tolérée transmise telle quelle');
// ---- câblage des lectures ----
const lectures = DT.filter(n => n.parameters.operation === 'get');
t(lectures.length === 32 && lectures.every(n => n.name.endsWith(' DT') && N[n.name.slice(0, -3)] && N[n.name.slice(0, -3)].parameters.jsCode === LECT
  && vers(n.name)[0] === n.name.slice(0, -3) && n.parameters.returnAll === true && n.parameters.orderByColumn === 'id' && n.parameters.orderByDirection === 'ASC'),
  'lectures : 32 nœuds Data Table, chacun suivi du nœud de lecture commun portant l ancien nom, tri par identifiant');
t(N['Read Users API DT'].onError === 'continueRegularOutput' && N['Read Users API DT'].executeOnce && vers('Users en cache?')[0] === 'Read Users API DT', 'lectures : options gardées (Users : erreur tolérée, une seule fois)');
// ---- écritures ----
const ecr = DT.filter(n => n.parameters.operation !== 'get');
const enTexte = e => new Function('$json', 'return ' + e.slice(3, -2))({ a: 12, b: null, c: { x: 1 }, d: 'oui' });
const vals = ecr.flatMap(n => Object.values((n.parameters.columns || {}).value || {}));
t(vals.length > 100 && vals.every(v => typeof v === 'string' && v.startsWith("={{ ((v)=>v===undefined||v===null?'':")), 'écritures : toutes les valeurs passent en texte');
const ex = "={{ ((v)=>v===undefined||v===null?'':(typeof v==='object'?JSON.stringify(v):String(v)))($json.a) }}";
t(enTexte(ex) === '12' && enTexte(ex.replace('$json.a', '$json.b')) === '' && enTexte(ex.replace('$json.a', '$json.c')) === '{"x":1}' && enTexte(ex.replace('$json.a', '$json.e')) === '', 'écritures : nombre, vide, objet, absent');
const ups = ecr.filter(n => n.parameters.operation === 'upsert');
t(ups.length === 13 && ups.every(n => { const c = n.parameters.filters.conditions; return c.length === 1 && c[0].condition === 'eq' && c[0].keyValue === n.parameters.columns.value[c[0].keyName]; }), 'upserts : 13, une clé chacun, même valeur que la colonne écrite');
t(N['Journal Append API'].parameters.operation === 'upsert' && N['Journal Append API'].parameters.filters.conditions[0].keyName === 'id_repas' && !('id' in N['Journal Append API'].parameters.columns.value)
  && N['Crises Upsert'].parameters.filters.conditions[0].keyName === 'id_crise', 'upserts : Journal sur id_repas, Crises sur id_crise');
t(ecr.every(n => n.alwaysOutputData) && N['Mesures Upsert API'].onError === 'continueErrorOutput' && vers('Mesures Upsert API', 1)[0] === 'Respond Ecriture KO', 'écritures : réponse toujours envoyée, sortie d erreur gardée');
// ---- suppression ----
const del = ecr.filter(n => n.parameters.operation === 'deleteRows');
t(del.length === 2 && del.every(n => n.parameters.filters.conditions[0].keyName === 'id'), 'suppressions : par identifiant de ligne');
const run = (name, refs, input) => new Function('$input', '$', 'return (function(){' + N[name].parameters.jsCode + '})()')({ all: () => input.map(j => ({ json: j })) }, n => ({ first: () => ({ json: refs[n] }) }));
const rows = lire([{ id: 7, createdAt: 'x', updatedAt: 'x', id_repas: 'r-1', uid: 'u-test', date: '2026-01-05', repas: 'midi', detail: 'pâtes', kcal: '600' },
  { id: 9, createdAt: 'x', updatedAt: 'x', id_repas: 'r-2', uid: 'u-test', date: '2026-01-05', repas: 'soir', detail: 'soupe', kcal: '300' }]);
r = run('Locate Del API', { 'Auth API': { uid: 'u-test', corps: { id: 'r-2' } } }, rows);
t(r[0].json.trouve && r[0].json.startIndex === 9, 'Locate Del API : identifiant de la ligne à supprimer');
r = run('Locate Del API', { 'Auth API': { uid: 'u-test', corps: { date: '2026-01-05', repas: 'midi', detail: 'pâtes', kcal: 600 } } }, rows);
t(r[0].json.startIndex === 7, 'Locate Del API : ancienne ligne sans id retrouvée par son contenu');
t(!w.nodes.some(n => /googleSheets/i.test(n.type)) && DT.every(n => /^nutrition_/.test(n.parameters.dataTableId.cachedResultName) && n.parameters.dataTableId.value), 'plus aucun nœud Google Sheets');
console.log(ko ? ko + ' échec(s)' : 'Tout est vert.'); process.exit(ko ? 1 : 0);
