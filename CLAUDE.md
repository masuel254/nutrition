# Agent Nutrition : consignes pour Claude Code

Application personnelle de suivi nutritionnel de Samuel (administrateur) et de quelques invités.
Deux briques qui partagent la même base (Data Tables de n8n depuis le 11/12/2026, Google Sheets abandonné) :

- **PWA** (ce dépôt, publié par GitHub Pages) : `index.html` (un seul fichier, HTML + CSS + JS inline,
  environ 400 Ko), `sw.js` (service worker), `manifest.webmanifest`, icônes.
- **Workflow n8n « Agent Nutrition »** (serveur `https://vps-444b360b.vps.ovh.net`, webhook `nutrition/api`) :
  API de l'appli, IA (Gemini, Groq, Claude, Gemma), Data Tables. Son export JSON vit
  **uniquement en local** dans `n8n/Agent_Nutrition.json` (ignoré par git, voir Sécurité).

Lire avant toute modification :
- `docs/ARCHITECTURE.md` : architecture complète, feuilles, actions, nœuds, historique des choix.
- `docs/WORKFLOW_N8N.md` : comment modifier le workflow sans le casser.
- `docs/TESTS.md` : tous les tests et comment les lancer.
- `docs/FEUILLE_DE_ROUTE.md` : ce qui est fait, ce qui reste.

## Façon de travailler (exigences de Samuel)

- Répondre en **français**, direct, sans flatterie, sans tirets cadratins. Le contredire quand il se trompe.
- **Lire le code réel** avant de proposer quoi que ce soit ; ne jamais réécrire à l'aveugle.
  `index.html` est gros : chercher (Grep) les fonctions concernées puis lire les zones utiles.
- Modifications **ciblées** (Edit) : pas de reformatage, pas de refonte, pas de framework, pas de découpage en modules.
- **« montre maquette »** : produire d'abord une maquette (page HTML statique rendue en capture PNG avec Playwright,
  au format iPhone 390 × 844, thèmes clair et sombre si utile) et attendre son choix.
  **« vas y », « ok », « fais »** : coder directement.
