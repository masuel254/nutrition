// Test hors n8n du cache de la feuille Users (workflow v70) : nœuds « Cache Users API », « Users API », « Auth API ».
// Lit n8n/Agent_Nutrition.json (absent du dépôt : récupérer avec node tools/recup_workflow.mjs). Données synthétiques.
// Usage : node tests/n8n_cache_users.cjs
if(!require('fs').existsSync('n8n/Agent_Nutrition.json')){console.log('n8n/Agent_Nutrition.json absent : test sauté (node tools/recup_workflow.mjs).');process.exit(0);}
const fs=require('fs');const w=JSON.parse(fs.readFileSync('n8n/Agent_Nutrition.json','utf8'));
const N=Object.fromEntries(w.nodes.map(n=>[n.name,n]));
const run=(name,input,sd,refs={})=>new Function('$input','$','$getWorkflowStaticData',N[name].parameters.jsCode)(
  {first:()=>input[0],all:()=>input},n=>({first:()=>(refs[n]||[])[0],all:()=>refs[n]||[]}),()=>sd);
const ROWS=[{uid:'u1',token:'T1',statut:'actif',prenom:'Sam',role:'admin'},{uid:'u2',token:'T2',statut:'actif',prenom:'Invité'}];
const req=(token,action)=>[{json:{body:JSON.stringify({token,action}),query:{}}}];
let ok=0,ko=0;const t=(c,m)=>{console.log((c?'  ok   ':'  ÉCHEC ')+m);c?ok++:ko++;};
const sd={};
// 1. cache vide -> lire
t(run('Cache Users API',req('T1','data'),sd)[0].json._lire===true,'cache vide : lecture');
// lecture fraîche -> mise en cache
let r=run('Users API',ROWS.map(j=>({json:j})),sd);t(r.length===2&&sd.usersCache&&sd.usersCache.rows.length===2,'lecture : lignes passées et mises en cache');
// 2. cache frais + jeton connu -> pas de lecture, Users API rend la copie
t(run('Cache Users API',req('T1','enregistrer'),sd)[0].json._lire===false,'jeton connu, cache frais : pas de lecture');
r=run('Users API',[{json:{_lire:false}}],sd);t(r.length===2&&r[0].json.uid==='u1','copie rendue depuis le cache');
// Auth API sur la copie
const a=run('Auth API',r,sd,{'Webhook API':req('T1','enregistrer')});t(a[0].json.valide===true&&a[0].json.uid==='u1','Auth API valide sur la copie');
// 3. jeton inconnu -> lire
t(run('Cache Users API',req('T9','data'),sd)[0].json._lire===true,'jeton inconnu : lecture');
// 4. action qui écrit -> lire + invalidation 20 s
t(run('Cache Users API',req('T1','favoris'),sd)[0].json._lire===true&&sd.usersInval>Date.now(),'favoris : lecture et cache suspendu');
t(run('Cache Users API',req('T1','data'),sd)[0].json._lire===true,'juste après une écriture : relecture');
sd.usersInval=0;
// 5. TTL dépassé
sd.usersCache.t=Date.now()-301000;t(run('Cache Users API',req('T1','data'),sd)[0].json._lire===true,'cache de plus de 5 min : lecture');
// 6. quota : erreur -> dernière copie
r=run('Users API',[{json:{error:'The service is receiving too many requests from you'}}],sd);t(r.length===2,'Sheets refuse : dernière copie reprise');
// 7. quota sans copie -> erreur levée
let th=false;try{run('Users API',[{json:{error:'quota'}}],{});}catch(e){th=/Users impossible/.test(e.message);}t(th,'Sheets refuse sans copie : erreur comme avant');
// 8. photo force la lecture
sd.usersCache.t=Date.now();t(run('Cache Users API',req('T1','photo'),sd)[0].json._lire===true,'photo : lecture (Build Photo API a besoin de la liste fraîche)');
console.log(ko?ko+" échec(s)":"Tout est vert.");process.exit(ko?1:0);
