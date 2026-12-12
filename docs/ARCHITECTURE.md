# Agent Nutrition : architecture et mémoire de projet

Document de référence pour Claude Code. Sections 1 à 11 : socle (état du 28/09/2026, complété ici quand il a changé).
Sections 12 et suivantes : évolutions datées jusqu'au 08/10/2026. En cas de contradiction, la section la plus récente
et le code font foi.

## État au 08/10/2026

- Appli : v66, `APP_VERSION` 08/10/2026 13h49 ; `tests/e2e.mjs` 155 vérifications au vert.
- Workflow : v59, 446 nœuds (126 Code, 86 Google Sheets, 54 Telegram, 22 HTTP) ; tests `n8n/tests/` au vert.
- Feuilles Google Sheets : Users, Journal, Poids, Params, Invitations, Crises, Activite, Mesures.
  Colonnes ajoutées depuis le socle : Users et Invitations `ia_payante` (vide/`non`, `haiku`, `oui`) ;
  Journal `ia` (modèle qui a fait l'analyse) ; Params `fibres_min`, `satures_max`, `sucres_max`, `sodium_max`
  (0 = automatique, case vide ignorée : on prend la dernière valeur écrite).
- Cible calorique : max(round(MB × 0,75), besoins + écart), appli et serveur.
- Chaîne IA (profil Défaut) : Gemini Flash → Flash-Lite → Groq → Claude Haiku → Gemma ; Sonnet via le profil Complexe ;
  disjoncteur Gemini ; 20 appels Claude par jour au plus, tous comptes confondus.

### Historique des versions récentes de l'appli

| Version | Contenu |
|---|---|
| v50 | Gestion des photos : vignettes `.phv`, volet `#ph-hote`, `ouvrirVolet`, `voirEnGrand`, `gererPhoto`, `supprimerPhoto`, `changerDatePhoto`, `S.cam.dateForcee`, `phRemplacement` |
| v51 | Recadrage aussi pour une prise en direct |
| v52 | Évolution animée : `ouvrirEvolution`, `evoDessiner`, `evoLire`, `evoPause` ; tenue 900 ms, fondu 800 ms |
| v53 | Rangées de dates `#k-pdt` et `#evo-dts`, `S.corps.vue1` |
| v54 | `S.corps.pmode` (`une` / `cmp`), `S.corps.phInit` remis à faux par la navigation |
| v55 | Invitations sur iOS (`estIOS()`, liens `#acces=JETON&api=`, écran `accesPourAppli`) |
| v56 | Mises à jour automatiques : `controlerMaj` (10 min au retour, 30 min en continu), `majOccupe`, `#maj-bandeau` |
| v57 | Repères qualité réglables : `QREG`, `reperesReg`, `seuilsAuto`, `seuilsQualite`, `S.regl.qr` |
| v58 à v61 | IA payantes pilotées par l'admin ; v61 : liste `.adm-r`, résumé `.adm-sum`, volet `#adm-volet` (`admVolet`, `voletCompte`, `voletInvitation`, `optsNiv`, `NIV_OPT`, `nivCompte`), `iaOk(k)`, `piaPre()` |
| v62 | Pas : tuiles `.prog.trois` (Aujourd'hui / 3 j / 7 j), tendance 3 j vs 7 j |
| v63 | Courbes : périodes `[3,7,14,30,90,0]` |
| v64 à v66 | Plancher : `ciblePrevue` renvoie `{td,mb,pl,brut,cible,plancher,sousMB}`, `AVERT_MB` dans l'aperçu des Réglages ; messages retirés de l'écran Jour en v66 |

### Historique des versions récentes du workflow

| Version | Contenu |
|---|---|
| v52 | Action `photo_gerer` |
| v53 | Message « code déjà servi » |
| v54 | Repères qualité : `sortParams` avec `qual:[...]` (15 nœuds), Build Params API, payload `reference.reperes`, coach |
| v55 | IA payantes : nœuds `Admin IA?`, `Users IA A`, compteur |
| v56 | Compteur séparé Haiku / Sonnet |
| v57 | Trois niveaux d'IA payantes |
| v58 | Niveau des invitations en attente |
| v59 | Plancher à 90 % du métabolisme |

---

## 1. Vue d'ensemble

Application de suivi nutritionnel personnel de Samuel. Deux briques qui parlent
à la même base Google Sheets.

- **PWA** (front) : `index.html` (un seul fichier, tout inline) +
  `sw.js` (service worker) + `manifest.webmanifest`. Installable sur iPhone,
  fonctionne hors-ligne pour la coquille.
- **Workflow n8n** (back) : un bot Telegram et une API web, tous deux servis par
  le même workflow. IA (Gemini) pour l'analyse des repas et le coach. 446 nœuds en v59, plus un petit workflow « Agent Nutrition Alertes ».
- **Google Sheets** : la base de données, huit feuilles (dont Invitations et Crises).

L'appli et Telegram sont deux entrées vers le même back et doivent rester
**iso** : mêmes calculs, mêmes chiffres.

Cible matérielle : iPhone 17 Pro Max, iOS 26. Pas de `BarcodeDetector` natif sur
Safari iOS, d'où la lib JS ZXing pour le scan.

---

## 2. La PWA (index.html + sw.js)

### Fonctionnement du rendu
État global dans l'objet `S`. Le DOM est régénéré entièrement à chaque `rendre()`.
Pas de framework. Onglets : Jour, Ajouter, Courbes, Corps, Journal, Coach, plus le
panneau Réglages.

### Coquille d'application (ne pas casser)
Le document ne défile jamais : `html,body{height:100%;overflow:hidden}`, seul
`#defile` (bandeau + main) défile, la `nav` est un bloc normal en bas d'une colonne
flex, **pas** en `position:fixed`. Sur iOS en mode écran d'accueil, un fixed dépend
du défilement du document et WebKit finit par le décaler (barre qui se rétracte).
Toujours utiliser `hautPage()` / `basPage()`, jamais `window.scrollTo`. `rendre()`
conserve la position de défilement de `#defile`.

### Communication avec le back
Un seul POST vers le webhook `nutrition/api`, avec un champ `action`. Actions :
`data`, `repas`, `poids`, `params`, `suppr`, `conseil`, `enregistrer`, `barcode`,
`activite`, `mesure`, `photo`, `photo_get`, `journal`, `admin`, `compte`, `rappel`, `crise`, `menu`, plus `invite`
(sans jeton : inscription ou reconnexion par code d'invitation). Délai 120 s sans nouvel essai pour
`repas`, `conseil`, `menu`, `photo` ; 25 s avec 2 nouveaux essais pour les autres, `enregistrer`
compris : il porte l'`id` du repas, donc un rejeu met à jour la même ligne. Une réponse
vide (n8n arrêté avant le nœud Respond) est rejouée de la même façon.

### Déploiement (règle absolue)
Pousser `index.html` + `sw.js` sur GitHub suffit. Bascule automatique sur
l'iPhone, **jamais besoin de réinstaller**. À chaque déploiement :
- `const VERSION` en haut de `sw.js`,
- `const APP_VERSION` dans `index.html`,
avec l'heure réelle de livraison (Paris).

### Points déjà stabilisés
- Cache des repas (onglet Ajouter) : repas actif + 2 derniers analysés,
  en localStorage sous `suivi.repas`.
- Scan code-barres : overlay caméra, ZXing UMD, verrou `scanEnCours`, caméra
  coupée en quittant l'onglet et en arrière-plan.
- Appareil photo d'évolution : overlay hors de `#racine` (`#cam-hote`), jamais
  reconstruit par `rendre()`, flux coupé à la fermeture et en arrière-plan.
- Photos d'évolution gardées en IndexedDB (`suivi-photos`), effacées par
  « Oublier ce téléphone ».
- Écran Ajouter : deux accordéons repliés, « Refaire un repas » et « Composer avec
  mes aliments » (état `S.rac`). Refaire : derniers repas du créneau tirés de
  `d.journal`, regroupés par composition (noms triés, même clé depuis `aliments` ou
  depuis le texte `detail`), « Habituel » si ≥ 3 fois ; « + Ajouter » enregistre
  tout de suite pour aujourd'hui, « Modifier » ouvre la carte résultat. Composer :
  tuiles du catalogue avec − / +, recherche sans re-rendu (`filtrerTuiles`), puis
  carte résultat à confirmer ; en mode « Ajouter un aliment », les tuiles
  s'ajoutent au repas en cours. Aucun appel IA dans ces parcours.
- Onglet Journal : semaine en cours jour par jour, semaines passées en cartes
  repliables (moyenne kcal/j, jours au-dessus de la cible) calculées depuis `d.jours`,
  4 semaines de plus par « Voir plus ». État `S.jn` en mémoire (jour le plus récent
  ouvert au lancement). `/data` ne livre le détail des repas que depuis
  `journal_depuis` (lundi de la semaine précédente) ; ouvrir un jour plus ancien
  appelle l'action `journal` pour sa semaine et greffe les lignes dans `S.data.journal`.
- Modifier depuis le Journal : si la ligne a ses `aliments`, repris tel quel
  sans IA ; sinon ré-analyse du texte (anciennes lignes).

---

## 3. Google Sheets (la base)

**Le mapping se fait par nom de colonne** : ajouter une colonne ne casse rien.

- **Users** : `uid, chat_id, prenom, sexe, taille, naissance, date_inscription,
  statut, role, nom_telegram, token` (`chat_id` vide pour un compte créé dans l'appli, `uid` = `app-…` ;
  l'administrateur a un `role` qui commence par « admin »)
- **Journal** : `id, uid, date, repas, detail, kcal, prot, lip, gluc, fibres, sucres,
  sodium, satures, sucres_ajoutes, nutriscore, purines, purines_risque, alcool, boissons_sucrees, aliments`
  (`aliments` = JSON du détail par aliment, écrit par l'appli et par Telegram
  depuis le 26/09 ; format Texte brut ; vide sur les anciennes lignes). `id` : identifiant
  unique du repas (créé par l'appli, `t…` pour Telegram), clé de l'écriture « ajouter ou
  mettre à jour » ; vide sur les lignes antérieures au 27/09 (suppression par l'ancienne
  correspondance date + repas + détail + kcal)
- **Poids** : `uid, date, poids`
- **Crises** : `id, uid, date, articulation, intensite, remarque, duree, statut, maj` (`duree` en jours, vide = en cours, depuis le workflow v64) (écriture sur `id` ;
  retirer = `statut` `supprimee`, la ligne reste)
- **Params** : `uid, date_effet, cible, activite, facteur, prot, lip, gluc,
  repartition, macros, poids_ref, mb, tdee, mode, ts, purines_max, objectif_poids, objectif, ecart_kcal`
  (`objectif` = `seche` / `stabilisation` / `prise` ; avec `ecart_kcal`, la cible n'est plus fixe :
  besoins du jour + écart, jamais sous 90 % du métabolisme de base (v59), macros en grammes recalculées ; sans
  `ecart_kcal`, ancienne cible fixe, écrite par exemple par le menu Paramètres de Telegram)
- **Invitations** : `code, type, uid, prenom, cree_par, date, expire, statut, utilise_par, utilise_le`
  (type `inscription` ou `reconnexion` ; statut `active` / `utilisee` / `annulee` ; 7 jours ; tout en Texte brut)
- **Activite** : `cle, uid, date, pas, maj` (cle = `uid|date`, écriture en
  append-or-update sur `cle`, on garde le max des pas du jour)
- **Mesures** : `cle, uid, date, type, taille_cm, cou_cm, hanches_cm, fichier, maj`
  (type `mesures`, `photo_face` ou `photo_profil` ; cle = `uid|date|type` ;
  `fichier` = file_id Telegram de la photo)

Colonnes `date` et `cle` des nouvelles feuilles en format **Texte brut**.
Les lectures d'Activite et Mesures sont en `continueRegularOutput` : si la feuille
manque, l'appli fonctionne quand même (listes vides).

### Historisation des paramètres
Params est un **journal daté**. Chaque changement ajoute une ligne avec
`date_effet`. `purines_max` : on prend la dernière valeur renseignée (Telegram ne
l'écrit pas), défaut 400.

---

## 4. Calculs métier (partagés partout)

Bloc de fonctions copié dans les nœuds Code, ne pas diverger. Depuis la v32, une seule
version de référence (`n8n/lib_calculs_n8n.js`, local) recopiée à l'identique dans les
15 nœuds par le script de construction ; toute évolution passe par ce fichier.

- MB **Mifflin-St Jeor** ; TDEE = MB × facteur (1,2 / 1,3 / 1,375 / 1,55 / 1,725 / 1,9).
- Macros : répartition `macros` de Params (défaut 30/30/40).
- Déficit : 7000 kcal = 1 kg. Fuseau toujours `Europe/Paris`.
- Répartition par repas : colonne `repartition` (`matin/midi/encas/soir`).
- Moyennes et déficits excluent le jour en cours (jours pleins ≥ 2 repas).
- Cible dynamique : `cibleAt` → `cibleDyn` (pesées lues par `sortPesees`, gardées dans `PES_REF`).
  `objectifDe`, `bonJour` (sèche : ≤ cible ; prise : ≥ 95 % ; stabilisation : ± 10 %), `libBon`.
  Libellé de mode « Stabilisation » (ex-« Maintien »).

### Purines
Gemini renvoie par aliment `famille` (liste fermée), `grammes`, `alcool` (g
d'éthanol), `sucree`. Le calcul est fait dans n8n avec la table `PURINES`
(mg/100 g par famille, ordres de grandeur), copiée dans Build Vision API, Build
Claude Body, Parse IA API, Parse IA, Parse OFF. `purines_risque` = familles
animales + bière + levure (r=1) ; c'est la seule valeur comparée au plafond.
Code-barres : famille déduite des `categories_tags` Open Food Facts.

### Corps
- Masse grasse : méthode US Navy (homme : taille, cou, stature ; femme : + hanches).
- Rapport tour de taille / stature, repère 0,5.
- Objectif de pas : 8000 (constante `OBJECTIF_PAS` dans l'appli).

---

## 5. Le workflow n8n

- Webhook `nutrition/api` (POST) pour l'appli, plus le flux Telegram.
- `Action` (Switch) route selon `action` (12 sorties).
- `Auth API` : identifie l'utilisateur par token, renvoie aussi `chat_id`.
- Analyse repas : Gemini vision, n'écrit rien, l'appli confirme ensuite.
- Pas : `Read Activite A → Build Activite API → Activite Upsert API`. Le Raccourci
  iOS envoie `{token, action:'activite', pas, pas_hier}` ; l'appli envoie
  `{date, pas, force:true}`.
- Photos : `Build Photo API` fabrique le binaire, `Photo Send API` (Telegram
  sendPhoto, sans notification) l'archive dans la conversation de l'utilisateur,
  `Photo Row API` prend le plus grand file_id, `Photo Upsert API` l'écrit dans
  Mesures. Relecture : `Read Mesures G → Build Photo Get` (vérifie l'appartenance)
  `→ Photo File API` (Telegram file get) `→ Photo B64 API`.
  Pas de Google Drive : un compte de service ne peut pas écrire dans un Drive
  personnel (quota).
- Écritures Sheets des nouvelles branches en `continueErrorOutput` vers
  `Respond Ecriture KO`.
- Tous les nœuds Sheets de lecture et d'upsert : `retryOnFail`, 3 essais, 1,5 s
  (pannes « host unreachable » ponctuelles du VPS vers Google). Pas sur les append ni
  les delete. Si ça persiste : `NODE_OPTIONS=--dns-result-order=ipv4first` sur n8n.
- Journal par période : `Read Journal J → Build Journal API → Respond Journal`
  (`{debut, fin}`, 62 jours maximum).
- Coach : Gemini, contexte purines / alcool / boissons sucrées ajouté.
- Planifications (fuseau du workflow : Europe/Paris) : bilan hebdo lundi 8h07
  (`Build Bilan Hebdo`, semaine précédente), rappels 14h03 et 21h03 (`Build Rappels`),
  sauvegarde dimanche 3h17 (`Build Sauvegarde`, JSON de toutes les feuilles sans les jetons,
  envoyé à l'admin sur Telegram).
- Workflow « Agent Nutrition Alertes » : Error Trigger → Users → message Telegram à l'admin,
  anti-répétition 30 min par nœud. À déclarer comme Error workflow dans les réglages du
  workflow principal.
- Invitation (v33) : `Auth API` renvoie `invite:true` pour l'action `invite` sans jeton → `Invite?` →
  `Read Invitations I` → `Build Invite API` (anti-essais : 15 codes faux par heure) → `Invite Etape` :
  inscription (`Users Add I`, `Poids Add I`, `Params Add I`, `Invitation Upd I`, `Notif Admin I`),
  reconnexion (`Users Token R` sur `uid`, `Invitation Upd R`, `Notif Admin R`), ou simple réponse.
- `admin` (réservé à l'administrateur) : `Build Admin API` (liste, inviter, reconnexion, annuler) →
  `Invitations Upsert A` sur `code`. `compte` : `Build Compte API` (profil, nouveau code, fermer) →
  `Users Upsert C` sur `uid`, ligne complète réécrite. `rappel` (Raccourci iOS) : texte du rappel de
  14h / 21h ou bilan du lundi, vide s'il n'y a rien à dire.
- Photos d'un compte sans Telegram : archivées dans le Telegram de l'administrateur, légende au prénom.
- Rappels et bilan du lundi Telegram : seulement les comptes avec `chat_id`.
- Enregistrement appli : `Journal Append API` en appendOrUpdate sur `id` ; `Locate Del API`
  supprime par `id` s'il est fourni.
- IA côté API : modèle principal 3 essais puis secours 2 essais, 2,5 s d'écart, 20 s de
  délai par essai (pire cas ~110 s). Échec des deux : `Respond IA KO` en HTTP 503 avec
  un message lisible (champ `erreur`) et l'erreur Google dans `detail` ; l'appli affiche
  `erreur`.
- Aliments : `alimentsJSON()` (dans Build Ligne API et Parse IA) sérialise les
  aliments du repas dans la colonne `aliments`. Build API Payload renvoie
  `journal[].aliments` (tableau) et `catalogue` : un aliment par nom normalisé,
  valeurs de la dernière prise ramenées à une unité (`mode:'n'` pièce, `u`/`up`
  singulier/pluriel ; `mode:'p'` portion mangée, ex. « 150 g »), `n` prises, `cr`
  prises par créneau, 300 max.

---

## 6. Conventions de travail

Voir `CLAUDE.md` à la racine du dépôt (prioritaire sur tout ce qui suit en cas de contradiction).

## 7. Versions et fichiers

Voir la section « État » en tête de ce document et `docs/TESTS.md`.

## 8. Écrans ajoutés le 27/09

- Objectif (`blocObjectif`) : reste, progression depuis la 1re pesée, date
  estimée au rythme actuel (régression sur 28 jours, 56 si trop peu de pesées ; 3 pesées
  sur 10 jours minimum) et au rythme prévu (`reference.ecart`, 7000 kcal = 1 kg).
  Affiché dans l'onglet Objectif de l'écran Jour.
- Journal : carte « Semaine dernière » (`bilanSemaine`), mêmes règles que le message du lundi.
- Alertes acide urique : `sept(d)` = 6 jours de calendrier avant aujourd'hui.

## 9. Écrans remaniés le 28/09

- Jour : anneau + pastille « kcal restantes » + trois barres de macros (`barreMacro`),
  bouton Ajouter, puis onglets Repas / Tendance / Purines / Objectif (`S.jour.onglet`,
  mémorisé sous `suivi.jour.onglet`). Alerte acide urique repliée sur une ligne (`#j-alerte`).
- Courbes : une période commune (7 / 14 / 30 / 90 j / Tout) et trois onglets
  Poids / Calories / Purines (`S.crb = {onglet, per}`, mémorisé sous `suivi.courbes`).
  Poids : tuiles Balance / Rythme / Théorique (`calcProgression`, fenêtre qui finit à la
  dernière pesée), ligne d'accord balance/calcul, courbe Poids / Besoins / Régulier ?
  filtrée sur la période. Calories : tuiles Moyenne / Écart cumulé / Sous besoins (jours
  complets), écart quotidien, calendrier Régularité (4 semaines fixes), Nutri-Score.
  Purines : tuiles Moyenne / Au-dessus / Plafond, barres, repas les plus chargés
  (limités au détail chargé, soit deux semaines). Explications repliées dans
  « Comment lire ce graphique ? » (`aide()`).
- Corps : « Pesée du jour » en tête (`sectionPesee`), avant les pas.

## 10. Objectif, invitations et comptes sans Telegram (28/09 matin)

- Appli : `objectifApp` / `sensObj` (−1 sèche, 0 stabilisation, +1 prise) pilotent toutes les couleurs
  « bien / pas bien » : `couleurKcal`, `pastilleKcal`, `bonJourApp`, `couleurJourFini`, `coulEcart`,
  `coulPente`, `clsRepas`, textes `libBonApp`, `libCouleursEcart`, `noteRegulier`, `phraseAccord`.
- Réglages : objectif + écart (bornes sèche −1000/−100, stabilisation ±150, prise +100/+800) avec aperçu
  de la cible ; profil (prénom, sexe, taille, année) ; Invitations (administrateur) ; Rappels et pas
  (guide du Raccourci) ; changer de code ; fermer son compte (EFFACER).
- Première ouverture : `connexion()` → choix « code d'invitation » ou « code d'accès ». Lien
  `…/#invite=CODE&api=ADRESSE` : dans Safari, page d'accueil (`accueilInvite`) qui fait copier le lien et
  explique l'ajout à l'écran d'accueil ; dans l'appli installée, `renduIns()` (code → profil → compte).
  L'adresse du serveur voyage dans le lien ; `API_DEFAUT` ne sert qu'au code tapé à la main.

## 11. Qualité nutritionnelle et goutte (28/09, 8h)

- `satures` (graisses saturées, g) et `sucres_ajoutes` (g) suivent partout le chemin du sodium :
  consigne et format de l'IA (appli et Telegram), aliments, totaux, Journal, `jours`, `aujourdhui`,
  `parRepas`, catalogue. Open Food Facts : `saturated-fat_100g` ; sucres ajoutés = `added-sugars_100g`
  s'il existe, sinon tous les sucres pour boissons sucrées et produits sucrés, 0 sinon.
  `jours[].satures` / `sucres_ajoutes` valent `null` quand aucun repas du jour n'a la donnée (repas
  antérieurs au 28/09) : pas de faux zéros. Script : `dup_nut.py` duplique chaque mention du sodium.
- Repères (`seuilsQualite`) : saturées < 10 % de la cible, sucres ajoutés < 10 %, sodium < 2 000 mg,
  fibres ≥ 30 g (25 g femme, plancher). Jour > Repas : « Qualité du jour ». Courbes : onglet Qualité
  (tuiles, barres par nutriment, « Ce qui en apporte le plus » sur le détail chargé).
- Corps en onglets (`S.corps.onglet`, mémorisé `suivi.corps.onglet`) : Pesée, Pas, Mesures, Photos,
  Goutte. Goutte : noter une crise (date, articulation, intensité 1 à 5, remarque), `analyseCrise` sur
  les 3 jours avant (purines, alcool, sucres ajoutés, écart), synthèse, retrait. `/data` renvoie
  `crises` ; triangles rouges sur le graphique des purines (`barresSeuil` option `marques`).
- Alcool en verres standard (28/09, v35) : 1 verre = 10 g d'alcool pur ; repères Santé publique France
  (10 verres par semaine, 2 par jour, des jours sans). Jour : barre « Alcool » dans la qualité du jour
  quand il y en a ; Courbes > Qualité : tuile de la semaine et puce « Alcool » (barres par semaine) ;
  bilans, crises, alertes et messages Telegram en verres.
- Alcool lisible (28/09, workflow v36 + appli 11h50) : `/data` renvoie `jours[].alcool` à null quand
  aucune ligne du jour n'a la colonne alcool renseignée (compteur `aq`), comme `satures` (`nq`).
  Appli : `semainesAlcool` (semaines lundi → dimanche, la plus récente d'abord, aujourd'hui ne compte
  pas comme jour sans), tuile = semaine dernière + « cette semaine : X pour l'instant », puce Alcool =
  grille jour par jour (une ligne par semaine, vert 0, jaune 1 à 2 verres, orange plus de 2, hachuré
  « ? » non suivi, aujourd'hui en pointillés), « suivi depuis le » (`alcDebut`), moyennes sur les
  semaines complètes seulement. Tuiles Qualité : « aujourd'hui en cours : X » à part de la moyenne.
- Rattrapage (workflow séparé `Agent_Nutrition_Rattrapage.json`, déclenchement manuel) : Journal
  lu, repas avec kcal et sans `satures`, 90 au plus par lancement en lots de 15 → Gemini (satures,
  sucres_ajoutes, alcool par aliment) → mise à jour du Journal par `row_number` (totaux + JSON
  aliments ; alcool d'origine conservé s'il existait) → message Telegram à l'administrateur
  « Reste N ». Relancer jusqu'à 0. Contient la clé Gemini : jamais sur GitHub.
  (Rattrapage fait finalement à la main le 28/09 sur l'export du Journal ; workflow non utilisé.)
- Sans IA (28/09, appli 19h34, rien côté n8n) : 3e raccourci « Saisir à la main » dans Ajouter
  (`S.man`, `blocManuel`, `alimentManuel` : purines calculées dans l'appli avec la même table
  famille × grammes que le workflow, `PUR_FAM`), qui construit un résultat via `resultatDepuis`
  puis passe par l'écran habituel et l'action `enregistrer`. Échec de l'analyse (`blocEchecIA`) :
  « Analyser plus tard » (file `suivi.attente` en localStorage : id, date, repas, desc, photo)
  ou « Saisir à la main ». `traiterAttente` relance à l'ouverture, au retour du réseau et toutes
  les 4 min, puis enregistre au jour et au créneau d'origine avec l'id fixe ; bandeaux sur Jour
  (`blocAttente`).
- Secours IA, révision 29/09 soir (v37c) : ordre Flash (réflexion minimal, 30 s, sans nouvelle
  tentative) → Flash-Lite (20 s) → Groq (20 s, « Groq libre? ») → Gemma `gemma-4-26b-a4b-it`
  (20 s, « Gemma libre? ») → Diag ; pire cas 90 s. Groq et Gemma ont chacun Lisible + IF. Quand un
  secours répond, Parse IA API renvoie `echecs` (motif par étage : saturé 503, quota 429, clé,
  délai dépassé…) affiché sous la mention secours dans l'appli et sur Telegram. Constat du
  29/09 : Flash en 503 « high demand » en continu sur le compte gratuit.
- Secours IA (28/09, workflow v37 + appli 21h47) : 4 chaînes (Vision API, Vision Telegram, Conseil
  API, Conseil Telegram), du plus précis au moins précis = Gemini 3.5 flash (1 nouvelle tentative)
  → Gemini 3.5 flash-lite (aucune)
  → « Secours Prep » → Gemma (`gemma-4-31b-it`, même clé Google, quota séparé, sans
  thinkingConfig ni responseMimeType) → « Gemma Adapt » → parseur ; si échec → Groq
  (`qwen/qwen3.8-27b`, format OpenAI, identifiant n8n Header Auth « Groq », constante GROQ_MODELE
  dans Secours Prep) → « Groq Adapt » (remet au format Gemini, retire <think>) → parseur ; si
  échec → « Diag IA » (quota / saturé / réseau / clé, détail par étage) → Respond IA KO ou
  IA Indispo. Avant la chaîne : « Aiguillage IA » + Switch « Départ IA » (flash / lite / secours)
  selon `staticData.quotaIA` (clé → horodatage de fin : 429 journalier = minuit Pacifique ≈ 9h Paris,
  par minute = 60 s, autre 429 = 5 min ; écrit par Secours Prep, Groq Adapt et Diag). Après chaque
  réponse réussie : « Lisible … » + IF (JSON avec `aliments` pour la vision, texte non vide pour le
  coach) ; illisible = passage au modèle suivant. Le quota mémorisé ne vit qu'en exécution de
  production (workflow actif).
  Parse IA API renvoie `secours` ('gemma'|'groq'|'') ; l'appli l'affiche sur le résultat,
  Telegram ajoute une ligne.
- Réglages en onglets (28/09, 8h18) : Objectif (objectif, écart, activité, objectif de poids),
  Repères (répartition par repas, macros, plafond de purines), Profil, Inviter (administrateur),
  Appli (Raccourci, mise à jour, connexion, compte). `S.regTab` ; tous les panneaux restent dans la
  page, masqués (`hidden`), car les deux boutons Enregistrer (`.g-envoi`) lisent Objectif et Repères
  ensemble ; changer d'onglet ne re-rend pas la page, les saisies en cours restent.

---

## 12. Composer avec favoris (30/09, workflow v38 + appli 08h59)

- Composer : liste compacte (une ligne par aliment : ☆/★, nom, portion · kcal, − / +) au lieu des
  tuiles. Ordre : « ★ Mes favoris » (tous créneaux, alphabétique) puis « Les autres » (les plus pris
  pour le créneau choisi), 15 par 15 (« Voir 15 autres », `S.rac.lim`, `RAC_PAS`) ; la recherche
  porte sur tout. Sélection rappelée en pastilles sous la recherche (✕ retire).
- Barre de validation (`barreCompo`) rendue par `rendre()` **entre `#defile` et `nav`**, hors de la
  zone qui défile : l'ancien `position:sticky` ne tenait pas, `main` a `overflow-x:hidden`.
  Variable `COMPO` posée par `blocComposer` pendant le rendu.
- Favoris : clés `k` du catalogue. Appli : `favListe`, `favBascule`, `favEnvoyer` ; envoi 0,8 s après
  la dernière étoile, action `favoris` `{favoris:[…]}` (liste complète) ; tant que l'envoi n'a pas
  réussi, gardés en localStorage `suivi.favoris` `{l, attente}` et renvoyés au lancement et au retour
  au premier plan.
- Workflow : Users a une colonne `favoris` (JSON en texte). `Auth API` la transmet ; Build API Payload
  renvoie `favoris` (tableau) et remet dans `catalogue` un favori sorti des 300 les plus pris.
  Action `favoris` (18e sortie du Switch) : `Build Favoris API` (nettoyage, 150 max) → `Favoris ecrire?`
  → `Users Favoris API` (appendOrUpdate sur `uid`, colonnes uid et favoris seulement) → `Respond Favoris`,
  erreur → `Respond Ecriture KO`.

## 13. Passe ergonomique (30/09, appli 21h01, rien côté n8n)

- Carte résultat : un bouton principal « Enregistrer · <repas> · aujourd'hui » (`#e-auj`), « Autre jour » et
  « Ne pas enregistrer » en liens.
- Analyse IA : `A.envoiT0`, `etapeIA()` (texte selon le temps écoulé : Gemini < 25 s, autre modèle < 50 s, secours),
  minuterie 1 s qui met à jour `#a-etape` sans re-rendu ; « Analyser plus tard » (`#a-plus-tard`) visible après 15 s,
  même code que `#att-plus` (`mettreEnAttente`) ; `A.envoiId` (jeton) fait ignorer la réponse arrivée après.
- En-tête : complet sur Jour seulement, une ligne (titre de l'écran) ailleurs ; poids cliquable (`#b-pesee`) vers
  Corps › Pesée ; Coach sorti du menu du bas (5 onglets) vers un bouton `#b-coach` de l'en-tête.
- Couleurs de créneau `--c-matin/midi/encas/soir/autre` : Journal, pastilles de Jour › Repas, choix du repas sur la
  carte résultat, onglets de Composer et Refaire. Jour › Repas : « reste N » ou « +N ».
- Coach : `suggestionsCoach(d)`, 3 questions selon le reste du jour, les purines d'hier et la semaine.
- Courbes › Poids : plus de sous-onglets ; courbe, puis « Variation par semaine » (`barresHebdo`), puis besoins en
  une ligne. `S.courbeVue` ne sert plus.
- Journal : `blocRechJn` (texte + filtres Purines élevées ≥ 150 mg par repas, Alcool, Au-dessus de la cible),
  `resultatsJn`, `majRechJn` (sans re-rendu), `chargerPlusLoinJn` (action journal sur 56 jours). La recherche
  s'efface en changeant d'écran.
- Textes : 13 px minimum (hors grilles serrées : purines 7 j, alcool, Nutri-Score, puces), menu du bas 12 px ;
  aides permanentes de Jour repliées dans « Comment lire ce tableau ? ».

## 14. Réglages (30/09, appli 21h17)

- Écart : boutons − / + de 50 kcal (`#g-ec-m`, `#g-ec-p`, bornés à l'objectif) et raccourcis `data-ecp`
  (sèche -300/-500/-750, stabilisation -100/0/+100, prise +200/+300/+500).
- Un seul Enregistrer pour Objectif et Repères : `barreReglages()` rendue entre `#defile` et `nav`, visible dès
  qu'un champ change (`S.regl.sale`) ; messages ok/erreur en tête des deux panneaux. Fermer les Réglages oublie
  les modifications non enregistrées.
- `descActiv(f)` explique le niveau d'activité ; `estimObjectif(d,ob)` donne la date estimée sous l'objectif de poids.
- `totRepart(o)` : total coloré, « il manque / de trop », lien « Ajuster le soir » (`#rp-ajuste`).
- Plafond de purines : raccourcis 300 · crise / 400 · normal (`data-pmx`).
- Titres en double retirés (Objectif, Profil, Invitations) ; « Enregistrer le profil » en bouton plein ;
  Comptes : aide repliée.
- Connexion repliée dans « Connexion (avancé) » (`.rg-cnx`), code d'accès en `type=password` avec `#r-voir`.

## 15. Secours n°3 : Claude Haiku 4.5 payant (01/10, workflow v45 + appli 20h37)

- Ordre des 4 chaînes (Vision API, Vision, Conseil API, Conseil) : Flash → Flash-Lite → **Claude** → Groq → Gemma → Diag.
- `Secours Prep …` construit aussi `claude` (format Anthropic Messages : `system` à part, images en blocs
  `{type:'image',source:{type:'base64',…}}`, rôles fusionnés pour alterner, 1er message forcé `user`,
  température bornée à 1, `max_tokens` 4096 en JSON / 1500 en texte, consigne « uniquement l'objet JSON »).
  Modèle `CLAUDE_MODELE='claude-haiku-4-5-20251001'`.
- Plafond `CLAUDE_MAX_JOUR=10` appels par jour (heure de Paris), compteur partagé par les 4 chaînes dans
  `staticData.claudeJour {jour,n}`, compté au moment où Secours Prep autorise l'appel. Sortie `claudeLibre`,
  `claudeRaison` (« plafond 10/jour atteint » ou « sauté (crédit ou quota) »).
- Nœuds par chaîne : `Claude libre?` → `Claude …` (HTTP POST https://api.anthropic.com/v1/messages, credential
  Header Auth « Claude » = `x-api-key`, en-tête `anthropic-version: 2023-06-01`, 25 s vision / 20 s conseil)
  → `Claude Adapt` (modelVersion `claude:<modèle>`) → `Lisible Claude` → `Claude lisible?` → Parse.
  Échec → `Claude KO` : crédit épuisé (« credit balance ») → `quotaIA.claude` +12 h ; 429 → règle commune ;
  puis `Groq libre?` (qui lit désormais `$('Secours Prep …').groqLibre`).
- Parse IA API / Parse IA : secours `/gemma|groq|claude/`, « Pourquoi » tronqué selon l'étage qui a répondu
  (claude 2, groq 3, gemma 4) ; classes « crédit épuisé », « Claude saturé (529) ». Diag : étage Claude.
- Appli : libellé « Estimé par un modèle de secours (Claude Haiku, payant) ».
- Coût indicatif : ~1 centime par analyse photo, 10/jour max.

## 16. Colonne ia du Journal (01/10, workflow v46 + appli 21h01)

- Journal : colonne `ia` = `flash`, `lite`, `claude`, `groq`, `gemma`, `manuel`, `code-barres` (vide pour les repas antérieurs).
- Parse IA API / Parse IA : `iaDe(modelVersion)` (préfixe `claude:`/`groq:`/`gemma:`, sinon « lite » ou « flash » dans le nom Gemini) ;
  réponse `ia` vers l'appli, ligne Telegram `ia` (Clean Row la transmet, Journal Append en mappage auto).
  Message Telegram : « Estimé par Claude (secours) : vérifie les quantités. »
- Build Ligne API : liste blanche `IA_OK`, mappage `ia` dans Journal Append API. Build API Payload / Build Journal API relisent `ia`.
- Appli : `ia` envoyé par les 3 chemins `enregistrer` (`r.ia`) ; `resultatDepuis` pose `manuel`, le scan `code-barres` ;
  « Modifier » depuis le Journal garde l'`ia` d'origine. `tagIA(r)` / `IA_LIB` : étiquette `.ia-tag` en fin de ligne des macros
  (Journal et recherche), `.sec` ambre pour les secours, séparateur et étiquette insécables (`.ia-w`).

## 17. Profil IA dans Ajouter et routeur (01/10, workflow v48 + appli 21h50)

- Appli : accordéon « Profil IA » sous Analyser (`blocProfilIA`, `S.pia {ordre, actif}`, `S.piaOuv`). Préréglages `PIA_PRE` :
  Défaut (flash, lite, haiku, groq, gemma), Gratuits (sans haiku), Claude d'abord (haiku en tête), Complexe (sonnet seul) ; sinon « Sur mesure ».
  Flèches ↑↓ (`data-pia-h/b`), interrupteurs (`data-pia-s`). Envoyé en `ia_ordre` avec l'action `repas` (aussi en mode ajout d'aliment
  et dans la file « Analyser plus tard », qui garde le profil du moment). `rendre()` remet Défaut dès qu'on n'est plus sur Ajouter (ou Réglages ouverts).
  Aucune IA active → analyse bloquée. `etapeIA` nomme la première IA de la liste.
- Étiquettes : Flash, Flash-Lite (gris), Claude Haiku, Claude Sonnet, Groq, Gemma (orange), manuel, code-barres. `ia='claude'` = Haiku (compatibilité), `ia='sonnet'`.
- Workflow, chaîne appli « Vision API » seulement (Telegram et coach inchangés, plafond porté à 20) :
  Build Vision API → `Secours Prep Vision API` (une fois : requêtes gemma, groq, claude=Haiku, sonnet=`claude-sonnet-5-5` sans température,
  réflexion adaptative par défaut ; `ordre` validé, Défaut si absent ; `t0`) → `Routeur IA Vision API` → `Aiguille IA Vision API` (Switch par `cible`).
  Chaque échec (sortie erreur, réponse illisible, `Claude KO`, `Sonnet KO`) revient au Routeur, qui prend la prochaine IA non encore exécutée
  (détection par `$(nœud).first(0|1)`), saute celles en quota, plafond (`CLAUDE_MAX_JOUR=20`, Haiku + Sonnet, compteur `staticData.claudeJour`)
  ou sans le temps (délai du modèle + écoulé > 115 s). Plus rien → Diag (étapes dans l'ordre choisi, `raisons` du Routeur).
  Supprimés : Aiguillage IA Vision API, Départ IA Vision API, Claude/Groq/Gemma libre? Vision API.
- Parse IA API : `secoursDe` = l'IA qui a répondu n'est pas la première choisie (hors Gemini) ; « Pourquoi » = IA choisies essayées avant elle (`avantDe`).
- Test de la boucle : `t49.js` (simulateur qui exécute les vrais nœuds Code et simule les HTTP).

## 18. Groq avant Haiku, disjoncteur Gemini, Journal par aliment, graphique des IA (01/10, workflow v49 + appli 22h17)

- Ordre Défaut partout : Flash → Flash-Lite → Groq → Claude Haiku → Gemma. Appli : `PIA_PRE.defaut`, `ORDRE_DEFAUT` (Secours Prep Vision API).
  Telegram et coach : Secours Prep → Groq libre? → (échec) → nouveau nœud `Claude quota <chaîne>` (crédit, quota, plafond 20/jour, compte l'appel)
  → Claude libre? → Claude → (échec) → Gemma libre?. Secours Prep ne compte plus Claude.
- Disjoncteur dans `marquer()` (tous les nœuds) : Gemini (flash/lite) en 5xx ou délai deux fois en 10 min → `quotaIA` +5 min, `panneJusqua` ;
  une seule panne comptée par exécution (`$execution.id`, le Routeur repasse plusieurs fois). Raison « sauté (en panne, réessai sous 5 min) ».
- Build API Payload renvoie `ia_jours` [{d, c:{ia:n}}] (400 jours, '?' = sans info).
- Appli Journal : filtres `JN_F` pur/alc/sat/na par aliment (`JN_S` : purines_risque ≥ 150 mg, alcool > 0, saturés ≥ 5 g, sodium ≥ 600 mg),
  `alimentsFiltres`, tri `S.jn.tri` (Récents / Plus élevés). Repas entier seulement si aucun aliment ne porte la valeur.
  Accordéon `blocStatsIA` (`S.jn.iaOuv`, `iaPer`, `iaSel`) : barres horizontales par IA, vert `--ia-g` gratuit, ambre `--ia-p` payant (couleurs validées clair/sombre).
- Tests : `sim.js` (exécuteur n8n minimal), `t50.js` (4 chaînes + disjoncteur), `t51.js` (ia_jours).

## 19. Coach : tableau de bord et consignes de coaching (01/10, workflow v50, appli inchangée)

- Nouveaux nœuds, appli : Read Params CA → `Read Activite Coach API` → `Read Crises Coach API` → `Tableau Coach API` → Build Conseil API ;
  Telegram : Add Poids Stats C → `Read Activite Coach TG` → `Read Crises Coach TG` → `Tableau Coach TG` → Build Conseil Body (lectures executeOnce, alwaysOutputData).
- `Tableau Coach` (même code, noms de nœuds en tête) calcule : trajectoire (départ, actuel, rythme 4 semaines, palier de 5 kg, objectif et date estimée),
  cible du jour comme l'appli (besoins + écart), repères (fibres 30/25 g, saturés et sucres ajoutés 10 % de la cible, sodium 2 000 mg, purines max, 2 verres/jour),
  moyennes 7 et 30 jours, LEVIER N°1 (plus gros écart aux repères), séries (jours sous la cible, sans alcool, semaine vs 3 précédentes, semaines sans crise),
  pas (moyennes, meilleure journée, objectif `OBJECTIF_PAS=8000`, palier de la semaine = moyenne 7 j + 1 000 arrondi à 500), tableau des 14 jours,
  aliments qui pèsent le plus sur 30 jours et aliments fréquents (colonne aliments).
- Builders : tableau ajouté au contexte, consignes « COMMENT COACHER » (A à F : chiffres du tableau, un levier, une action chiffrée avec ses aliments, motivation ancrée,
  après un écart, palier de pas, alcool en verres, ton). Réflexion Gemini laissée en « low » (au-dessus, échecs).
- Test : `t52.js`.

## 20. Photos : import photothèque, miroir, retourner (02/10, appli 07h54, rien côté n8n)

- Corps › Photos : `#k-ph-import` + `#k-ph-fichier` (input file sans capture) → `importerPhoto(f,type)` : date EXIF DateTimeOriginal (`dateExif`, JPEG APP1)
  sinon date du jour « à vérifier », redimension 1080 px JPEG 0,82, écran de validation (`S.cam.import`) : type Face/Profil, date (≤ aujourd'hui), ↔ Retourner, Garder.
  Envoi action `photo` avec cette date (le serveur accepte une date passée ; une photo par jour et par type, la même date remplace).
- Caméra : `S.cam.miroir` réglable (bouton ↔ Miroir, mémorisé par caméra dans `suivi.cam` : `miroir_user`, `miroir_environment`), la capture suit l'aperçu ;
  ⇄ Mode selfie / Caméra arrière (getUserMedia `facingMode: exact`, repli `ideal`) ; ↔ Retourner sur la photo prise (`retournerCapture`).
- e2e : test d'import ; le test « chercher plus loin » tient compte du jour de la semaine.
- (02/10, appli v46) Revue d'une photo prise ou importée : `boutonsRevue` (↔ Retourner, ◧ Comparer au jj/mm, Annuler, Reprendre, Garder),
  `camPrec` = dernière photo du même type datée avant la nouvelle (aujourd'hui pour une prise, date choisie pour un import), `vueRevue` : modes Glisser
  (clip-path) et Superposer (opacité), curseur `#cam-cmp-r`. Annuler ferme sans enregistrer.
- (02/10, appli v47) Aides au cadrage dans la prise de vue : 2e rangée Repères / Niveau / Auto 90 % (mémorisés dans `suivi.cam`).
  Repères : 4 lignes tête/épaules/hanches/pieds déplaçables au doigt, mémorisées par type dans `suivi.reperes` (défaut 12/28/50/74 %), fantôme à 22 % quand elles sont actives.
  Niveau : gravité (`devicemotion`, permission iOS via `DeviceMotionEvent.requestPermission`), angles gauche/droite et avant/arrière comparés
  à l'inclinaison mémorisée avec la dernière photo du même type (`suivi.tilt`, enregistrée quand on garde une prise de vue), sinon verticale ; OK sous 1,5°.
  Score : contours (gradients) de l'image en direct et de la photo précédente réduites à 36×64, corrélation à décalage nul, recherche de décalage ±4/±5 et d'échelle 0,92/1/1,08
  pour le conseil (décale-toi, monte/baisse le téléphone, rapproche-toi/recule) ; pourcentage = (r − 0,1)/0,6. Auto : ≥ 90 %, sans conseil et de niveau si affiché, pendant 1,5 s → prise.
- (02/10, appli v48, repart de la v46) Option C retirée (repères, niveau, score, auto). Fantôme en contour : `calculerContour` (flou 3×3, Sobel,
  seuil adaptatif = 9 % des bords les plus nets, PNG transparent vert #7CFFB0), bouton 👤 Contour / Photo / Aucun (`S.cam.fantMode`, mémorisé `suivi.cam.fantome`).
  Libellés courts : ⇄ Arrière / Selfie.
- (02/10, appli v49) Import photothèque : « ✂ Recadrer » (`vueRecadrage`, `rcBrancher`, `rcValider`) : cadre au format de la photo précédente du même type
  (sinon 3:4), fantôme contour / photo / aucun (même bouton 👤), glisser + pincer + curseur de zoom 0,5 à 4 (bandes noires sous 1), sortie JPEG max 1080 px de haut.

## 21. Gestion des photos : vignettes, remplacer, changer la date, supprimer (02/10, appli v50 + workflow v52)

- Appli : sous le comparateur, vignettes du type affiché (`#k-vg`, classes `.phv`, `data-vg` = date). Toucher une vignette → volet `#ph-hote`
  (`ouvrirVolet`) : Voir en grand (`voirEnGrand`), Remplacer par une prise (`ouvrirCamera(type,date)`), Remplacer depuis la photothèque
  (`phRemplacement` puis `importerPhoto(f,type,date)`), Changer la date (`changerDatePhoto`, prévient si le jour est déjà pris), Supprimer (`modaleConfirm`).
  Remplacement : `S.cam.dateForcee` = date de la photo ; fantôme, contour, recadrage et « Comparer » se calent sur la dernière photo AVANT cette date ;
  envoi action `photo` à cette date (upsert sur `cle`). `hydraterPhotos` : 40 photos par passage.
- n8n : action `photo_gerer` {op:'suppr'|'date', type, date, nouvelle_date}. Read Mesures PG → Build Photo Gerer API (ligne de l'utilisateur, row_number)
  → Photo Gerer ok? → Photo Date? (date : Photo Date Upsert API sur la nouvelle `cle`) → Photo Suppr Ligne API (delete rows, row_number)
  → Archive a effacer? → Photo Suppr Archive (Telegram deleteMessage) → Reponse Photo Gerer (archive = vrai si Telegram a réellement effacé) → Respond Photo Gerer.
- Colonne `fichier` : `file_id#chat:message` pour les photos enregistrées à partir de la v52 (Photo Row API). Build Photo Get retire la partie après `#`.
  Telegram n'efface que les messages de moins de 48 h : au-delà (et pour les photos d'avant la v52) la copie archivée reste, l'appli le dit.
- Tests : `t53.js` (n8n), `t_v50.js` (Playwright), e2e : bloc gestion des photos.
- (02/10, appli v51) « ✂ Recadrer » aussi après une prise en direct (même vue `vueRecadrage`, calée sur le contour ou la photo précédente) ; Reprendre remet le recadrage à zéro. Test `t_v51.js`.
- (02/10, appli v52) « ▶ Voir l'évolution » (dès 2 photos du type affiché) : plein écran `#evo-hote` (`ouvrirEvolution`, `S.evo`), photos chargées une par une puis lecture
  automatique (tenue 900 ms, fondu 800 ms, arrêt sur la dernière), curseur de temps `#evo-t` (0 à n-1, fondu continu entre 2 photos, met en pause), ▶/⏸,
  étiquette date + poids, courbe du poids aux dates des photos alignée sur le curseur. Tests `t_v52.js` + e2e.
- (02/10, appli v53) Rangée de dates `.pdt` : vue générale `#k-pdt` (« ◧ Avant / après » ou une date → `S.corps.vue1`, une seule photo entière `#k-une`,
  image prise dans `photoMem` pour un affichage immédiat, remis à zéro au changement de type) ; écran Évolution `#evo-dts` + clic sur la courbe :
  saut direct sans fondu (lecture en pause), puce active seulement quand le curseur est pile sur une photo. Test `t_v53.js` + e2e.
- (02/10, appli v54) `S.corps.pmode` ('une' | 'cmp') + `S.corps.vue1` (date voulue). Changer Face/Profil garde le mode et la date ; sans photo ce jour-là,
  la plus proche (égalité : la plus ancienne), la date voulue reste mémorisée. `S.corps.phInit` remis à faux par le menu du bas, les onglets de Corps et
  le bouton poids : à l'arrivée, dernière photo de face seule (de profil s'il n'y a aucune face). Nouvelle photo enregistrée : affichée seule. Test `t_v54.js` + e2e.

## 22. Invitations sur iPhone : compte créé au mauvais endroit (02/10, appli v55 + workflow v53)

- Cause : sur iPhone, l'appli de l'écran d'accueil a sa propre mémoire (séparée de Safari et du navigateur de WhatsApp). Un compte créé via
  « Continuer ici sans installer » restait dans Safari/WhatsApp ; dans l'appli installée le code était refusé (« déjà servi »).
- Appli : `estIOS()`. Sur iPhone hors appli installée, la page d'accueil n'a plus « Continuer ici sans installer » (avertissement à la place) ;
  le bouton reste sur Android et ordinateur. Filet : `entrer` hors appli installée sur iPhone → écran `accesPourAppli` (« Copier mon accès pour l'appli »,
  lien `#acces=JETON&api=…`) ; `lireInvite` reconnaît `acces=` et Coller / Continuer connectent directement ; un lien `#acces=` ouvert connecte aussi.
  Message « déjà servi » expliqué (compte sûrement déjà créé, demander un lien de reconnexion).
- n8n : Build Invite API, même message côté serveur.

## 23. Mises à jour de l'appli chez les autres utilisateurs (02/10, appli v56, sw inchangé hors VERSION)

- Avant : la nouvelle version n'était cherchée qu'au lancement à froid ; sur iPhone l'appli reprend souvent sans relancer, donc retard de plusieurs jours.
- `controlerMaj(delai)` : `registration.update()` au lancement, à chaque retour dans l'appli (au plus toutes les 10 min) et toutes les 30 min si elle reste ouverte.
- `controllerchange` : rechargement immédiat si rien d'important (`majOccupe` : caméra, scan, écran Ajouter, inscription, modale, volet photo,
  évolution, champ en saisie) ou si on a touché Actualiser (`majDemandee`) ; sinon bandeau `#maj-bandeau` « Nouvelle version… Mettre à jour »,
  et rechargement à la prochaine sortie de l'appli. Pas de rechargement au tout premier lancement. Test `t_v56.js` (vrai service worker sur localhost).

## 24. Repères qualité réglables (02/10, appli v57 + workflow v54)

- Feuille Params : 4 colonnes `fibres_min`, `satures_max`, `sucres_max`, `sodium_max`. 0 = calcul automatique ; case vide (lignes écrites par
  Telegram ou une ancienne appli) = ignorée, on garde la dernière valeur écrite.
- n8n : `sortParams` (15 nœuds) lit `qual:[fibres,saturées,sucres,sodium]` (null si vide) ; Build Params API valide `reperes` (fibres 10-60 g,
  saturées 5-80 g, sucres 5-150 g, sodium 500-5000 mg) et écrit les 4 colonnes (Params Append API) ; Build API Payload renvoie `reference.reperes` ;
  Tableau Coach API/TG utilisent les repères réglés (REPERES du tableau du coach).
- Appli : `QREG`, `reperesReg`, `seuilsAuto`, `seuilsQualite` (valeur réglée sinon auto, drapeau `auto`). Réglages › Repères : bloc « Repères qualité »
  (grille 2×2, case vide = Auto avec la valeur calculée en placeholder) ; saisie gardée si l'enregistrement est refusé (`S.regl.qr`). Tests `t54.js`, `t_v57.js`.

## 25. IA payantes pilotées par l'administrateur (03/10, appli v58 + workflow v55)

- Feuilles : colonne `ia_payante` dans Users et dans Invitations (oui / non ; vide = non). Un administrateur a toujours droit aux IA payantes.
- n8n : Auth API et Auth (Telegram) exposent `ia_payante`. Secours Prep Vision API retire haiku/sonnet de l'ordre si non (liste vide → les 4 gratuits) ;
  Claude quota Conseil API / Vision / Conseil refusent Claude (« IA payantes coupées par l administrateur ») ; tâches planifiées sans Auth lisible : autorisé.
  Compteur `staticData.claudeMois[AAAA-MM][uid]={a,c}` (a = analyses, c = coach), incrémenté à chaque appel Claude (Routeur et Claude quota), mois courant seul.
  Build Admin API : op `ia` {uid,on} (refusé pour un admin) → `majUser` → Admin IA? → Users IA A (appendOrUpdate sur uid, seule colonne ia_payante) ;
  `inviter` {ia} → Invitations.ia_payante ; comptes renvoient `ia` et `claude:{a,c}`. Build Invite API recopie le choix dans Users.ia_payante (Users Add I).
  Payload : `profil.ia_payante`.
- Appli : `iaPay()`, `piaPre()` ; invité à Off : Claude Haiku/Sonnet verrouillés (🔒 « coupé par l'administrateur »), seul le profil Défaut (4 gratuits),
  `piaListe` sans payants. Réglages › Inviter : interrupteur IA payantes à la création (Off par défaut) et par compte (admin bloqué à On), compteur du mois
  (orange à partir de 20). Tests `t55.js`, `t_v58.js` ; fixtures t49/t50 avec `ia_payante:true`.
- (03/10, appli v59 + workflow v56) Compteur séparé par modèle : `claudeMois[mois][uid]={a,c,h,s}` (h = Haiku, analyses + coach ; s = Sonnet).
  Appli : `PRIX_CLAUDE={h:0.01,s:0.05}` €, `consoClaude` (anciens compteurs sans h/s : h = a + c), ligne « Ce mois : Haiku n · Sonnet n · ≈ x € »
  (orange dès 1 €) et ligne « Total Claude ce mois ». Tests `t56.js`, `t_v59.js`.
- (03/10, appli v60 + workflow v57) Trois niveaux d'IA payantes : `ia_payante` = vide/non (aucune), `haiku` (Haiku seul), `oui` (Haiku + Sonnet).
  Auth API : `ia_niveau`, `ia_haiku`, `ia_sonnet` ; Telegram n'utilise que Haiku (niveau haiku suffit). Secours Prep retire chaque modèle non permis
  (liste vide → Défaut avec Haiku si permis). Admin : op `ia` {uid, niveau} (compat `on`), `inviter` {niveau}, comptes renvoient `niveau`.
  Appli : `iaOk(k)`, `piaPre` sans les profils qui utilisent un modèle interdit ; Réglages › Inviter : sélecteur Aucune / Haiku / Haiku + Sonnet
  (`nivIA`) par compte et à l'invitation. Tests `t57.js`, `t_v60.js`.
- (03/10, appli v61 + workflow v58) Réglages › Inviter refait (maquette B) : résumé du mois (`.adm-sum`, barre Haiku/Sonnet en euros),
  bouton « ＋ Inviter quelqu'un » en haut, une ligne par compte (`.adm-r`, initiale, pastille de niveau Gratuit / Haiku / H + S, montant),
  invitations en attente avec leur niveau (Build Admin API renvoie `niveau` des invitations). Volets `#adm-volet` (`admVolet`, `voletCompte`,
  `voletInvitation`) : stats du mois, trois choix Aucune / Haiku / Haiku + Sonnet, lien de reconnexion ; administrateur bloqué. Tests `t_v61.js`, e2e.
- (05/10, appli v62) Corps › Pas : trois tuiles (`.prog.trois`) Aujourd'hui / Moy. 3 j / Moy. 7 j ; moyennes sur les derniers jours enregistrés
  hors aujourd'hui ; sous le 3 j, tendance vs 7 j (↑ vert / ↓ orange, « = 7 j » sous 3 %, pas de comparaison avec 3 jours de données ou moins).
  Ligne kcal : moyenne 3 jours et 7 jours. Tests `t_v62.js`, e2e (données de pas synthétiques).
- (05/10, appli v63) Courbes : période « 3 j » ajoutée (`[3,7,14,30,90,0]`, mémorisée dans `suivi.courbes`), valable pour Poids, Calories, Purines et Qualité. Test `t_v63.js`, e2e.
- (08/10, appli v64) Plancher du métabolisme rendu visible : la cible vaut max(métabolisme, besoins + écart) (Build Params API et payload).
  Un écart réglé au-delà de besoins − métabolisme est enregistré mais raboté. `ciblePrevue` renvoie `brut`/`plancher` ; l'aperçu des Réglages
  affiche « Besoins − écart = brut, sous ton métabolisme : cible = métabolisme, écart réel… » ; l'écran Jour ajoute sous le badge
  « Écart réglé X, limité à Y » quand `reference.ecart_kcal` < `reference.ecart`. Test `t_v64.js`, e2e (ancien texte trompeur corrigé).
- (08/10, appli v65 + workflow v59) Plancher assoupli : cible = max(90 % du métabolisme, besoins + écart), partout côté serveur (19 calculs :
  `cibleDyn` des 15 nœuds, Build Params API, Build Invite API, Tableau Coach API/TG) et dans l'appli (`PLANCHER_MB=0.9`, `ciblePrevue`).
  Avertissement (`AVERT_MB`) dès que la cible passe sous le métabolisme, dans les Réglages et sur l'écran Jour ; message « limité » si l'écart
  réglé dépasse le plancher. Les cibles se recalculent seules (écart enregistré dans Params) : pas besoin de réenregistrer. Tests `t59.js`, `t_v65.js`, e2e.
- (08/10, appli v66) Messages jaunes retirés de l'écran Jour (plancher et avertissement) : ils restent dans Réglages › Objectif. Test `t_v66.js`.

## 26. Photo de menu dans le Coach (08/10, appli v67 + workflow v60)
- Onglet Coach : boutons appareil photo / galerie (`#c-cam`, `#c-gal`). La photo est compressée par `redim(f,{max:1400,plafond:650000,min:1100})`
  (plus grande que pour un repas, le texte d'un menu doit rester lisible), puis envoyée avec l'action `menu` (120 s, sans nouvel essai).
- Workflow : nouvelle sortie `menu` du Switch `Action` (index 19, ajoutée en dernier) → `Build Vision API` → chaîne IA Vision existante
  (mêmes modèles, ordre `ia_ordre`, disjoncteur, plafond Claude, droits `ia_payante`) → `Parse IA API` → `Respond Repas`.
  `Build Vision API` choisit le prompt de menu quand `action==='menu'` et marque `menu:true`. Les plats reviennent de l'IA sous la clé `aliments`
  (les contrôles « Lisible » de la chaîne l'exigent) et `Parse IA API` les renvoie sous `plats`. Pas de nouvelle colonne Sheets, rien n'est écrit.
- Réponse : `{ok, menu:true, plats:[{nom,description,kcal,prot,lip,gluc,confiance}], illisible:[...], note, ia, secours, echecs}` (80 plats au maximum).
- Appli : `bulleMenu()` affiche le tableau dans le fil (tri : ordre du menu, moins de kcal, plus de protéines) ; le message garde le tableau
  dans `S.coach.fil` (localStorage), mais seul son texte part dans `historique`. Le bouton « + » appelle `platVersRepas()` : le plat s'ajoute au repas
  en cours de l'onglet Ajouter (ou crée un repas), puis l'enregistrement habituel s'applique.
- Tests : `n8n/tests/t_menu.js` (18 vérifications), section « Coach : photo d'un menu » de `tests/e2e.mjs` (13 vérifications).
- À vérifier en réel : Groq (`max_tokens` 4096) peut tronquer un très long menu, l'étape « Lisible » passe alors au modèle suivant.


## 27. Marge de marche sur l'écran Jour (09/10, appli v68)

- Écran Jour : sous le héros, une ligne repliable (`#pas-t`, style `.pia-t` comme le Profil IA) « 11 200 pas aujourd'hui · +196 kcal gagnées ».
  Dépliée (`S.pasOuv`), elle donne la moyenne 7 jours, les pas en plus, les kcal et rappelle que la cible ne change pas.
- Calcul (`bonusPas(d)`) : (pas du jour − moyenne des 7 jours précédents) × `kcalParPas(d)`, bas de la fourchette de Corps › Pas (sans le +20 %).
  Seuls les pas au-delà de la moyenne comptent : le niveau d'activité des Réglages inclut déjà la marche habituelle, donc compter tous les pas ferait un doublon.
  Rien n'est affiché sans pas du jour, sans poids ou taille, avec moins de 3 jours d'historique, ou si le bonus est nul ou négatif.
- La cible, l'anneau, la pastille et le « reste » par repas ne changent pas (variante A choisie sur maquette). Appli seule : ni workflow, ni Telegram, ni colonne Sheets.
- Tests : section « Jour : marge de marche » de `tests/e2e.mjs` (7 vérifications).

## 28. Journal : filtre « Au-dessus de la cible » (09/10, appli v69)

- Cinquième pastille de `JN_F` (`cib`), à côté de Purines, Alcool, Saturés, Sodium. Elle liste des **jours** (et non des aliments) : `joursAuDessus(d,q)`.
- Un jour compte s'il est terminé (le jour en cours est exclu), valide, et que `kcal` dépasse la cible du jour (`cible` du jour, sinon `d.cibles.kcal`).
  Une ligne par jour : date, kcal / cible, écart « +N » en orange, détail Matin / Midi / Soir issu des repas déjà chargés.
- Tri Récents / Plus élevés (par écart) ; le texte de recherche garde les jours où un repas contient le plat. Appli seule : ni workflow, ni Sheets, ni Telegram.
- Tests : bloc « Journal : au-dessus de la cible » de `tests/e2e.mjs` (7 vérifications) ; l'ancien test « 4 filtres » est remplacé par « 5 filtres ».

## 29. Coach : 4 questions toutes prêtes qui tournent (09/10, appli v70)

- `suggestionsCoach(d)` renvoie jusqu'à 7 questions (restantes ou dépassement, purines d'hier ou collation, semaine, protéines du jour, objectif de poids, dîner léger, fringales) ;
  `suggestionsAffichees(d)` en montre 4. Toucher une question l'envoie, la fait disparaître et la remplace par la suivante, jamais une déjà posée tant qu'il en reste.
- `S.coach.posees` (indices, en mémoire seulement) : les questions posées passent après les autres, la plus ancienne revient en premier ; « Vider » le remet à zéro.
  Les indices servent parce que le texte de la première question change avec la journée.
- Appli seule. Tests : 4 vérifications dans la section Coach de `tests/e2e.mjs`, l'ancien « 3 questions » devient « 4 questions ».

## 30. Coach : la conversation s'efface quand on le quitte (09/10, appli v71)

- `viderCoach()` (appelée seulement si `S.vue==='coach'`) vide `S.coach.fil`, `S.coach.posees` et la clé `suivi.chat` du localStorage.
  Elle est appelée par les boutons de la barre du bas et par le raccourci pesée (`#b-pesee`).
- Pas effacée : ouverture des Réglages (le Coach reste l'écran sous-jacent) et le « + » d'un plat de menu, qui envoie vers Ajouter en gardant le tableau
  pour y revenir ajouter un autre plat. Le bouton « Effacer la conversation » reste disponible.
- Pas de réglage pour garder les conversations : effacement toujours actif. Appli seule. Tests : 3 vérifications dans la section Coach de `tests/e2e.mjs`.

## 31. Scan de plusieurs produits d'affilée (09/10, appli v72)

- Le scanner reste ouvert : chaque code reconnu (action `barcode`, inchangée) s'ajoute au panier `S.ajout.scan.lot` (`{p,g}`) avec sa portion, 100 g sans portion connue.
  `onCodeScanne` ne fait **aucun `rendre()`** (il détruirait la vidéo) : le panier (`#scan-lot`), le bandeau (`#scan-toast`) et les boutons sont mis à jour à la main par `majPanierScan`.
- Anti-doublon : un code revu dans les 3 s (`SC.vus`, date mise à jour à chaque vue) est ignoré, il faut le quitter 3 s pour le rescanner. Produit introuvable : bandeau orange, le scan continue.
- « Terminer » (`terminerScan` → `utiliserProduits`) crée un repas avec un aliment par produit, ou greffe les produits sur le repas en cours en mode « Ajouter un aliment » ;
  les quantités se règlent ensuite avec les − / + de l'écran de repas. « Annuler » demande confirmation si le panier n'est pas vide.
- Supprimé : l'ancien panneau de quantité après un scan (portion / paquet / autre, `sc-valide`…). Le détail du Journal d'un repas scanné devient « Nom Marque (125 g) ».
- Appli seule : ni workflow, ni Sheets, ni Telegram. Tests : section « Scan de plusieurs produits d'affilée » de `tests/e2e.mjs` (12 vérifications, caméra simulée par `onCodeScanne`).

## 32. IMC dans Corps › Mesures (09/10, appli v73)

- Bloc `blocIMC(d)` en tête de l'onglet Mesures : IMC actuel = dernier poids / (taille en m)², zone OMS (`IMC_Z` : 18,5 / 25 / 30 / 35), trois cartes Début (première pesée, si plus d'une), Maintenant, Objectif (si `objectif_poids`).
- Chaque carte montre une photo de corpulence `img/imc/{h|f}-{24,27,30,33,36}.webp` (palier le plus proche, `imgIMC`), choisie selon `profil.sexe`. Images générées par IA et fournies par Samuel, découpées en webp d'environ 15 Ko.
- Jauge des zones (échelle 15 à 40, repères début / maintenant / objectif) et courbe SVG `courbeIMC` (fonds par zone, ligne d'objectif).
- Rien n'est stocké : l'IMC est recalculé à l'affichage. Pas de bloc sans taille ou sans pesée. Ni workflow, ni Sheets. Tests : section « Corps : IMC » de `tests/e2e.mjs` (9 vérifications).

## 33. Icônes de la palette, calendrier des 7 jours, en-tête allégé (10/10, appli v74)

- Palette d'icônes (générée par IA, fournie par Samuel) : `img/ico/*.webp`, 96 px, fond transparent, environ 5 Ko chacune. Helper `ico(nom, classe)`, purement décoratif (`alt=""`).
  Mises : barre du bas (`VUES`, assiette + pastille « + » en CSS pour Ajouter), onglets Jour et Corps (`.seg-i`), repas (`IC_REPAS`), macros P/L/G, Qualité du jour (`seuilsQualite().ico`), pastille kcal, pas, boutons Coach / Actualiser / Réglages, photo et galerie.
  Les émojis 📷 🖼️ 👟 et les points de couleur des repas disparaissent. Pas d'icône sur les macros de la barre d'avancement du bas (trop étroit).
- Calendrier : `bandeSemaine(d)` en tête de l'écran Jour, 7 carrés (le plus ancien à gauche, aujourd'hui à droite), pastille verte / orange selon la cible du jour. `S.jour.date` (null = aujourd'hui) choisit le jour affiché, il n'est pas mémorisé au redémarrage.
  Jour passé (`jourPasse()`) : totaux depuis `d.jours`, détail par repas recomposé depuis `d.journal` (`donneesJour`), verdict `pastilleJourPasse` (« Cible tenue », « N kcal au-delà / en dessous ») à la place de « restantes », bandeau « Revenir à aujourd'hui », ni Ajouter ni pas ni onglets (Repas seulement).
  Limite : le détail par repas dépend des lignes du Journal chargées (au moins 7 jours, `journal_depuis`).
- En-tête : poids, métabolisme, besoins et cible quittent l'écran Jour, remplacés par la pastille « Sèche -600 kcal/j ». Ils sont dans Réglages › « Mes chiffres » (4 cartes). Le raccourci poids > Pesée (`#b-pesee`) est supprimé.
- Appli seule : ni workflow, ni Sheets, ni Telegram. Tests : section « Icônes et calendrier des 7 jours » de `tests/e2e.mjs`.
- Courbes (appli v75) : mêmes icônes. Onglets Poids / Calories / Purines / Qualité en `.seg-i` (balance, flamme, pied, brocoli), icône optionnelle en 5e argument de `tuile()` (Balance, Rythme, Théorique, Moyenne, Écart cumulé, Purines, Plafond, nutriments), puces Saturées / Fibres / Sodium / Sucres / Alcool, titres Régularité et Qualité des produits scannés. Tests : 4 vérifications dans « Icônes et calendrier des 7 jours ».

## 34. Toutes les analyses IA comptées, enregistrées ou non (13/10, appli v78 + workflow v61)

- Problème : « Quelles IA ont estimé tes repas » (Journal) ne comptait que les repas enregistrés (`ia_jours`, colonne `ia` du Journal).
  Une analyse lancée puis abandonnée n'apparaissait pas, alors qu'elle est facturée si Claude Haiku ou Sonnet a répondu.
- Feuille Google Sheets **Analyses** (nouvelle) : `date` (AAAA-MM-JJ, Paris), `heure` (HH:MM), `uid`, `ia` (flash, lite, groq, claude, sonnet, gemma), `source` (repas, menu, coach, telegram). Une ligne par analyse **réussie**, seulement pour l'IA qui a répondu (ni échec, ni IA sautée).
- Workflow : `Parse IA API`, `Parse Conseil API`, `Parse IA`, `Parse Conseil` ajoutent un champ `analyse:{uid, ia, source}` à leur sortie (hors de `reponse`, la réponse à l'appli ne change pas ; `null` si le coach n'a rien renvoyé).
  `Prep Analyse` (Code, ne lève jamais d'erreur) retrouve ce champ dans le Parse qui a tourné et produit la ligne, puis `Analyses Append` (Sheets, append par nom de colonne, `onError: continueRegularOutput`) l'écrit.
  Branché **après** la réponse : `Respond Repas`, `Respond Conseil`, `Ask Confirm`, `Send Result Estim`, `Send Conseil` → `Prep Analyse`. La réponse part donc avant l'écriture, et un échec Sheets ne bloque rien.
- `Read Analyses API` (executeOnce, alwaysOutputData, `continueRegularOutput` : feuille absente tolérée) entre `Read Crises API` et `Build API Payload`, qui renvoie `analyses_jours` [{d, c:{ia:n}}] (400 jours, même forme que `ia_jours`, réutilise `iaJours`). `ia_jours` est inchangé.
- Appli `statsIA` : à partir du premier jour présent dans `analyses_jours`, les barres des IA viennent de `analyses_jours` ; `ia_jours` garde manuel, code-barres et les jours d'avant. `analyses_jours` absent ou vide : comportement d'avant. La note du bas indique la date à partir de laquelle les analyses non enregistrées sont comptées.
  Les comptes incluent le coach et Telegram : le libellé « repas » des barres est donc approximatif.
- Tests : `n8n/tests/t_analyses.js` (graphe, une ligne par analyse réussie, aucune en échec, `analyses_jours`), 5 vérifications e2e dans la section Journal.
- (appli v79) `compterAnalyse(ia)` : une analyse réussie (`repas`, `menu`, réponse avec `ia`) est ajoutée tout de suite à `analyses_jours` en mémoire, si le serveur en envoie (sinon rien).

## 35. Accents des produits scannés (13/10, workflow v61)

- Symptôme : « Carr茅 frais » au lieu de « Carré frais ». Open Food Facts renvoie bien de l'UTF-8 ; c'est n8n (depuis 1.51) qui devine l'encodage
  des réponses HTTP et, sur une réponse courte avec un seul accent, lit les octets UTF-8 de « é » comme du chinois (GBK).
- Correctif : `OFF Product` demande la réponse en fichier (`responseFormat: file`), `Parse OFF` la décode en UTF-8 (`getBinaryDataBuffer`), repli sur `$json` sinon. Test `n8n/tests/t_off.js`.
- Les noms déjà abîmés (Journal, liste des produits récents de l'appli) restent à corriger à la main.

## 36. Frise des crises de goutte (21/10, appli v81)

- Corps › Goutte, en tête : `friseCrises(d)` (section `.gf`), visible dès qu'une crise est notée. Périodes 30 j / 90 j / 1 an (`S.gtf.per`).
  Tuiles : crises sur la période, dernière crise (toutes périodes), écart moyen entre deux crises. SVG : purines à risque par jour (`coulPur`, plafond `purMax`),
  alcool en points violets (`--vin`), chaque crise en trait rouge avec son intensité et l'icône de l'articulation, les 3 jours avant teintés.
  Toucher une crise (`data-gcr`, `S.gtf.sel`) affiche sa carte sous la frise. La carte d'une crise est maintenant une fonction, `carteCrise(c, a)`, partagée avec « Mes crises ».
- Appli seule. Tests : section « Goutte : frise des crises » de `tests/e2e.mjs`.

## 37. Repas préférés et Refaire sur 3 jours (21/10, appli v81 + workflow v62)

- Refaire est une tuile d'« Autres façons d'ajouter » (sous la photo) ; un toucher ouvre son panneau, un second le referme (`S.rac.ouvR`). Le panneau montre « ★ Mes repas préférés » (`blocPreferes`) : grille de cartes (kcal, P/L/G), créneau « Ajouter en » (`S.pref.cr`, par défaut selon l'heure).
  Un toucher sur une carte = enregistré aujourd'hui au créneau choisi (`prendreRepas` + `enregistrer`, ia `manuel`). « Gérer » : renommer, retirer. « Créer un préféré » ouvre Composer ;
  sur l'écran de résultat (Composer, analyse IA, Refaire), « ☆ Garder comme repas préféré » demande un nom et l'ajoute.
- Puis « Ces 3 derniers jours » (`bloc3Jours`) : les repas (hier, avant-hier, J-3), groupés par jour ; ☆ en fait un préféré (nom tiré des aliments), + l'enregistre au créneau choisi, la ligne l'ouvre pour ajuster. L'ancien regroupement par créneau (`repasARefaire`, « Habituel ») est supprimé.
- Stockage : un préféré = `{id, nom, cr, src, aliments[]}` (`src` = `cleCompo`, pour l'étoile). 20 au plus, 15 aliments chacun. Feuille Users, colonne **repas_favoris** (JSON),
  envoyée avec l'action `favoris` (`favEnvoyer` envoie `favoris` + `repas_favoris`). Attente locale `suivi.repasfav` tant que le serveur n'a pas renvoyé `repas_favoris` (un ancien workflow ne le renvoie pas : rien n'est perdu).
- Workflow : `Auth API` lit `repas_favoris`, `Build Favoris API` le nettoie (champs connus, nombres, 45 000 caractères au plus) ou garde la valeur actuelle si l'appli ne l'envoie pas,
  `Users Favoris API` écrit la colonne, `Build API Payload` renvoie `repas_favoris`. Tests : `n8n/tests/t_repas_favoris.js`, section « Repas préférés » de `tests/e2e.mjs`.

## 38. Goutte : ce qui précède les crises ; Coach sans remonter (21/10, appli v83)

- Corps › Goutte, sous la frise : `precedeCrises(d)` (maquette B). Sur tout l'historique, moyenne des jours notés dans les 3 jours avant une crise face aux autres jours notés
  (jours de crise exclus des deux) : purines à risque, alcool (verres), sucres ajoutés, déficit. Rapport ×N, orange à partir de ×1,5 ; « jamais sinon » quand l'autre groupe est à 0.
  Phrase de synthèse, avertissement sous 3 crises avec des repas notés avant. Puis les crises des 12 derniers mois (un point par crise, taille selon l'intensité).
- Coach : les questions toutes prêtes passent sous la saisie ; après l'envoi et après la réponse, `versDernier()` cale la page sur la dernière question (repère `#c-der`) au lieu du bas de page.
- Appli seule. Tests : section « Goutte : frise des crises » (B) et Coach dans `tests/e2e.mjs`.


## 39. Retouches d'après l'audit UX (21/10, appli v85)

- Courbes › Calories : la tuile « Écart cumulé » devient « Écart » (titre coupé sur iPhone).
- Goutte, « Ce qui précède » : texte sombre sur les barres courtes (classe `gb-cl`, sous 45 % de largeur) ; rapport affiché « ×N » à partir de ×1,2, « = » entre 0,8 et 1,2, « moins » en dessous (plus de « ×0 » ni « ×1 »).
- Réglages › Objectif : avertissement du plancher (`.plancher`) en jaune assombri, lisible sur fond clair.
- En-tête : pas de lien Coach quand on est sur Coach.
- Appli seule. Tests dans `tests/e2e.mjs` (Courbes, Réglages, Coach, Goutte B).

## 40. Saisie en un toucher, écrans allégés (21/10, appli v86)

- Jour : à l'heure d'un créneau encore vide (`repasParHeure()`), carte `.sug` (`suggestionJour(d)`) : le préféré de ce créneau, sinon le dernier repas pris à ce moment sur 7 jours. Le + (`#j-sug`) l'enregistre aujourd'hui (même circuit que les préférés : `prendreRepas` puis `enregistrer`), la confirmation s'affiche dans Ajouter. Le bouton « Ajouter un repas » (doublon de l'onglet) et la barre P/L/G en % (`barreMacros`) sont supprimés.
- Ajouter : rangée horizontale des préférés en tête (`rangPreferes()`, `.pf-defil`), visible tant que Refaire est fermé : un toucher = enregistré. Le créneau est celui de l'heure, affiché « Ajouté en X · changer » (`quandPref`, `S.pref.chg`), aussi dans Refaire. L'aide de Refaire tient sur une ligne et disparaît dès le premier préféré.
- Aides « Comment lire ? » : `aide(txt,titre,toujours)` ne rend rien quand le compte a des repas de plus de 14 jours (`aidesOn()`), sauf choix contraire dans Réglages › Appli (`#g-aides`, `localStorage suivi.aides` = oui/non). « Comment ça marche ? » reste toujours affiché.
- « Quelles IA ont estimé tes repas » passe du Journal à Réglages › Appli.
- Gardés volontairement : l'anneau (kcal mangées) et la pastille (restantes) se complètent ; le Profil IA reste sur Ajouter car il se choisit repas par repas (Complexe pour un plat difficile).
- Appli seule. Tests : section « Saisie en un toucher, écrans allégés » de `tests/e2e.mjs`.

## 41. Fin des retouches de l'audit (21/10, appli v87)

- Courbes › Poids : tuiles Rythme et Théorique vides expliquées (« pas assez de pesées », « pas assez de repas notés ») au lieu d'un tiret seul.
- Jour › Par repas à 0 sur les captures d'audit : pas un bug, le jeu de test a `parRepas: {}` ; le serveur le remplit.
- Workflow : nouveau test `n8n/tests/t_lib_calculs.js` (local, comme les autres tests n8n) : chaque fonction et constante de `lib_calculs_n8n.js` doit être identique dans les 15 nœuds qui embarquent le bloc de calcul ; il vérifie aussi qu'une copie modifiée est détectée. État au 21/10 : 23 déclarations, 15 nœuds, aucun écart.

## 42. Goutte : modifier une crise (22/10, appli v88, workflow v63)

- Appli : bouton « Modifier » à côté de « Retirer » sur chaque carte de crise (`data-gmod`, liste et frise). Il préremplit le formulaire « Noter une crise » (date, articulation, intensité, remarque ; `S.gt.mod` = id), qui devient « Modifier la crise » avec « Enregistrer la modification » et « Annuler la modification » (`#g-annule`). Envoi : `{action:'crise',op:'ajouter',id,...}`, la feuille Crises est écrite sur `id` (ligne remplacée).
- Workflow : `Build Crise API` n'accepte un `id` que s'il désigne une crise active du même compte (avant, un id quelconque était repris tel quel et pouvait écraser la ligne d'un autre compte). Test : `n8n/tests/t_crise_modifier.js`.

## 43. Nouvelle navigation (22/10, appli v89)

- Menu du bas : Jour, Ajouter, Progrès, Journal, Coach (`VUES`). La vue interne garde la clé `courbes` (libellé Progrès) ; `vueCorps` est supprimée.
- En-tête : Réglages seulement. « Coach » devient un onglet ; « Actualiser » disparaît (les données se rechargent déjà au retour dans l'appli, `visibilitychange`, et au changement de jour) ; « Actualiser l'application » reste dans Réglages › Appli.
- Jour : raccourcis Pesée, Pas, Crise sous le repas proposé (`racJour`, `data-jr`, `S.jour.rac`) ; un toucher ouvre la saisie sur place (`formPesee`, `formPas`, `formCrise`), un second la referme.
- Progrès : onglets Poids (courbe + `histPesees`), Calories, Goutte (libellé « Purines » sans crise notée ; courbe des purines + `sectionGoutte` : frise, ce qui précède, formulaire, historique, modifier), Qualité, Corps (sous-onglets Mesures, Photos, Pas via `data-ko`, `CORPS_ONGLETS`). Pas de choix de période sur Corps.
- Tous les écrans sont rendus ensemble par `rendre()` : chaque formulaire à identifiants (`#p-val`, `#k-pas`, `#g-form`) n'est rendu que dans l'écran affiché (`S.vue`), jamais en double.
- Tests : `tests/e2e.mjs` passe par `vaJourRac`, `vaProgres`, `vaCoach` ; contrôle des débordements sur les 5 onglets de Progrès et les 3 saisies de Jour.

## 44. Goutte : avertissement ; IA : incertitude et portions habituelles (22/10, appli v90)

- Goutte, « Ce qui précède tes crises » : sous 3 crises avec des repas notés les 3 jours avant, encadré `.gb-peu` « Trop peu pour conclure » en tête de la section (la mention « À confirmer » de la synthèse est retirée).
- Analyse d'un repas : le champ `incertitude` déjà renvoyé par l'IA (faible, moyenne, elevee) s'affiche en encadré `.incert` quand il vaut `elevee` (résultat IA non enregistré) ; la note du bas met les accents et ne le répète pas.
- Portions habituelles (`suivi.portions` en localStorage, 40 aliments au plus, local à l'appareil) : à l'enregistrement d'un résultat IA, chaque aliment dont la quantité a été corrigée avec − / + est retenu par nom normalisé (`portRetenir`). À l'analyse suivante, si l'IA estime une autre quantité dans la même unité, le bloc `.port` propose « Appliquer » (`portSuggestions`, `data-port`, recalcul par `ajusteAliment`). Rien n'est envoyé à l'IA ni au serveur.
- Appli seule. Tests : section « IA : estimation incertaine, portions habituelles » et Goutte (B) de `tests/e2e.mjs`.

## 45. En-tête de Jour sur une ligne (23/10, appli v91)

- `bandeau()` sur Jour : classe `.bandeau.une`, prénom + date (`.lejour`, coupée par « … » si trop longue) + pastille du mode (`Sèche -600`, sans « kcal/j ») + roue Réglages ronde (`.rg`, `aria-label`). Environ 75 px gagnés. Les autres écrans gardent l'en-tête compact à titre.
- Test : « Jour : en-tête sur une ligne » dans `tests/e2e.mjs`.

## 46. Note de tes repas (23/10, appli v92)

- Progrès › Qualité, en tête : `blocNotesRepas(d)`. Lettres A à E données par l'IA aux repas enregistrés (colonne `nutriscore` du Journal), sur les 4 dernières semaines (lundi d'il y a 3 semaines à aujourd'hui ; semaines manquantes chargées par `chargerSemaine`, pas de relance après une erreur). Moyenne A=5 à E=1 convertie en lettre (`nrLettre`), répartition, une lettre par semaine (en progrès / en recul à 0,5 point), une lettre par créneau, « À retravailler » (repas D et E regroupés par description sans quantités, 3 au plus), topo repliable `nrTopo()` toujours disponible (critères de la consigne IA).
- Correction : la colonne `nutriscore` sert aussi à la note IA des repas ; « Qualité des produits scannés » (onglet Calories) ne compte plus que les lignes du scan (`estScan` : `ia` = `code-barres`, ou ligne ancienne sans `ia` ni `evaluation`).
- Appli seule. Tests : section « Note des repas » de `tests/e2e.mjs` (les lignes fictives portent désormais des notes).

## 47. Écran Jour resserré (23/10, appli v93)

- La vue Jour porte la classe `v-jour` ; règles `.v-jour …` limitées à cet écran : marges entre sections 14 px (0 pour la dernière), calendrier, bannière goutte, anneau 120 px (les lignes P/L/G tiennent sur une ligne), raccourcis, onglets Repas/Tendance… (icône 18 px), lignes de repas, Qualité du jour. En-tête une ligne : 6 px au-dessus de la zone de sécurité.
- Qualité du jour : libellés courts (`q.court`, « Saturées »).
- Gain : environ 200 px ; tout tient dans 390 × 844 sans zone de sécurité (test e2e). Sur un iPhone réel (encoche et barre du bas, environ 85 px), il manque encore environ 70 px quand la bannière goutte et la qualité du jour sont affichées.

## 48. Jour réaéré, numéro de version (23/10, appli v94)

- Retour sur iPhone : la v93 laissait environ 85 px libres. Espacements de `.v-jour` en partie rendus (sections 18 px, lignes de repas 7 px, etc.). Test e2e : Jour tient dans 390 × 844 hors bannière goutte.
- `const APP_NUM=N;` dans `index.html`, affiché dans Réglages › Appli (« Version N · mise à jour le … »). `tools/bump_version.mjs` le pose à (numéro du dernier commit) + 1 : relancer le script avant de pousser ne le fait pas grimper. `check_html.mjs` l'affiche.

## 49. Jour : plus d'air, cercle plus grand (23/10, appli v95)

- Environ 20 px rendus (sections 21 px, calendrier, lignes de repas 8 px, barres 7 px).
- Cercle des calories 136 px (au lieu de 120) : écart 8 px, texte des lignes P/L/G 12,5 px, icônes 18 px, pour que chaque ligne tienne encore sur une ligne (test e2e).

## 50. Jour : grand cercle lisible, haut aéré (23/10, appli v96)

- Cercle des calories 148 px (le plafond `max-width:38vw` à 390 px de large). Lignes P/L/G 12 px, icônes 16 px, pour rester sur une ligne.
- Centre du cercle (`anneauCalories`) : « kcal mangées » et « sur N » sur deux lignes en 17 (unités du viewBox 200), au lieu d'une ligne en 12,5.
- Haut aéré : en-tête une ligne 13/11 px, 14 px sous le calendrier ; repris au-dessus des raccourcis et de la qualité du jour.

## 51. Note de tes repas : période, médiane, en bas (23/10, appli v97)

- `blocNotesRepas(d,per)` passe en dernier dans Progrès › Qualité (après le graphique), séparé par un filet.
- Suit le sélecteur de période (3 j à 90 j, Tout = depuis le premier jour suivi). Historique manquant chargé en une seule requête `action journal` (`nrCharger`, de lundi(début) à la veille de `journal_depuis`), erreur gardée par jeu de données (`S.nrErr.d`) pour ne pas boucler.
- Grande lettre = **médiane** (`nrMediane` : lettre atteinte à la moitié des repas en partant de A), plus la moyenne sur 5. Même règle par semaine et par créneau ; la tendance compare encore les moyennes. Ligne « Par semaine » à partir de 14 j, 8 semaines au plus.
- Libellés : « repas consommés notés par l’IA ».

## 52. Goutte : durée des crises (24/10, appli v98, workflow v64)

- Feuille **Crises** : nouvelle colonne `duree` (jours ; vide = en cours).
- Workflow v64 (v63 archivée) : `Build Crise API` valide `duree` (entier 1 à 60, ou vide ; la crise ne peut pas finir après aujourd'hui), `Crises Upsert` écrit la colonne, `Build API Payload` renvoie `duree` (null si vide). Test `t_crise_duree.js`.
- Appli : champ « Durée » dans le formulaire Noter / Modifier (`champDuree` : En cours, 1 à 4 jours, 5 jours et + avec un nombre de 5 à 60), période affichée ; la carte montre « N jours, du … au … » ou « En cours ? durée à compléter ». Une crise notée sans durée part en cours ; on la complète par Modifier.
- « Ce qui précède tes crises » : tous les jours d'une crise (durée) sont exclus des deux groupes, plus seulement le premier.
- Test e2e « Jour tient sans défiler » : la carte du repas proposé (selon l'heure) est déduite comme la bannière goutte.
- (v99) Carte de crise : « Repas des 3 jours avant la crise », avec « (seulement N jours sur 3 notés) » s'il en manque ; l'ancien « (3 jours notés) » se lisait comme une durée.

## 53. Coach : bilan du mois en cours (24/10, appli v100)

- Question toute prête « Fais-moi le bilan du mois en cours » (`BILAN_Q`), toujours en tête des 4 questions (`suggestionsAffichees`).
- À l'envoi, `bilanMoisTxt(d)` calcule dans l'appli les chiffres du 1er du mois à aujourd'hui et les joint à la question (la bulle n'affiche que la question) : poids (pesée du début du mois = dernière avant le 1er si elle a moins de 7 jours, sinon la première du mois ; pesée actuelle ; écart), alimentation (journées complètes, kcal moyennes et cible, jours dans la cible, protéines, saturées, fibres, sodium, sucres ajoutés, purines à risque), notes IA des repas consommés (médiane), aliments les plus fréquents, pas, crises de goutte avec intensité et durée, jours d'alcool et verres. Journal du mois chargé au besoin (`nrCharger`). Consigne : 5 rubriques dans l'ordre Poids, Alimentation, Pas, Goutte, Alcool, puis un levier.
- Aucun changement du workflow (le nœud Build Conseil API reçoit une question plus longue). Telegram n'a pas cette question.

## 54. Bilan du mois : graphiques dans la réponse (24/10, appli v101)

- `bilanMois(d)` (ex-`bilanMoisTxt`) renvoie `{txt, g}` : `g` = séries par jour du mois (`po` pesées, la première placée au 1er ; `kc` [kcal, cible] ; `pas` ; `cr` [jour, durée] ; `al` jours avec alcool, `alg` grammes, `alSuivi` ; `nt` notes A à E et médiane).
- La réponse du coach garde `bilan:g` dans `S.coach.fil` (donc dans `suivi.chat`) ; `carteBilan(g)` dessine en tête de la bulle : courbe du poids (écart, début → maintenant), calories par jour avec la cible, pas par jour avec la moyenne, calendrier du mois (jours de crise sur toute la durée, verre les jours d'alcool), barre des notes. Puis le texte du coach.
- Aucun changement du workflow.

## 55. Pièces avec leur poids : régler le nombre et les grammes (26/10, appli v102)

- `qtePieces(q)` lit une quantité « nombre de pièces + poids en grammes » (« 1 pièce (environ 180g) » → `{n:1, g:180, u:'1 pièce'}`, `g` = poids total) ; `null` si le premier nombre est déjà une unité de poids ou de volume, ou s'il n'y a pas de poids en g.
- Écran de résultat (analyse et « Modifier ce repas » du Journal) : deux réglages `− 1 pièce +` et `− 220 g +` (poids d'une pièce, de 10 g en 10 g, minimum 10 g, boutons `data-g="1"`), plus la ligne `.al-pp` « 1 pièce de 220 g » (« , 440 g en tout » au-delà d'une pièce).
- `ajusteAliment(al, n, g)` : pour les pièces, le facteur est `g / poids d'origine` ; sans `g`, le poids actuel par pièce suit le nombre. `qtePiecesTexte` réécrit la quantité enregistrée (« 2 pièce (environ 440g) »).
- Aucun changement du workflow.

## 56. Qualité des produits scannés : un produit par aliment, suit la période (26/10, appli v103, workflow v65)

- Avant : la colonne `nutriscore` d'une ligne ne portait le Nutri-Score que pour un repas d'un seul produit scanné ; plusieurs produits d'affilée ou un produit greffé sur un repas de l'IA n'étaient pas comptés, et le bloc ignorait le sélecteur de période.
- `utiliserProduits` pose `ns` (a à e) sur chaque aliment scanné ; `ajusteAliment` le garde. Workflow v65 : `alimentsJSON` de `Build Ligne API` garde `ns` dans la colonne `aliments` (v64 archivé dans `n8n/archives/`).
- `blocNutriscore(d, per)` : compte les `ns` des aliments des repas enregistrés de la période ; une ligne scannée sans `ns` (ancienne) compte une fois avec sa colonne `nutriscore`. Charge l'historique manquant comme la note des repas (`nrManque` / `nrCharger`). Un scan non enregistré n'est jamais compté.
- Test n8n `t_nutriscore_produits.js`, e2e dans « Scan de plusieurs produits d'affilée ».

## 57. Jour : carte « repas proposé » retirée (28/10, appli v104)

- La carte `.sug` (`suggestionJour`, bouton `#j-sug`) qui proposait, pour un créneau encore vide, le préféré de ce créneau ou le dernier repas pris à cette heure sur 7 jours est supprimée (jugée inutile par Samuel). Les préférés restent en tête d'Ajouter.

## 58. Menu du Coach : purines à risque par plat, tri (29/10, appli v105, workflow v66)

- Workflow v66 (v65 archivé) : le prompt de menu (`Build Vision API`) demande pour chaque plat `sources` (au plus 5 composants `{famille, grammes}`) ; `Parse IA API` en tire `purines_risque` avec la même table `PURINES` / `purinesAliment` que les repas.
- Appli : `bulleMenu` ajoute la colonne « Pur. » (mg, `coulPurPlat` : vert < 150, orange 150 à 300, rouge au-delà), le tri « Moins de purines » et le plafond du jour dans la légende. Sans `purines_risque` (ancien workflow), ni colonne ni tri.
- `platVersRepas` reporte les purines du plat sur l'aliment : elles sont enregistrées avec le repas.
- Tests : n8n `t_menu.js` (4 vérifications de plus), e2e dans « Coach : photo d'un menu ».

## 59. Menu du Coach : rubriques de la carte, conseil de 2 plats, correctif d'affichage (29/10, appli v106, workflow v67)

- Correctif : la classe `pur` du tableau (v105) entrait en conflit avec la pastille `.pur` (inline-flex) : tout le tableau était écrasé. Renommée `mn-pur`, test e2e sur `display:table` et la largeur des colonnes.
- Workflow v67 (v66 archivé) : le prompt de menu demande `section` (rubrique telle qu'écrite) et `type` (entree, plat, dessert, boisson) ; `Parse IA API` les nettoie.
- Appli : `bulleMenu` groupe par rubrique dans l'ordre de la carte (titres `tr.mn-sec` dès qu'il y a 2 rubriques), le tri se fait dans chaque rubrique.
- `conseilMenu(plats)` : parmi les plats principaux (sinon hors desserts et boissons), ceux à 300 mg de purines au plus s'il en reste ; score = 2 × purines + kcal − protéines (normalisés de 0 à 1 sur les candidats) ; 2 plats au plus, plus les plats au-delà de 300 mg à éviter. Phrase « Mon conseil : » en tête, lignes surlignées et numérotées (`tr.mn-top`, `.mn-rg`). Calculé dans l'appli, sans appel IA.
- Tests : n8n `t_menu.js`, e2e « Coach : menu de 14 plats en 3 rubriques » (carte réelle transcrite) et « Coach : photo d'un menu ».

## 60. Menu du Coach : un bloc par rubrique (29/10, appli v107)

- Carte en rubriques (2 ou plus) : `bulleMenu` rend un bloc `.mn-grp` par rubrique, dans l'ordre de la carte, avec son titre et son nombre de plats (`.mn-grp-t`) et son propre tableau (en-tête de colonnes répété). Sans rubriques : un seul tableau comme avant. Les titres en ligne `tr.mn-sec` de la v106 sont retirés.
- Tests e2e « Coach : menu de 14 plats en 3 rubriques » : 3 blocs et leurs effectifs, chaque tableau tient dans son bloc, tri dans chaque bloc.

## 61. Pièces dans l'ordre inverse « 13g (1 pièce) » (31/10, appli v108) ; aussi tranches, biscuits, morceaux

- `qtePieces` reconnaît aussi « X g (N pièce(s)) » (préfixe « environ » ou « ~ » accepté) et renvoie `inv` (le découpage du texte) ; `qtePiecesTexte` le réécrit dans le même ordre avec le pluriel (« 39g (3 pièces) »). Le format « 1 pièce (environ 180g) » est inchangé (pas de pluriel ajouté).
- Réglage du nombre : en ordre inverse, le nombre courant vient de `qtePieces` (le premier nombre du texte est le poids), pas de 1.
- Tout mot de compte entre parenthèses (pièce, tranche, biscuit, morceau…) sauf une unité (g, kg, mg, ml, cl, dl, l) : « 150 g (2 tranches) » a ses deux réglages. `pluriel(t,n0,n)` accorde le premier mot (s, eau → eaux).
- Test e2e « Pièces, ordre inverse « 13g (1 pièce) » ».

## 62. Coach : réponses en graphiques, ponts et Sankey (31/10, appli v109)

- Bloc « En graphiques » sous les 4 questions toutes prêtes (`.coach-gr`, `data-cgr`), liste `GRAPHES` : poids du mois (`grPoids`), week-end (`grWeekend`), mois contre mois dernier (`grMois`), purines de la semaine (`grPurSemaine`), avant les crises (`grCrises`, affichée seulement s'il y a des crises), ce que je mange le plus (`grMangePlus`).
- Même principe que le bilan du mois : l'appli calcule le graphique et les chiffres, joints à la question (`[Chiffres calculés par l’appli…]` + `GR_FIN`) ; l'IA n'écrit que l'explication. Réponse `{role:'coach', texte, graphe}` gardée dans la conversation, rendue par `carteGraphe`. Données manquantes : message `vide` sans appel à l'IA. Journal chargé au besoin (`grJournal` → `nrCharger`).
- Ponts (`svgPont`) : poids = pesée de début + écart cumulé aux besoins ÷ 7 000 (convention de l'appli) + reste mesuré = pesée de fin ; week-end = marge sous la cible lun–ven + samedi + dimanche (week-end d'avant si celui en cours n'a pas de repas) ; mois = kcal moyennes par journée complète, variation de chaque repas.
- Sankey (`svgSankey`, rubans pleins, nœuds de 24 px minimum) : familles d'aliments (`aliments[].famille`, 5 + « Le reste », libellés courts `famLib`) vers les repas, les crises (3 jours avant), ou la part des calories et des purines (%). Seuls les repas avec le détail des aliments comptent.
- Tests e2e « Coach : réponses en graphiques (ponts et Sankey) ».

## 63. Coach : graphiques en accordéon, provenance du sel, des sucres et des saturées, lien alcool-purines-crises (31/10, appli v110)

- Les questions en graphiques passent dans un accordéon « En graphiques » fermé par défaut (`#c-gr`, `S.coach.grOuv`, `.coach-acc`), rangées en 3 groupes `GR_GROUPES` (champ `g` de `GRAPHES`) : Comprendre un écart, D'où ça vient, Goutte (bordure rouge).
- Provenance générique `grProv(d, k)` (`GR_PROV`) : purines à risque (plafond), sodium, sucres ajoutés, saturées (repères de `seuilsQualite`), familles → repas sur 7 jours, moyenne par jour dans le titre. `grPurSemaine` en devient un raccourci ; la question est « D’où viennent mes purines ? ».
- `grLien` : 90 jours, chaque jour avec l'alcool suivi classé « Alcool + purines », « Alcool seul », « Purines hautes » (au-dessus du plafond), « Ni l’un ni l’autre », relié à « Crise dans les 3 j » ou « Pas de crise ». Affichée seulement s'il y a des crises ; consigne à l'IA de parler de tendance.
- Tests e2e dans « Coach : réponses en graphiques (ponts et Sankey) ».

## 64. Coach : treemaps par aliment (31/10, appli v111)

- `htmlTreemap(g)` (algorithme « squarified » `squarify`) : un bloc par famille, un rectangle par aliment ; noms coupés à la largeur, petits rectangles cités sous le graphique (« Aussi : »). `grParAliment(d, k, n)` regroupe les aliments du journal par nom normalisé et compte les jours détaillés (`nj`, base des moyennes par jour) ; `grBlocs` garde les 12 plus gros, le reste dans « Autres ».
- « Qu’est-ce que je mange le plus ? » passe du Sankey en % au treemap : surface = calories des 30 jours, couleur selon les purines de la famille (`grCoulPur` : gris peu, orange à limiter, rouge abats, petits poissons, charcuterie, bière, levure).
- Nouvelle question « Quels aliments m’apportent le plus de purines ? » (`grTopAliments`) : treemap des purines à risque sur 30 jours, sélecteur Purines / Sel / Sucres ajoutés dans la réponse (`data-gtm`, `graphe.sel` gardé dans la conversation). `carteGraphe(g, i)` reçoit la position du message.
- Tests e2e dans « Coach : réponses en graphiques ».

## 65. Progrès › Qualité › Alcool : détail de ce qui a été bu (31/10, appli v112)

- Dans la grille « Verres d’alcool par jour », les jours avec de l'alcool deviennent des boutons (`data-alj`, `S.alcSel`) : le jour touché est entouré (`.alc-sel`), le détail s'affiche sous toute la grille (`detailAlcool`), toucher à nouveau le referme.
- Détail : date, verres et grammes du jour, chaque boisson (aliments du journal avec `alcool` > 0) avec son repas et sa quantité, triées par repas ; un ancien repas sans détail par boisson apparaît en « Alcool du repas » avec son total ; purines de la bière s'il y en a. Semaine plus ancienne que le journal chargé : `nrCharger` au toucher.
- Tests e2e après « Courbes : alcool jour par jour ».
- Coach : l'accordéon « En graphiques » se referme dès qu'on quitte le Coach (`rendre()` remet `S.coach.grOuv` à faux hors de la vue Coach ou dans les Réglages) ; test e2e.
- Provenance (`grProv` : purines, sel, sucres ajoutés, saturées, 7 jours) : le Sankey famille → repas est remplacé par un treemap aliment par aliment (`grParAliment`, `grBlocs`), à la demande de Samuel (« je préfère connaître l’aliment plutôt que le repas »). Moyenne par jour sur les jours détaillés.
- Treemaps rendus lisibles (version B choisie sur maquette) : un bloc par famille seulement (8 au plus, puis « Le reste »), libellé et « part · moyenne/j » ; toucher une famille (`data-gtf`, `graphe.fsel`) l'entoure et liste ses aliments dessous (8 au plus puis « Autres (n) »), barres et nombre de fois. Fin du bloc « Autres (302) » et de la liste « Aussi ». Couleur « peu de purines » `--peu` (gris-bleu visible en sombre).

## 66. Code-barres : scan par photo, plus de demande d'accès caméra (07/11, appli v113)

- Problème : dans l'appli installée sur l'écran d'accueil, iOS redemande l'autorisation caméra (`getUserMedia`) à chaque lancement (bug WebKit 215884, rien à faire côté code), et après « Autoriser » l'écran restait parfois noir : le scan vidéo vivait dans `#racine` (vidéo détruite par un `rendre()` pendant la demande) et `scanControls` pouvait être posé après la fermeture du scan, ce qui empêchait tout redémarrage jusqu'au relancement de l'appli.
- Choix de Samuel : plus de vidéo. « Code-barres » (`#sc-ouvre`) ouvre directement l'appareil photo d'iOS via un champ fichier `capture="environment"` créé hors de `#racine` (`#sc-fichier`, `prendrePhotoScan`). Aucune autorisation demandée.
- Lecture : `lireCodeImage` passe la photo à ZXing (`decodeFromCanvas`, `TRY_HARDER`), jusqu'à 5 essais (entière 1600 px, centre agrandi, 1000 px, tournée d'un quart). Code trouvé → `onCodeScanne` (inchangé, panier `SC.lot`). Sinon message « Code-barres illisible, reprends la photo ».
- Écran du panier (`overlayScan`, classe `sc-photo`) : la photo en fond (`SC.apercu`, URL objet libérée par `arreterScan`), bouton vert « 📷 Produit suivant » (`#scan-photo`), « Annuler » et « Terminer » comme avant.
- `visibilitychange` : pendant la prise de vue (`scanPhotoActif`, 3 min au plus) rien n'est fermé ni rechargé ; le scan n'est plus fermé quand on quitte l'appli, et la mise à jour automatique attend sa fermeture.
- Tests e2e « Scan par photo » : vraie photo d'un EAN-13 lue par la vraie bibliothèque (`@zxing/browser` 0.2.1 en devDependency, servie à la place du CDN), photo illisible, sortie de l'appli, `getUserMedia` jamais appelé, abandon.

## 67. Enregistrement d'un repas immédiat, envoi en arrière-plan (08/11, appli v114)

- Avant : `enregistrer()` attendait `appel('enregistrer')` puis `rafraichir()` (`data`) avant d'afficher la confirmation, soit deux allers-retours n8n + Sheets (2 à 3 s ressentis).
- Maintenant : la confirmation (« N kcal enregistrées en … », « Modifier ce repas ») s'affiche au toucher. Le payload est d'abord écrit dans la file (`empilerPending`, localStorage), puis `rejouerPending()` l'envoie et recharge les chiffres. Appli fermée avant l'envoi : la file est rejouée à la prochaine ouverture. Même `id` à chaque envoi : le serveur met à jour la ligne, pas de doublon ; un envoi plus ancien du même repas encore en file est remplacé.
- Les chiffres du jour restent ceux du serveur (pas de recalcul local, iso Telegram) : ils suivent 1 à 3 s après.
- Suivi par entrée de file (`suivi`, en mémoire, ignoré par JSON ; `suivreItem`) : `attente` (réseau, 429, 5xx) → « Repas gardé, il sera enregistré dès que possible » ; `ko` (refus applicatif) → message rouge « Non enregistré : … » et bouton Enregistrer de retour ; si un autre repas a pris sa place, il revient en brouillon ; hors d'Ajouter, une fenêtre prévient (« Voir »).
- `rejouerPending` retire les entrées par identité (plus de `shift`), pour supporter un ré-enregistrement pendant un envoi.
- Même principe pour le ✓ d'un brouillon (`data-histo-ok`). Rien à changer côté n8n ni Sheets.
- Tests e2e « Enregistrement immédiat (envoi en arrière-plan) » : serveur lent (2,5 s), écriture en file avant envoi, refus sur place et après avoir quitté l'écran, panne puis rejeu sans doublon, refus après passage à un autre repas.

## 68. Jour à jour dès l'enregistrement : totaux provisoires (08/11, appli v115)

- `repasProvisoire(payload)` (appelé par `enregistrer()` et le ✓ d'un brouillon), pour un repas d'aujourd'hui seulement : ajoute la ligne en tête de `S.data.journal` et ses valeurs aux totaux `S.data.aujourdhui` et `parRepas` (`SOMMES_JOUR` : kcal, prot, lip, gluc, fibres, sucres, sodium, satures, sucres_ajoutes ; `repas` + 1). Réenregistrement du même `id` (Modifier) : l'ancienne version est d'abord retirée, rien n'est compté deux fois.
- Simples sommes, donc mêmes chiffres que le serveur. Les indicateurs calculés côté serveur (qualité, purines, alcool, écart) ne changent qu'au rechargement qui suit l'envoi (`rejouerPending` → `rafraichir`), qui remplace tout le provisoire. Rien n'est écrit dans le cache `S.cache`.
- Refus du serveur : `annulerProvisoire()` recharge les données du serveur (le provisoire disparaît).
- Tests e2e dans « Enregistrement immédiat » : totaux, repas et journal mis à jour sans attendre, total affiché sur Jour, pas de double compte en réenregistrant, chiffres du serveur à la place du provisoire.

## 69. Plancher de la cible : 25 % sous le métabolisme au lieu de 10 % (10/11, appli v116, workflow v68)

- `PLANCHER_MB` passe de 0,9 à 0,75 dans l'appli : `ciblePrevue()` (aperçu de Réglages › Objectif). Le texte « plus de N % sous ton métabolisme » se déduit de la constante.
- Workflow v68 (v67 archivé) : `Math.round(mb*0.9)` devient `Math.round(mb*0.75)` dans les 19 calculs (`cibleDyn` des 15 nœuds, Build Params API, Build Invite API, Tableau Coach API/TG) et dans `n8n/lib_calculs_n8n.js` ; commentaire « au plus 25 % sous le métabolisme ». `OBJECTIF_PAS*0.9` et la tolérance « à 10 % près » de la stabilisation n'ont rien à voir et restent.
- Publier l'appli et réimporter le workflow ensemble : sinon l'aperçu des Réglages et la vraie cible divergent (appli et Telegram iso rompus).
- Test n8n `t_plancher.js` : MB 1 900, besoins 2 280, écart −1 000 → cible 1 425 ; profil MB 2 093 : −1 000 appliqué en entier (1 721), −1 500 refusé (sèche bornée à −1 000).
- Tests e2e : Réglages › Objectif (écart −600 : cible 1 680 sans plafonnement ; écart −1 000 : cible 1 425, plancher à 25 %).

## 70. Code-barres : retour de la vidéo en direct, photo en secours (13/11, appli v117)

- Samuel préfère le scan en continu (cadre et ligne de visée) à la photo de la v113, quitte à revoir la demande d'accès d'iOS (une fois par lancement environ, bug WebKit 215884).
- « Code-barres » (`#sc-ouvre` → `ouvrirScan` → `demarrerVideo`) : `getUserMedia` appelé dans le toucher, puis `BrowserMultiFormatReader.decodeFromStream(flux, video, cb)` (ZXing 0.2.1). Cadre, ligne, panier inchangés.
- Écran noir de la v112 corrigé à la source : l'écran du scan vit dans `#scan-hote`, hors de `#racine`, construit une fois par `rendreScan()` puis seulement mis à jour (`rendre()` appelle `rendreScan()` et ne détruit plus la vidéo). Chaque démarrage porte un numéro (`scanGen`, `arreterVideo()`) : un flux arrivé après fermeture ou relance est éteint, plus de `scanControls` fantôme qui bloquait tout redémarrage.
- Garde-fou : image absente 3 s après le démarrage → relance de la lecture, puis 3 s plus tard message « La caméra reste noire » avec « Relancer la caméra » et la photo.
- Secours photo (`#scan-photo`, discret pendant la vidéo, mis en avant si la caméra est refusée ou indisponible) : coupe la vidéo, ouvre l'appareil photo d'iOS, lecture de la photo comme en v113 (`SC.via='photo'`).
- Quitter l'appli pendant le scan vidéo : caméra éteinte, panier gardé, bouton « Reprendre le scan ». En mode photo, rien n'est fermé.
- Tests e2e « Scan code-barres (vidéo en direct, photo en secours) » : caméra simulée (flux d'un canvas affichant un EAN-13), lecture en direct, `rendre()` sans détruire la vidéo, sortie et reprise, fermeture pendant la demande d'accès puis réouverture, refus puis photo.

## 71. Nouveau jour affiché tout de suite, décalage horaire (25/11, appli v118)

- Constat : au réveil, l'appli affichait les données gardées de la veille (repas, 3 127 kcal) sous « AUJ. » pendant les secondes de l'action `data`.
- `basculerJourLocal(d)` : si `aujourdhui.date` est antérieure au jour du téléphone, les totaux d'hier passent dans `d.jours` (s'ils n'y sont pas, avec la cible) et `aujourdhui` repart de zéro (`date` du jour, sommes à 0, `parRepas` vide). Appelée au démarrage sur le cache, au retour dans l'appli et au passage de minuit, avant `rafraichir()`. `reference.date` n'est pas modifiée : `jourChange()` force toujours le rechargement, et les chiffres du serveur remplacent tout.
- Décalage horaire (séjour au Cap-Vert) : le serveur calcule « aujourd'hui » à l'heure de Paris et peut être en avance d'un jour. `jourChange()` et le bandeau « Ce relevé date du » ne réagissent plus qu'à des données plus anciennes (`<` au lieu de `!==`) : plus de bandeau trompeur ni de rechargement chaque minute.
- Tests e2e « Nouveau jour (réveil le matin, décalage horaire) » : serveur lent (2,5 s), zéro immédiat sans les repas d'hier, hier dans la semaine, chiffres du serveur ensuite, serveur en avance sans bandeau ni appels en boucle.

## 72. Retrait du bloc « Qualité des produits scannés » (08/12, appli v119)

- Demande de Samuel : il scanne très rarement, le bloc (Progrès › Calories, répartition des Nutri-Scores des produits scannés consommés) n'apportait rien et alarmait sur un seul produit.
- `blocNutriscore()` et son appel dans l'onglet Calories supprimés. `nrManque` / `nrCharger` restent (utilisés par la note des repas, l'alcool et le Journal). Les Nutri-Scores des produits restent enregistrés avec les aliments (`ns`).
- Tests e2e : l'onglet Calories n'affiche plus le bloc ; l'ancien test de calcul du bloc est remplacé.

## 73. Note de l'IA pour les repas composés, rattrapage des anciens (08/12, appli v120)

- Constat : un repas composé à la main (Composer, Refaire d'un repas sans note, préférés : `ia` = `manuel`) n'avait pas de note A à E, faute d'analyse IA. La « Note des repas » ne portait que sur les repas analysés, d'où une moyenne partielle.
- File `suivi.anoter` (localStorage, `aNoter`, `lireANoter`) : chaque repas `manuel` sans note avec identifiant et aliments (`sansNoteIA`) y entre à l'enregistrement (`enregistrer()`, ✓ d'un brouillon). Rattrapage unique (`rattraperNotes`, drapeau `suivi.anoter.rattrapage`) : action `journal` sur tout l'historique, anciens repas composés sans note mis en file, les plus récents d'abord. Lignes anciennes sans identifiant ou sans aliments : ignorées (pas de mise à jour possible sans doublon).
- `noterRepas()` (démarrage + 5 s, retour dans l'appli + 3 s, toutes les minutes) : pour chaque repas, action `repas` avec la liste des aliments, quantités et valeurs (`texteANoter`), IA gratuites seulement (`PIA_PRE.gratuits`). On ne garde que `evaluation` et la lettre ; la ligne est recalculée depuis ses aliments (`resultatDepuis`) et réenregistrée par `enregistrer` sous le même `id` et la même date : aliments, quantités, calories inchangés, `ia` reste `manuel`. Un repas toutes les 20 s (`NOTE_PAS`, 8 s en v120-v122), appli ouverte seulement ; erreur IA : pause de 10 min, abandon après 3 échecs.
- Garde-fous : repas encore dans la file d'envoi → attendu ; modifié pendant l'analyse → pas de note ; refusé par le serveur ou supprimé (bouton ✕ du Journal) → retiré de la file ; absent de la période chargée après un rechargement → considéré supprimé, jamais recréé.
- Note des repas (Progrès › Qualité) : mention « L'IA note tes repas composés à la main : encore N repas » tant que la file n'est pas vide (`noteEnAttenteHtml`). Les analyses comptent dans les statistiques d'usage de l'IA (feuille Analyses), comme toute analyse.
- Aucun changement côté n8n ni Sheets. En test automatisé (`navigator.webdriver`), la notation ne tourne que si le test l'active (`window.__noteTest`).
- Tests e2e « Note de l IA pour les repas composés (et rattrapage des anciens) ».

## 74. Note IA des repas composés : correctif (08/12, appli v121)

- Constat en v120 : aucune note après passage en v120. Cause probable : le rattrapage demandait tout l'historique en un seul appel `journal` avant de noter quoi que ce soit ; un délai dépassé mettait la notation en pause 10 min, sans rien afficher.
- `enfilerLignes(S.data.journal)` à chaque passage : les repas déjà chargés (dont ceux du jour) sont notés tout de suite. Rattrapage semaine par semaine (`rattraperSemaine`, curseur `suivi.anoter.semaine`, fin `suivi.anoter.fini`), en remontant depuis la semaine de `journal_depuis` jusqu'au premier jour suivi, une semaine quand la file est vide.
- État visible (`suivi.anoter.etat`, `noteEtat`) : en haut du Journal et dans « Note de tes repas », « encore N repas » et, en cas d'échec, l'heure et le motif (lecture de l'historique, IA indisponible, pas de note rendue, enregistrement impossible) avec « Réessayer » (lève la pause). Toute erreur IA met en pause 10 min ; 3 échecs sur un repas → abandonné.
- Repas tout juste saisi absent des données (pas encore rechargées) : attendu, jamais pris pour un supprimé.
- Tests e2e : historique illisible mais repas du jour noté, échec affiché avec « Réessayer », une semaine par appel, nouveau repas enregistré puis noté.

## 75. Note IA : demande alignée sur une analyse normale, une panne n'abandonne plus un repas (08/12, appli v122)

- Constat sur le téléphone (v121) : 16 repas en file, action `repas` sans réponse du workflow (« Le serveur n'a pas répondu correctement », corps vide : le workflow s'arrête avant `Respond`). Cause côté n8n à identifier (exécution en erreur).
- Cause trouvée : une analyse normale tapée fonctionne (Flash-Lite, note A) ; la demande de note ajoutait au texte les valeurs calculées (« Quantités pesées et valeurs déjà calculées : 257 kcal… »), l'IA ne répondait plus au format attendu et le workflow s'arrêtait. `texteANoter` envoie désormais exactement ce qu'une analyse tapée enverrait : les aliments et leurs quantités. IA gratuites seulement (le plafond Claude n'est pas entamé par le rattrapage).
- Une panne de l'IA ou du serveur ne compte plus comme un échec du repas : simple pause de 10 min, le repas reste en file. Seule une réponse sans note (`echec(..., true)`) compte, abandon au 3e.

## 76. Note des repas : légende complète, notation espacée (08/12, appli v123)

- Barre de répartition (`blocNotesRepas`) : lettre et pourcentage dès 11 % comme avant, lettre seule de 5 à 11 % (le C à 9 % de Samuel était muet), puis une légende `.nr-leg` sous la barre avec chaque note présente et sa part.
- Notation IA des repas composés : 20 s entre deux repas au lieu de 8 (`NOTE_PAS`), des « Connexion au serveur impossible » apparaissaient en rafale. `window.__notePas` raccourcit l'attente dans les tests.

## 77. Note IA : Haiku pour le rattrapage, file jamais bloquée (08/12, appli v124)

- Rattrapage (repas déjà présents, sans `q`) : ordre `PIA_PRE.claude` (Claude Haiku d'abord, ~0,01 € le repas, plafond Claude du jour appliqué par le serveur, gratuites en secours ; jamais Sonnet), à la demande de Samuel pour finir vite. Nouveaux repas composés (`q`) : `PIA_PRE.gratuits`.
- Échec sur un repas (panne, réponse vide du workflow, pas de note) : il passe en fin de file, les suivants passent ; abandon après 5 tentatives, identifiant gardé dans `suivi.anoter.abandon` (500 au plus) pour ne jamais être remis en file par `enfilerLignes`.

## 78. Note IA : rattrapage au rythme du quota Google Sheets (08/12, appli v125)

- Cause des échecs (exécutions n8n de 11h44, capture de Samuel) : nœud « Read Users API », « The service is receiving too many requests from you », quota de lectures Google Sheets (~60/min). Chaque appel au workflow lit plusieurs feuilles ; le rattrapage enchaînait les lectures de semaines sans pause quand la file était vide.
- `noterRepas` attend `NOTE_PAS` (20 s) après chaque semaine lue, comme après chaque repas noté. Test e2e : pause entre deux semaines lues (horodatage des appels du webhook simulé).

## 79. Note IA : rattrapage retiré, nouveaux repas composés et scannés seulement (08/12, appli v126)

- Rattrapage terminé chez Samuel ; à sa demande, il est retiré : plus de lecture de l'historique (`rattraperSemaine`), plus de mise en file des repas chargés (`enfilerLignes`), plus de Claude Haiku. Seuls les repas composés à la main enregistrés à partir de maintenant (`aNoter` à l'enregistrement) sont notés, par les IA gratuites, un toutes les 20 s.
- Mention en haut du Journal et dans « Note de tes repas » seulement si un repas attend sa note ou si le dernier essai a échoué (avec « Réessayer »). Échec : fin de file, pause de 10 min, abandon après 5 tentatives ; supprimé ou refusé : retiré de la file.
- Repas scannés (`ia` = `code-barres`) : notés aussi par l'IA à l'enregistrement s'ils n'ont pas d'avis (`evaluation`), même quand ils portent le Nutri-Score d'un produit seul ; la ligne garde `ia` = `code-barres`, le Nutri-Score officiel reste dans chaque aliment (`ns`). `estScan` n'écarte plus des statistiques que les scans sans avis de l'IA.
- Clés localStorage obsolètes laissées sans effet : `suivi.anoter.fini`, `suivi.anoter.semaine`.

## 80. Modifier un repas d'un autre jour : il reste à son jour (08/12, appli v127)

- Piège signalé par Samuel : un repas rouvert depuis le Journal (✎) proposait « Enregistrer · Soir · aujourd'hui » ; le bouton enregistrait à la date du jour, la ligne (même `id`) était déplacée de son jour d'origine vers aujourd'hui.
- `dateEnregistrement()` : jour du repas d'origine (`S.ajout.enregistre.date`) quand on modifie un repas enregistré, sinon aujourd'hui. Le bouton principal l'affiche (« Enregistrer · Soir · sam. 05/12 », « hier ») et l'utilise. « Autre jour » reste disponible.
- Tests e2e « Modifier un repas d un autre jour ».

## 81. Note des repas : historique long lu par tranches (08/12, appli v128)

- Constat (capture de Samuel, période 90 jours) : semaines « – » et « historique incomplet : Période trop longue (62 jours maximum) ». `nrCharger` demandait tout l'historique manquant en un seul appel `journal`, refusé au-delà de 62 jours par le workflow ; les plus vieilles semaines manquaient au calcul (médiane, pourcentages, lettres par semaine).
- `nrCharger` lit par tranches de 8 semaines (`NR_TRANCHE` = 56 jours), saute les tranches déjà chargées, 1,5 s entre deux appels (quota Google Sheets), rafraîchit l'écran à chaque tranche. Le webhook simulé des tests refuse lui aussi plus de 62 jours.

## 82. Ajouter › Menu : lire une carte et enregistrer les plats cochés (10/12, appli v129)

- Demande de Samuel : dans Ajouter, un bouton « Menu » qui fait comme le scan de menu du Coach, puis choisir (ou non) son ou ses plats, qui s'enregistrent. Maquette variante B validée.
- Bouton `#a-menu` (icône livre) en 3e colonne de « Photo du repas » (`.aj-photo.tr`), champ fichier `#a-menu-f` sans `capture` (iOS propose appareil ou photothèque). Même action serveur `menu` que le Coach (aucun changement de workflow), mêmes gardes (profil IA vide : ouvre le choix des IA).
- État `S.ajout.menu = {etat:'envoi'|'ok'|'ko', plats, illisible, note, ia, tri, sel:{}}`, non persisté. `panneauMenuAj()` : panneau « Carte lue · N plats », tris (ordre, kcal, protéines, purines si présentes), rubriques si la carte en a, cases à cocher (`data-mjck`), barre collée en bas du panneau (`position:sticky`, jamais `fixed`) avec le créneau (`quandPref`, partagé avec les préférés : `S.pref.cr`) et « Enregistrer 2 plats · 640 + 420 · 1 060 kcal ».
- Enregistrement `#mj-enreg` : `prendreRepas` avec les aliments des plats cochés (même forme que `platVersRepas`), `resultat.ia` = IA qui a lu le menu, puis `enregistrer(auj())` comme les préférés. Rien de coché : bouton désactivé, « Fermer » referme sans rien écrire.
- Tests e2e « Ajouter › Menu » (14 vérifications) : bouton, erreur de lecture, liste, tri, sélection et total, créneau changé sans perdre la sélection, payload `enregistrer` (2 aliments, 1 060 kcal, IA, créneau), pas de débordement horizontal.

## 83. Coach : photo d'un menu retirée (10/12, appli v130)

- Le scan de menu vit désormais dans Ajouter › Menu (section 82). Retirés du Coach : bloc « Photo d'un menu », champs `#c-photo` / `#c-galerie`, boutons `#c-cam` / `#c-gal` et leurs handlers.
- Conservés : `bulleMenu` et les boutons « + » / tris, pour que les menus déjà dans la conversation restent lisibles. Les tests e2e injectent un menu dans le fil au lieu de passer par la photo.

## 84. Service worker : mise à jour sans attendre le cache HTTP (10/12, appli v131)

- Constat de Samuel : v130 poussée, l'iPhone restait en v129 malgré plusieurs actualisations. GitHub Pages sert `index.html` avec `Cache-Control: max-age=600` : pendant 10 min, l'installation du nouveau service worker (`addAll`) et la navigation (`fetch(req)`) pouvaient reprendre l'ancien `index.html` du cache HTTP de Safari, et la nouvelle version mettait l'ancienne appli dans son cache.
- `sw.js` : installation en `cache: 'reload'` (toujours le serveur), navigation en `fetch(req.url, {cache: 'no-cache'})` (revalidée à chaque ouverture, 304 si rien n'a changé). Le script `sw.js` lui-même est déjà contrôlé hors cache HTTP par le navigateur.
- Test e2e « service worker : index.html jamais pris dans le cache HTTP ».

## 85. Note IA : les plats lus sur un menu sont notés aussi (10/12, appli v132)

- Constat de Samuel (capture du Journal) : « SPAGHETTI ALFREDO (1 portion (menu)) » sans lettre. La lecture de menu ne renvoie pas d'avis (`evaluation`) et `sansNoteIA` ne retenait que les repas `manuel` et `code-barres`.
- `sansNoteIA` : un repas dont un aliment a la quantité « … (menu) » (Ajouter › Menu ou « + » du Coach) et sans lettre est mis en file à l'enregistrement et noté par les IA gratuites comme les repas composés. Les kcal et macros du menu ne changent pas, seule la lettre s'ajoute ; `ia` reste celle qui a lu la carte.
- Pas de rattrapage (règle de la section 79) : un plat de menu déjà enregistré se note en le rouvrant (✎) puis Enregistrer.
- Tests e2e : plats du menu mis en file ; plat de menu déjà noté ou repas hors menu non remis en file.

## 86. Ajouter › Menu : note A à E par plat (10/12, appli v133, workflow v69)

- Demande de Samuel : voir la note (lettre A à E) de chaque plat dès la lecture de la carte.
- Appli : `lettrePlat(p)` lit `p.lettre` (A à E, sinon rien). Pastille colorée (`EV_COUL`) devant le nom du plat, tri « Meilleure note » (plats sans note en dernier) quand au moins un plat est noté. Un seul plat coché et noté : sa lettre devient la note du repas (`evaluation.lettre`, `nutriscore`), pas de passage par la file de notation. Plusieurs plats : l'IA note le repas entier en tâche de fond (section 85).
- Sans `lettre` dans la réponse (workflow avant v69) : rien ne s'affiche, comportement inchangé.
- Workflow v69 (fait le 10/12 depuis une session cloud, par l'API n8n, sans passer par le PC) : le prompt de menu de `Build Vision API` demande `lettre` par plat, avec le barème de `evaluation.lettre` des repas ; `Parse IA API` la garde (A à E en majuscule, sinon vide). Vérifié hors n8n (plat « b » → « B », « Z » → vide, sans lettre → vide), `check_workflow` OK, version publiée et active. Aucun nœud ajouté, mise en page inchangée.
- La copie locale du PC (`n8n/Agent_Nutrition.json`) est désormais en retard : la remplacer par un export du workflow en ligne avant toute autre modification.
- Tests e2e : pastilles, tri par note, plat seul enregistré avec sa lettre.

## 87. Workflow v70 : feuille Users en cache (10/12, fait en ligne par l'API n8n)

- Mesure avant (100 dernières exécutions du webhook, 10/12) : **24 en échec**, toutes sur « The service is receiving too many requests from you » (quota Google Sheets, ~60 lectures/min), surtout sur `Read Users API`, relue à chaque appel de l'appli. Action `data` (rechargement après chaque enregistrement) : 7 lectures Sheets à la suite, 6,3 s en médiane, 14 échecs sur 43. `Read Users API` : 0,6 à 0,9 s en médiane, jusqu'à 5,4 s.
- Nouveaux nœuds : `Webhook API` → `Cache Users API` (Code) → `Users en cache?` (IF sur `_lire`) → sortie vraie : `Read Users API` → `Users API` ; sortie fausse : `Users API` → `Auth API`.
- `Cache Users API` : copie des lignes de Users dans `staticData.usersCache = {t, rows}`, relue au plus toutes les 5 min ; relue tout de suite si le jeton n'est pas dans la copie (nouveau compte, nouveau jeton), pour `photo`, et pour les actions qui écrivent dans Users (`admin`, `compte`, `favoris`, `invite`), avec 20 s sans cache ensuite (`staticData.usersInval`). Une révocation faite hors de l'appli (feuille, bot) peut donc mettre jusqu'à 5 min à s'appliquer.
- `Users API` : rend la copie ou les lignes lues (et met la copie à jour). `Read Users API` passe en `continueRegularOutput` : si Sheets refuse, la dernière copie de moins de 6 h est reprise ; sans copie, erreur comme avant.
- `Build Photo API`, `Build Invite API`, `Build Admin API`, `Build Compte API` lisent `$('Users API')` au lieu de `$('Read Users API')`.
- Limite connue : `staticData` est enregistré en entier à la fin de chaque exécution ; une mise à jour de la copie peut, rarement, écraser un compteur (`claudeMois`) modifié en même temps par une autre exécution.
- Test hors n8n : `node tests/n8n_cache_users.cjs` (12 vérifications ; lit `n8n/Agent_Nutrition.json`).

## 88. Workflow v71 : bot Telegram, rappels et bilan du lundi retirés (10/12, fait en ligne par l'API n8n)

- Demande de Samuel : abandonner Telegram et Google Sheets. Première étape : tout ce qui ne servait qu'au bot.
- Retirés (205 nœuds) : `Telegram Trigger` et tout ce qui n'est atteint que par lui, `Planif Rappels`, `Planif Bilan Hebdo`. Vérifié avant : aucun nœud gardé ne référence un nœud retiré (`$('…')`, `$node[…]`, `lire('…')`).
- Gardés pour l'instant (dépendent encore de Telegram) : photos de progression (`Photo Send API`, `Photo File API`, `Photo Suppr Archive`), sauvegarde du dimanche (`Send Sauvegarde`), notifications admin (`Notif Admin I`, `Notif Admin R`), workflow d'alertes « Agent Nutrition Alertes ».
- Restant : 220 nœuds (avec les couloirs de mise en page), 53 nœuds Google Sheets. Webhook contrôlé après publication (jeton bidon : 401 « Jeton invalide »).
- `tools/layout.py` tolère un groupe vide (plus de groupe Telegram).
- Suite prévue : photos hors Telegram (stockage à décider, voir le récapitulatif de la session), alertes et sauvegarde dans l'appli (panneau admin, téléchargement), puis migration de toutes les feuilles vers les Data Tables de n8n et abandon de Google Sheets.

## 89. Workflow v72 : photos de progression sur le disque du VPS (10/12, fait en ligne par l'API n8n)

- Les photos ne passent plus par Telegram. Fichiers à plat dans `/home/node/.n8n-files` (volume Docker `n8n_files`, voir CLAUDE.md « Déploiement ») : `photo_<uid>_<date>_<type>_<16 hex>.jpg`. Le nœud « Read/Write Files from Disk » ne crée pas de sous-dossier, d'où les noms à plat ; il ne sait pas supprimer : une photo supprimée est écrasée par un contenu vide (`Photo Vide API` → `Photo Efface API`).
- Mesures.fichier vaut `vps:<nom du fichier>`. L'ancien format Telegram (`file_id#chat:msg`) reste lu par la branche de secours (`Photo File API`, `Photo Suppr Archive`), à retirer avec les derniers nœuds Telegram.
- Nœuds : `Photo Send API` remplacé par `Photo Ecrit API` (sortie d'erreur → `Respond Photo KO`) ; lecture : `Build Photo Get` (nom assaini, autre compte refusé) → `Photo VPS?` → `Photo Lit API` → `Photo B64 API` ; suppression : `Archive VPS?` → `Photo Vide API` → `Photo Efface API` → `Reponse Photo Gerer`.
- Migration faite le 10/12 par un workflow temporaire (supprimé ensuite) : les 12 photos existantes copiées depuis Telegram, les 12 lignes de Mesures passées en `vps:`, relecture des 12 fichiers (JPEG de 151 à 194 Ko).
- 225 nœuds. Test hors n8n : `node tests/n8n_photos_vps.cjs` (15 vérifications ; lit `n8n/Agent_Nutrition.json`).

## 90. Alertes et sauvegarde dans l'appli, plus aucun Telegram (10/12, appli v134, workflow v73)

- v135 : pastille du bouton « Fermer » des Réglages décalée à droite du texte (elle mordait sur le « r »).

- Demande de Samuel : abandonner Telegram ; alertes « dans l'appli seulement », sauvegarde « téléchargement depuis l'appli ».
- Workflow « Agent Nutrition Alertes » : `Error Trigger` → `Lit Alertes E` → `Format Alerte` → `Ecrit Alertes E`. L'erreur est ajoutée à `/home/node/.n8n-files/alertes.json` (50 dernières, une par nœud et message toutes les 30 min). Code du nœud : `tools/alertes_n8n.js` (source de vérité, recopié tel quel). Plus de lecture de Users ni de Telegram.
- Workflow principal v73 : `Notif Admin I` / `Notif Admin R` deviennent des nœuds Code qui rangent la notification (inscription, reconnexion) dans `staticData.notifsAdmin` (50 dernières).
- Action `admin` : `Lit Fichier A` (lecture, une fois, erreur tolérée) entre `Read Invitations A` et `Build Admin API` ; lit `alertes.json`, ou `sauvegarde_derniere.json` si `op = sauvegarde`. Toute réponse admin porte `alertes` (erreurs et notifications, 30 plus récentes) et `alertes_vu` ; `op = vu` retient l'heure de lecture (`staticData.alertesVu`) ; `op = sauvegarde` renvoie `{ok, sauvegarde: <texte JSON>}`.
- Sauvegarde : `Planif Sauvegarde` chaque nuit à 3h17 (au lieu du dimanche) ; `Build Sauvegarde` → `Ecrit Sauvegarde` écrit `sauvegarde_derniere.json` et, le dimanche, `sauvegarde_s0` à `s7` (8 semaines tournantes ; le nœud fichier ne sait pas effacer). Jetons retirés, photos non comprises. Première sauvegarde faite le 10/12 (Users 2, Journal 758, Poids 55, Params 38, Activite 78, Mesures 17).
- Photos : secours Telegram retiré (`Photo File API`, `Photo Suppr Archive`), toutes les photos étant sur le VPS (section 89). Le workflow n'a plus aucun nœud Telegram (224 nœuds) ; le credential Telegram n'est plus utilisé.
- Appli v134 : `sonderAlertes()` (une fois par session, administrateur seulement, après `rafraichir()`) lit la liste ; `majAlertes()` pose la pastille rouge `.pt-al` sur Réglages et sur l'onglet Inviter tant qu'il y a des alertes non lues. Onglet Inviter : bloc Alertes (5 dernières, « Voir les N alertes », « Tout marquer comme lu ») et bloc Sauvegarde (« Télécharger la dernière sauvegarde » puis « Enregistrer … » qui ouvre la feuille de partage d'iOS dans le geste, sinon téléchargement).
- Vérifié en vrai par un workflow temporaire (supprimé) : erreur volontaire → alerte écrite dans `alertes.json` (elle apparaît dans la liste : « Test d alerte (verification v73, a ignorer) ») ; sauvegarde lancée à la main → fichier écrit.
- Tests : `node tests/n8n_alertes.cjs` (18 vérifications), `tests/n8n_photos_vps.cjs` mis à jour, e2e (pastilles, liste, lu, sauvegarde, invité sans lecture).

## 91. Suppression immédiate dans le Journal, notation sans attente (11/12, appli v136)

- Mesure (10/12) : `suppr` prend environ 3 s côté serveur (relecture du Journal entier 1,5 s, effacement de la ligne 1,2 s) et l'appli attendait en plus le rechargement complet (`data`, 6 à 9 s ce soir-là) avant de réafficher.
- Appli : le repas supprimé quitte l'écran tout de suite (`S.data.journal`), la suppression part ensuite. En cas d'échec, le Journal est relu (ou la ligne remise si la relecture échoue aussi) et l'erreur affichée.
- Note de l'IA des repas composés : `rafraichir()` lance `noterRepas()` 300 ms après la relecture des données. Avant, seul le tour d'une minute la lançait (jusqu'à 60 s d'attente en plus des 10 à 20 s de l'IA).
- Côté serveur, le gain viendra de la migration vers les Data Tables (plus de relecture du Journal entier).
- Tests e2e : suppression retirée sans attendre (serveur lent), confirmée après relecture, refus du serveur (le repas revient avec le message), notation lancée au rechargement.

## 92. Plus de « flash » dans Journal et Réglages (11/12, appli v137)

- Signalé par Samuel : un clignotement en arrivant dans Réglages ou le Journal (déjà présent avant v136, plus fréquent depuis).
- Cause : `noterRepas()` réaffichait l'écran à chaque passage (tour d'une minute, et depuis v136 chaque `rafraichir()`), même sans repas à noter ; et comme `S.vue` reste `journal` sous les Réglages, ceux-ci étaient redessinés aussi.
- Correction : réaffichage seulement si une note a été posée ou si la file ou son état ont changé, et jamais pendant les Réglages.
- Test e2e : file vide, `noterRepas()` n'appelle pas `rendre()`.
- v138 : Réglages ne lisent plus les comptes à chaque ouverture, seulement quand l'onglet Inviter est affiché (sinon l'arrivée de la liste redessinait les Réglages). Toucher l'onglet Inviter lance la lecture. Test e2e : pas d'appel `admin` en ouvrant les Réglages sur un autre onglet.

## 93. Google Sheets remplacé par les Data Tables de n8n (11/12, workflow v74, appli v139)

- Demande de Samuel : abandonner complètement Google Sheets (lenteurs, quota de 60 lectures par minute qui faisait échouer des appels).
- 9 tables `nutrition_*` (Users, Journal, Poids, Params, Activite, Mesures, Invitations, Crises, Analyses), toutes les colonnes en texte ; `id` étant réservé, Journal.id devient `id_repas` et Crises.id `id_crise`.
- Migration le 11/12 vers 0h30 : export des 9 feuilles par un workflow temporaire, copie par l'API (`POST /data-tables/{id}/rows`), relecture et comparaison ligne à ligne avec le code de lecture : identique, sauf 239 valeurs de `satures`/`sucres_ajoutes` que Sheets rendait en texte et qui reviennent en nombre (toujours lues par `num()`). Feuille relue juste avant et juste après la bascule : inchangée.
- Workflow v74 (script de conversion, pas de modification à la main) : 32 lectures → « Read … DT » (Data Table, get, tout, tri par identifiant) + « Read … » (Code, `tools/dt_lecture_n8n.js`) qui garde l'ancien nom, si bien qu'aucun des nœuds Code existants n'a changé ; 6 ajouts → insert, 13 « append or update » → upsert sur la même clé, 2 suppressions → deleteRows par identifiant de ligne (`row_number`). Valeurs écrites converties en texte (`''` si vide, JSON si objet). `Locate Del API` rend l'identifiant de ligne au lieu du rang dans la feuille. Options gardées (une seule fois, erreur tolérée), `alwaysOutputData` sur les écritures pour que la réponse parte toujours.
- Vérifié sur le serveur : table de test (upsert deux fois = une ligne, suppression), puis action `data` du compte administrateur identique à la v73 au champ près, 1,7 s au lieu de 6,5 s ; `journal` 1,6 s, `admin` 0,9 s, `photo_get` 1,2 s ; repas de test enregistré, réenregistré, supprimé (0,9 s au lieu de 3,1 s), seconde suppression refusée. Lecture du Journal entier : 48 ms au lieu d'environ 1,5 s.
- La feuille Google reste en l'état (figée au 11/12 0h30), plus lue ni écrite ; Samuel peut la supprimer, ainsi que le credential Google Sheets.
- Appli v139 : message « Trop de requêtes vers le serveur » (plus « Google Sheets »).
- Tests : `node tests/n8n_data_tables.cjs` (17 vérifications) ; les autres tests n8n passent sur la v74.

## 94. Ajouter › Menu : vraie case cochée (12/12, appli v141)

- v140 (autre session) affichait l'emoji ✅ dans la case : plus grand que la case, il débordait et se décalait. Samuel : « un truc pro ».
- `.mj-l input` (apparence native retirée) : case vide 24 px bordée ; cochée, carré vert plein (`--under`) avec une coche blanche dessinée en SVG (image de fond), même taille et même place. `padding:0` obligatoire : la règle générale `input{padding:11px 12px}` gonflait la case à 28 × 26 px.
- Test e2e : case cochée verte avec coche, 24 × 24 px, case non cochée vide.