- Chaque nouvelle fonction ou correction a **ses tests e2e** dans `tests/e2e.mjs` (il l'a déjà réclamé :
  « il n'y a pas de e2e »). Côté workflow, un test dans `n8n/tests/`.
- **Vérifier la syntaxe** de tout ce qui est produit (voir Commandes) et faire passer **tous** les tests avant de dire « fini ».
- À chaque livraison de l'appli : **bumper les deux versions** à l'heure de Paris (`node tools/bump_version.mjs`) :
  - `sw.js` : `const VERSION = 'JJ/MM/AAAA à HHhMM';`
  - `index.html` : `const APP_VERSION='JJ/MM/AAAA HHhMM';`
  - `index.html` : `const APP_NUM=N;` (numéro affiché dans Réglages, posé automatiquement à dernier commit + 1).
    Toujours annoncer à Samuel ce numéro (« v94 ») avec la date dans le récapitulatif de livraison.
- **Mettre toujours à jour la section « État » de ce fichier** à chaque livraison (version, nombre de vérifications e2e, dernière section de `docs/ARCHITECTURE.md`), sans demander à Samuel.
- Workflow : toujours repasser la **mise en page automatique** (`tools/layout.py`) avant de livrer le JSON.
- **Workflow n8n : le modifier soi-même en ligne, sans demander** (consigne de Samuel du 10/12/2026), par l'API n8n (voir Déploiement), une fois le code vérifié hors n8n et `node tools/check_workflow.mjs` au vert. Sauvegarder la version d'avant dans le scratchpad, jamais dans git, et contrôler ensuite que la version publiée est la nouvelle et que le workflow est actif. Annoncer le numéro de workflow (« v70 ») dans le récapitulatif.
- Nouveau credential n8n : **demander son ID à Samuel** avant de livrer (jamais de clé dans le JSON).
- **Pousser sur `main` d'emblée, sans demander**, une fois les contrôles et tous les tests au vert (consigne de Samuel du 10/12/2026). Un push sur `main` met l'appli en ligne pour tout le monde : jamais avant que tout soit vert, et jamais de secret (`node tools/verif_secrets.mjs`).
- Fin de tâche : dire en deux ou trois lignes ce qui a changé, les tests passés, et ce que Samuel doit faire
  (pousser, réimporter le workflow dans n8n, ajouter une colonne dans une Data Table...).

## Sécurité (non négociable)

- Le dépôt GitHub est **public**.
- `n8n/Agent_Nutrition.json` contient la **clé API Gemini en clair** (en-tête `x-goog-api-key`) :
  ne jamais le commiter, ne jamais citer ni recopier la clé (dans une réponse, un test, un log, un commit).
- Les clés Groq et Anthropic ne vont **jamais** dans le JSON ni dans le chat : seulement dans les credentials n8n
  (Header Auth). Groq : `Authorization: Bearer …` ; claude_nutrition : nom `x-api-key`, domaine `api.anthropic.com`.
- Données de test **synthétiques** dans tout fichier commité. Les payloads réels (`payload*.json`) restent hors git.
- Avant tout commit : `node tools/verif_secrets.mjs` (lancé aussi automatiquement par les hooks, voir Commandes).

## Avant de travailler sur le PC (obligatoire)

L'appli et le workflow sont aussi modifiés depuis des sessions cloud (sur `main` et directement dans n8n).
Au début de chaque session sur le PC, **avant toute modification** :

1. `git pull` sur `main` : récupère la dernière version de l'appli, des tests et de la doc.
2. `node tools/recup_workflow.mjs` : remplace `n8n/Agent_Nutrition.json` par le workflow **publié dans n8n**
   (l'ancienne copie part dans `n8n/archives/`). Il faut `N8N_API_KEY` dans les variables d'environnement du PC ;
   sinon, dans n8n : workflow « Agent Nutrition » actif › menu … › Download, et enregistrer sous `n8n/Agent_Nutrition.json`.
3. Lire la section « État » ci-dessous et les dernières sections de `docs/ARCHITECTURE.md`.

Ne jamais réimporter dans n8n un JSON du PC qui n'a pas été récupéré ainsi : il écraserait les modifications faites en ligne.

## Commandes

Poste de travail : **Windows 11** (Claude Code passe par Git Bash). Python s'appelle `python` (pas `python3`,
qui ouvre le Microsoft Store). Chemins avec `/` dans les commandes.

```bash
npm install && npx playwright install chromium  # une fois
node tools/bump_version.mjs                     # versions (appli) à l'heure de Paris
node tools/check_html.mjs                       # syntaxe des scripts de index.html et sw.js + versions
node tests/e2e.mjs                              # tests de l'appli (Chromium iPhone, webhook simulé) : doit finir par « Tout est vert. »
node tools/check_workflow.mjs                   # workflow : JSON, connexions, syntaxe des 127 nœuds Code
node n8n/run_tests.mjs                          # tests des nœuds du workflow (hors n8n, HTTP simulés)
python tools/layout.py n8n/Agent_Nutrition.json n8n/Agent_Nutrition.json
                                                # mise en page du workflow
node tools/verif_secrets.mjs                    # aucun secret ni JSON de workflow suivi par git
node tests/n8n_cache_users.cjs                  # test hors n8n du cache Users (lit n8n/Agent_Nutrition.json)
node tools/recup_workflow.mjs                   # workflow publié dans n8n -> n8n/Agent_Nutrition.json (archive l'ancien)
```

Raccourcis : `npm test` (syntaxe + e2e), `npm run test:n8n`, `npm run bump`, `npm run layout`, `npm run secrets`.
Garde-fous déjà en place : hook Claude Code (`.claude/settings.json` → `tools/hook_git_guard.mjs`) qui bloque
`git commit` / `git push` si un secret est détecté, et hook git `pre-commit` (`npm run hooks`, une fois par clone).
Commandes Claude Code du projet : `/livrer` (contrôles + versions + récapitulatif), `/maquette <sujet>`.

## Repères techniques indispensables

- **Rendu** : état global `S`, DOM régénéré par `rendre()`. Menu : Jour, Ajouter, Progrès (vue `courbes` : Poids, Calories, Goutte, Qualité, Corps), Journal, Coach ; Réglages dans l'en-tête.
- **Coquille iOS, ne pas casser** : `html,body{height:100%;overflow:hidden}`, seul `#defile` défile, `nav` en bas
  d'une colonne flex (jamais `position:fixed`), utiliser `hautPage()` / `basPage()`, jamais `window.scrollTo`.
  Les champs de saisie restent en 16 px (sinon zoom iOS). Aucun débordement horizontal.
- **Overlays hors de `#racine`** (`#cam-hote`, `#ph-hote`, `#evo-hote`, `#modale-hote`, `#adm-volet`, `#maj-bandeau`) : jamais reconstruits par `rendre()`.
- **API** : un seul POST vers le webhook avec un champ `action` (`data`, `repas`, `poids`, `params`, `suppr`, `conseil`,
  `enregistrer`, `barcode`, `activite`, `mesure`, `photo`, `photo_get`, `photo_gerer`, `journal`, `admin`, `compte`,
  `rappel`, `crise`, `favoris`, `invite`). Le Switch `Action` du workflow route chaque action vers sa branche.
- **Données : Data Tables de n8n** (plus de Google Sheets depuis le 11/12/2026, workflow v74). Tables `nutrition_users`, `_journal`, `_poids`,
  `_params`, `_invitations`, `_crises`, `_activite`, `_mesures`, `_analyses` ; toutes les colonnes en texte. Params est un journal daté (`date_effet`).
  Chaque lecture = nœud Data Table « Read … DT » + nœud Code « Read … » (code commun `tools/dt_lecture_n8n.js`) qui rend les lignes au format
  Sheets (nombres, `''`, `row_number` = identifiant de ligne, `id_repas`/`id_crise` → `id`, la colonne `id` étant réservée). Écritures en texte,
  upsert sur la clé (Journal `id_repas`, Users `uid`, Mesures/Activite `cle`, Invitations `code`, Crises `id_crise`).
- **Appli et Telegram iso** : mêmes calculs, mêmes chiffres. Le bloc de calcul commun est recopié à l'identique
  dans 15 nœuds Code ; référence : `n8n/lib_calculs_n8n.js`. Toute modification d'un calcul se fait partout.
- **Cible calorique** : cible = max(round(MB × 0,75), besoins + écart). Appli : `PLANCHER_MB=0.75`, `ciblePrevue()`.
  Serveur : 19 calculs (`cibleDyn` × 15, Build Params API, Build Invite API, Tableau Coach API/TG).
- **Répartition par repas** : colonne `repartition` de Params, `matin/midi/en-cas/soir` en %, pilote les tableaux
  « Par repas » de l'appli et de Telegram.
- **Chaîne IA** (profil Défaut) : Gemini Flash → Flash-Lite → Groq → Claude Haiku → Gemma. Sonnet seulement via le
  profil Complexe. Disjoncteur sur Gemini, plafond commun `CLAUDE_MAX_JOUR` = 20 appels Claude par jour.
- **IA payantes par compte** : colonne `ia_payante` (Users, Invitations) : vide/`non`, `haiku`, `oui` (Haiku + Sonnet).
  L'administrateur a tout. Compteur `staticData.claudeMois[AAAA-MM][uid]={a,c,h,s}` ; prix estimés Haiku 0,01 €, Sonnet 0,05 €.
- **Mises à jour** : `controlerMaj()` compare la version servie et affiche `#maj-bandeau` ; le bump de `VERSION`
  dans `sw.js` est ce qui déclenche la mise à jour sur les téléphones.
- Cible matérielle : iPhone récent, iOS 26, PWA installée sur l'écran d'accueil (Safari). Pas de `BarcodeDetector` : ZXing.

## Déploiement

- Appli : pousser `index.html` + `sw.js` sur `main` → GitHub Pages → bascule automatique sur les iPhone
  (aucune réinstallation). Toujours avec les versions bumpées.
- Workflow depuis une session cloud : l'API n8n est joignable (`$N8N_URL`, en-tête `X-N8N-API-KEY: $N8N_API_KEY`, variables de l'environnement cloud, jamais recopiées). Workflow principal actif : id `mrlALQs4SSJxZpr9`. GET, sauvegarde dans le scratchpad (jamais dans git), modification ciblée des nœuds, vérification hors n8n, PUT (name, nodes, connections, settings), puis contrôle que `activeVersionId` = `versionId`.
- Serveur n8n (VPS OVH, Ubuntu, utilisateur `ubuntu`) : conteneur Docker `n8n` lancé par `docker run` (pas de compose),
  réseau `web` (Caddy le joint par son nom), volumes `n8n_data:/home/node/.n8n` (base SQLite, réglages) et, depuis le 10/12/2026,
  `n8n_files:/home/node/.n8n-files` (seul dossier où n8n peut lire et écrire des fichiers : photos, sauvegardes). Réglages dans
  `~/n8n.env`. Toute recréation du conteneur (mise à jour de n8n) doit garder les deux volumes :
  `sudo docker run -d --name n8n --restart unless-stopped --network web --env-file ~/n8n.env -v n8n_data:/home/node/.n8n -v n8n_files:/home/node/.n8n-files <image>`.
  Le nœud Execute Command et le module `fs` des nœuds Code sont désactivés (défaut n8n 2) : passer par le nœud « Read/Write Files from Disk ».
