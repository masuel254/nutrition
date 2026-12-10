// ==== Alerte d'erreur du workflow Agent Nutrition (code du nœud « Format Alerte ») ====
// Workflow « Agent Nutrition Alertes » : Error Trigger → Lit Alertes E → Format Alerte → Ecrit Alertes E.
// L'alerte est ajoutée à /home/node/.n8n-files/alertes.json (50 dernières), lu par l'action admin
// et affiché dans Réglages › Admin. Au plus une alerte par nœud et message toutes les 30 min.
// Source de vérité : ce fichier, recopié tel quel dans le nœud (test : tests/n8n_alertes.cjs).
const e=$('Error Trigger').first().json||{};
const ex=e.execution||{},wf=e.workflow||{};
const err=ex.error||{};
const noeud=String(ex.lastNodeExecuted||(err.node&&err.node.name)||'inconnu');
const msg=String(err.message||err.description||'Erreur sans message').slice(0,400);
const s=$getWorkflowStaticData('global');s.vu=s.vu||{};
const cle=noeud+'|'+msg.slice(0,60);const t=Date.now();
Object.keys(s.vu).forEach(k=>{if(t-s.vu[k]>86400000)delete s.vu[k];});
if(s.vu[cle]&&t-s.vu[cle]<30*60000)return [];
s.vu[cle]=t;
let liste=[];
try{const x=JSON.parse((await this.helpers.getBinaryDataBuffer(0,'data')).toString('utf8'));if(Array.isArray(x))liste=x;}catch(_){liste=[];}
liste.push({t:t,type:'erreur',texte:'Erreur dans '+(wf.name||'le workflow')+' · nœud '+noeud+' : '+msg,exec:String(ex.id||'')});
const contenu=JSON.stringify(liste.slice(-50));
const bin=await this.helpers.prepareBinaryData(Buffer.from(contenu,'utf8'),'alertes.json','application/json');
return [{json:{alertes:Math.min(liste.length,50)},binary:{data:bin}}];
