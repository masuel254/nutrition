// ==== Lecture d'une Data Table n8n, rendue au format des lignes Google Sheets ====
// Code commun des nœuds « Read … » (chacun suit un nœud Data Table « Read … DT »), recopié tel quel.
// - row_number = identifiant système de la ligne (sert aux suppressions) ; createdAt / updatedAt retirés ;
// - id_repas (Journal) et id_crise (Crises) redeviennent id (id est réservé par les Data Tables) ;
// - colonnes stockées en texte : un nombre écrit redevient un nombre, une case vide '' (comme Sheets).
// Source de vérité : ce fichier (test : tests/n8n_data_tables.cjs).
const NB=/^-?\d+(\.\d+)?$/,TEXTE=['id_repas','id_crise','token','code','cle','uid'];
const val=(k,v)=>{if(v===null||v===undefined)return '';
  if(typeof v==='string'&&TEXTE.indexOf(k)<0&&v.length<16&&NB.test(v)&&!/^-?0\d/.test(v))return Number(v);return v;};
const out=$input.all().map(it=>{const r=it.json||{};
  if(r.error||!('createdAt' in r))return {json:r};   // erreur tolérée ou table vide (alwaysOutputData)
  const o={row_number:r.id};
  Object.keys(r).forEach(k=>{if(k==='id'||k==='createdAt'||k==='updatedAt')return;o[k==='id_repas'||k==='id_crise'?'id':k]=val(k,r[k]);});
  return {json:o};});
return out.length?out:[{json:{}}];