- Workflow : Samuel réimporte `n8n/Agent_Nutrition.json` dans n8n (Import from file, remplace l'existant),
  vérifie les credentials, enregistre et active. Credentials par ID : Groq `XPVXmC8miWlyPE1a`,
  Claude `JoqQ4ay5xIRB9G2C` (Google Sheets `ut38KIHX9AdxsvQy` n'est plus utilisé depuis v74).
- Nouvelle colonne : l'ajouter soi-même à la Data Table par l'API n8n (`POST /api/v1/data-tables/{id}/columns`, type `string`), puis l'ajouter aux nœuds d'écriture concernés.

## État au 10/12/2026
- Appli v139 (`APP_VERSION` 11/12/2026 00h39), e2e 525 vérifications au vert, dernière entrée détaillée : `docs/ARCHITECTURE.md` sections 36 à 93.
- Workflow v74 (256 nœuds, données dans les Data Tables de n8n, plus aucun Google Sheets ni Telegram, photos et sauvegarde sur le disque du VPS, alertes dans Réglages › Inviter, sections 87 à 93), modifié en ligne par l'API n8n le 11/12 : la copie du PC est en retard, la récupérer (`node tools/recup_workflow.mjs`) avant toute modification locale.
- Historique détaillé des versions : `docs/ARCHITECTURE.md` (sections 12 à 25 et tableaux « État » en tête).

## Hors sujet

Ne pas toucher aux fichiers d'autres projets (par exemple le carnet de voyage Madrid).
