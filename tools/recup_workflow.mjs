// Récupère le workflow « Agent Nutrition » publié dans n8n et le pose dans n8n/Agent_Nutrition.json (ignoré par git).
// L'ancienne copie part d'abord dans n8n/archives/. Clé lue dans N8N_API_KEY (jamais affichée), serveur dans N8N_URL.
// Usage : node tools/recup_workflow.mjs
import fs from 'node:fs';
const URL_ = (process.env.N8N_URL || 'https://vps-444b360b.vps.ovh.net').replace(/\/+$/, '');
const CLE = process.env.N8N_API_KEY, ID = 'mrlALQs4SSJxZpr9', DEST = 'n8n/Agent_Nutrition.json';
if (!CLE) { console.error('N8N_API_KEY absente : exporte le workflow depuis n8n (… > Download) vers ' + DEST + '.'); process.exit(1); }
const r = await fetch(`${URL_}/api/v1/workflows/${ID}`, { headers: { 'X-N8N-API-KEY': CLE } });
if (!r.ok) { console.error('n8n a répondu ' + r.status + ' : ' + (await r.text()).slice(0, 200)); process.exit(1); }
const w = await r.json();
const pub = w.activeVersion && w.activeVersion.nodes ? w.activeVersion : w;   // version publiée (celle qui tourne)
const sortie = { name: w.name, nodes: pub.nodes, connections: pub.connections, settings: w.settings, staticData: w.staticData || null,
  pinData: {}, meta: w.meta || null, active: w.active, id: w.id, versionId: w.activeVersionId || w.versionId };
fs.mkdirSync('n8n/archives', { recursive: true });
if (fs.existsSync(DEST)) { const t = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 16); fs.copyFileSync(DEST, `n8n/archives/Agent_Nutrition_avant_${t}.json`); }
fs.writeFileSync(DEST, JSON.stringify(sortie, null, 2));
console.log(`${DEST} : ${sortie.nodes.length} nœuds, version ${sortie.versionId}, ${w.active ? 'actif' : 'INACTIF'}.`);
