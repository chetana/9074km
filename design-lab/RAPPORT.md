# Lys — audit UI/UX et trois directions visuelles (Phase 1)

**Date** : 23 décembre 2026 · **Branche** : `chetana/lys-ui-rework` · **Prod de référence** : `lys.chetana.fr` 1.1.14
**Périmètre** : audit de l'existant + 3 directions en maquettes HTML/CSS statiques. **Aucun fichier runtime Svelte modifié, aucune MR, aucun déploiement.** Tout est dans `design-lab/`.

---

## 1. En bref

- **Audit** : 5 écrans capturés en vrai (chat, horloge, scénarios, histoires, coffre) en 390×844 et 1280×720, dans un serveur local avec bypass d'auth dev ; base et S3 injoignables (mocks Playwright pour les contenus du chat et du coffre). 11 problèmes priorisés, dont 2 bloquants d'accessibilité (contraste sur le ciel, cibles tactiles < 44 px).
- **3 directions** claires et lumineuses, distinctes par le concept et la navigation : **Lettre à deux** (papier, serif, cachet), **Jardin de lumière** (sauge/terracotta/soleil, formes rondes), **Deux ciels** (bleu encre/abricot, double fuseau comme structure).
- **Recommandation n° 1** : **Lettre à deux**, pour sa chaleur, sa lisibilité constante (papier clair de jour comme de nuit) et sa capacité à porter l'identité « correspondance à deux » sans cliché SaaS.
- **Validation** : 12/12 pages/vues sans erreur console, zéro requête réseau, zéro débordement horizontal, zéro cible < 44 px, zéro échec de contraste mesuré, focus visible, interactions testées, `prefers-reduced-motion` respecté ; `motion_probe` du skill better-design : 18/18 passes (normal, desktop et reduced motion).
- **Durée restante estimée pour implémenter la direction choisie** : ~1,5 à 2 jours pour la première tranche verticale (Accueil/chat + Horloge + navigation/dock), ~4,5 à 6 jours au total pour toutes les pages restantes + QA + déploiement.

---

## 2. Audit de l'existant

### Méthode et preuves

- App réelle lancée en local (`vite dev`, port 5174) avec le bypass d'auth DEV-ONLY `E2E_AUTH_USER`, base et S3 pointées sur `127.0.0.1:1` (aucune donnée réelle touchée). Captures : `design-lab/scripts` + `/tmp` (hors dépôt) ; mesures dans `design-lab/evidence/audit-metrics.json` et `design-lab/evidence/audit-riches.json`.
- Pour montrer le chat et le coffre avec du contenu réaliste sans backend, les routes `/api/chat/*` et `/api/coffre/*` ont été interceptées par Playwright (mocks locaux). L'horloge « jour » est une capture à 14:00 (date simulée) pour comparer avec l'état réel de 22:20.
- **Captures avant** (16 PNG + 2 JSON) dans `design-lab/evidence/` :
  `avant-chat-{mobile,desktop}.png`, `avant-chat-rempli-{mobile,desktop}.png`,
  `avant-horloge-{mobile,desktop}.png`, `avant-horloge-jour-{mobile,desktop}.png`,
  `avant-scenarios-{mobile,desktop}.png`, `avant-histoires-{mobile,desktop}.png`,
  `avant-coffre-{mobile,desktop}.png`, `avant-coffre-annees-{mobile,desktop}.png`.
- Calculs de contraste WCAG sur les tokens de `src/app.css` (formule de luminance relative), et tailles/cibles mesurées dans le DOM par Playwright.

### Ce qui fonctionne déjà et qu'on garde

- L'intention douce et chaleureuse, le bilinguisme FR + khmer visible partout (labels du dock, titres, compteurs), les messages groupés par auteur avec traduction repliable, la scène de la maison à Montévrain, le dock à 5 onglets, les cartes papier claires.
- Les contrastes **dans** les surfaces claires sont bons : `--text` #4A3438 sur `--bg` #FFF8F0 = **10,84:1** ; `--text-secondary` #7A6064 = 5,41:1 ; `--accent-deep` #C43A5A = 4,86:1. Le problème vient du fond (ciel) et des tailles, pas des cartes.

### 11 problèmes priorisés

| # | Niveau | Problème factuel | Preuve / mesure | Ce que les directions corrigent |
|---|--------|------------------|-----------------|----------------------------------|
| 1 | **P1** | **Texte posé sur le ciel : contraste insuffisant** | Ciel jour #BFE4F8 : `--text-secondary` 4,25:1, `--muted` 3,72:1, `--accent-deep` 3,82:1 (< 4,5). Ciel nuit #3E3A78/#5B4C8A : `--text` 1,13–1,55:1, `--accent-deep` 1,44–1,97:1 ; crépuscule #995F80 : 1,02–2,34:1. Visible sur l'intro de /scenarios, le libellé d'auteur du chat, la date sous l'horloge. | `avant-scenarios-mobile.png`, `avant-chat-rempli-mobile.png`, `avant-horloge-mobile.png` ; tokens `src/app.css`, fonds `src/lib/Sky.svelte`. | Fond papier/clair constant ou surfaces opaques sous chaque texte ; plus de texte directement sur un ciel animé. |
| 2 | **P1** | **Cibles tactiles sous 44×44 px** | `audit-metrics.json` : chat = 9 cibles < 44 px (avatar 34×34, cloche 24×26, flèches de date 30×30, flashcards 34×40, boutons du composer 42×42) ; horloge = 7 (Modifier 70×30, Ajouter 82×29, éditer/supprimer 34×34) ; onglets Scénarios/Histoires hauts de 36 px. | `audit-metrics.json` (smallTargets), captures mobile. | Toutes les cibles des maquettes mesurées ≥ 44×44 px (0 écart). |
| 3 | **P2** | **Le ciel nocturne assombrit toute l'app** | À 22:20, `Sky.svelte` applique des dégradés nuit #3E3A78 → #5B4C8A derrière tous les écrans ; cartes blanches « collées » sur un fond violet sombre, à l'opposé de « clair et lumineux ». | `avant-horloge-mobile.png` (22:20) vs `avant-horloge-jour-mobile.png` (14:00). | 3 fonds clairs permanents ; la phase nuit est un libellé, pas une ambiance sombre. |
| 4 | **P2** | **Un échec API est affiché comme un état vide** | `fetchMessages` et `listObjects` (`src/lib/api.ts`) rattrapent toute erreur et renvoient `[]` / `{prefixes:[],items:[]}`. Avec un 502 sur `/api/chat/messages`, le chat dit « Pas encore de messages ce jour-là » ; avec un 502 sur `/api/coffre/list`, le coffre dit « Aucune photo pour l'instant 🌸 ». Aucun message d'erreur ni bouton réessayer. | `avant-chat-mobile.png` (4 erreurs 502 dans la console), `avant-coffre-mobile.png` (1 erreur 502). | Maquettes : états vides distincts de l'erreur (non simulée ici) ; recommandation d'ajouter un état erreur + réessayer dans l'app. |
| 5 | **P2** | **Typographie trop petite, labels de dock à 9,6 px** | `--fs-base` = 13 px, `--fs-sm` = 12 px, `--fs-xs` = 11 px ; `.dock-label` = `0.6rem` = 9,6 px en capitales espacées + khmer 13 px ; badge de version 9,6 px en Courier. | `src/app.css` ; docks visibles sur toutes les captures mobile. | Base 16 px, labels 12,5–13 px, khmer ≥ 13,5 px, plus de capitales espacées, version discrète hors dock. |
| 6 | **P2** | **Horloge mobile surchargée, titre sur l'illustration** | Le titre + sous-titre khmer sont dans une pastille translucide qui recouvre presque la moitié de la scène ; le titre passe sur 2–3 lignes à 390 px. En dessous se succèdent heure, 2 compteurs, Phnom Penh et dates à fêter : 5 blocs concurrents. | `avant-horloge-mobile.png`. | Titre hors illustration ; hiérarchie : maison → heure → compteurs → dates ; un seul bloc « compteurs » sur D2/D3. |
| 7 | **P2** | **Impression générique / vieillie : emojis structurels, grosses cartes pastel uniformes** | Emojis utilisés comme icônes : 📅 (bouton aujourd'hui du coffre), 🌸 (vide du coffre), 💬 (vide du chat), 👤 (avatar), 🪷 (auth) ; cartes blanches 26 px de rayon avec icône pastel dans un carré, répétées à l'identique sur Scénarios et Histoires ; pastille rose « sticker » et ombre rose. | `avant-coffre-annees-mobile.png`, `avant-scenarios-mobile.png`, `avant-chat-mobile.png`, `avant-histoires-mobile.png` ; `src/routes/coffre/components/YearList.svelte:86`, `src/routes/coffre/+page.svelte:303`, `src/routes/chat/+page.svelte:705,742`. | Icônes SVG inline cohérentes uniquement, illustrations et mises en page propres à chaque direction, zéro emoji d'action. |
| 8 | **P2** | **Dock chargé et peu lisible** | 5 onglets avec empilement FR majuscules (9,6 px) + khmer (13 px) + pastille d'icône active + badge `v1.1.14` centré sous le dock ; sur desktop le dock reste une barre de ~448 px collée en bas au milieu d'un écran de 1280 px. L'icône active utilise `--accent` #FF9EB3 (1,85:1 sur le fond crème) même si le libellé actif est `--accent-deep` (4,86:1). | `avant-horloge-desktop.png`, `avant-scenarios-desktop.png`, `src/routes/+layout.svelte` (`.dock-tab.active`, `.dock-label`, `.dock-version`). | 3 anatomies de navigation différentes : rail latéral (D1), barre haute + pilule flottante (D2), capsule basse centrée + barre nette (D3). Version déplacée en pied de rail / mention discrète. |
| 9 | **P2** | **Chat desktop sans colonne de lecture** | La liste des messages s'étire sur toute la largeur (1280 px) : une bulle mesure ~640 px, les bulles « moi » touchent presque le bord droit ; pas de largeur de lecture max, pas de ligne directrice partagée. | `avant-chat-rempli-desktop.png`. | Colonne centrée 720–780 px, bulles ≤ 74 % de la colonne, en-tête aligné sur la colonne. |
| 10 | **P3** | **Contrôles hors périmètre et doublons dans l'en-tête** | Une cloche de notifications push (24×26 px) reste affichée dans le chat (`supportsNotif`) alors que les push sont explicitement exclus ; le coffre affiche « Coffre · ប្រអប់ » puis « Coffre » en sous-titre et un bouton « aujourd'hui » en emoji 📅. | `avant-chat-rempli-mobile.png`, `avant-coffre-annees-mobile.png` ; `src/routes/chat/+page.svelte:708-717`. | Plus de cloche ; en-têtes à un seul titre ; suppression des contrôles en double. |
| 11 | **P3** | **Artefacts visuels et animations ambiantes infinies** | Un disque gris uniforme (lune en nouvelle lune) flotte au milieu du contenu sur /scenarios et /histoires. Animations infinies : étoiles 2,6 s, `twinkle` 3,6 s, `drift` 36 s, `glow-pulse` 3,8 s, `breathe` 6,8/7,9 s, `blink` 7,4/9,1 s, `smoke` 5,6 s dans `MaisonScene`, `here-bob` 1,6 s dans Apprendre, pulses/spins dans le chat. `prefers-reduced-motion` couvert sur Sky, MaisonScene, Horloge, Scénarios, Histoires, FunSwitcher, mais pas dans Apprendre ni sur les loaders du chat. | `avant-scenarios-mobile.png`, `avant-histoires-mobile.png` ; `src/lib/Sky.svelte`, `src/lib/MaisonScene.svelte`, `src/routes/apprendre/+page.svelte:337`, `src/routes/chat/components/ChatBubble.svelte:173,279`, `ChatInput.svelte:132,140,185,191`. | Maquettes : zéro animation en boucle ; mouvement uniquement au changement d'état ; `prefers-reduced-motion` global. |

---

## 3. Les trois directions

Travail guidé par les skills installés :
- **ui-ux-pro-max** : recherche locale `scripts/search.py` depuis le dossier du skill (`--design-system` sur « couple long distance memories journal photo sharing warm » ; domaines `style`, `typography`, `ux`). La base propose « Minimalism » + rose romantique (#BE185D / #FDF2F8) + Varela Round/Nunito Sans : pris comme garde-fou (contraste, cibles 44 px, focus, reduced motion), pas comme recette à copier, car ce serait justement le cliché « app de couple rose ». Recherches `style` ont confirmé la piste papier/e-ink (matière, calme, lecture) ; `ux` a confirmé 44 pt iOS / 48 dp Android, 8 px entre cibles, focus 2 px, reduced motion obligatoire, pas d'emoji comme icône.
- **better-design** : audit des prémisses, concept tiré du produit (objet/lieu : carnet de correspondance, jardin de Montévrain, deux ciels), anti-AI-slop (pas d'eyebrow, pas de capitales espacées, pas de dégradé violet/cyan, pas de halos, pas de grille de cartes identiques), géométrie mesurée, états réels, motion au changement d'état, validation `motion_probe.mjs` + `bench_metrics.mjs`.
- **frontend-design / mobile-app-ui-design** : toutes les maquettes sont construites mobile-first et vérifiées en 390×844 avant 1280×720.

Toutes les maquettes sont **hors-ligne** : aucun CDN, aucune requête réseau, polices khmer embarquées (`assets/fonts/NotoSansKhmer-var.ttf`, `NotoSerifKhmer-var.ttf`). Les textes khmer réutilisent **uniquement des chaînes déjà présentes dans l'app ou dans `design-proposals/chat-redesign/index.html`** (labels de navigation, titres d'horloge, compteurs, messages d'exemple, « Voir en », « Aujourd'hui / Hier », etc.). Aucune nouvelle chaîne khmer n'a été inventée.

### Direction 1 — « Lettre à deux »

> **Concept** : un carnet de correspondance relié, posé sur la table de la cuisine — papier, encre prune, cachet rose, vert postal.

- **Fichiers** : `direction-1-lettre-a-deux/accueil.html`, `horloge.html`, `style.css`, `app.js`.
- **Palette** :
  | Rôle | Token | Valeur | Note |
  |---|---|---|---|
  | Fond papier | `--bg` | `#F7F0E4` | crème papier chaud, constant |
  | Surface | `--paper` | `#FFFDF8` | cartes, bulles |
  | Encre | `--ink` | `#2F2630` | 12,87:1 sur papier |
  | Encre douce | `--ink-soft` | `#5B4D58` | 7,00:1 |
  | Accent cachet | `--rose` | `#A32E4D` | 6,07:1 ; blanc sur rose 6,87:1 |
  | Accent profond | `--rose-deep` | `#84243D` | 8,06:1 |
  | Lavis rose | `--rose-wash` | `#F7DFE4` | bulles « moi », onglet actif |
  | Vert postal | `--sage` | `#3F6650` | 5,74:1 |
  | Or timbre | `--gold` | `#8A5A1E` | 5,20:1 |
  | Focus | `--focus` | `#1F5C86` | outline 3 px |
- **Typographie** : display serif littéraire `Iowan Old Style / Palatino Linotype / URW Bookman / Noto Serif / Georgia` ; texte `Noto Sans / Open Sans` ; khmer `Noto Sans Khmer` (et `Noto Serif Khmer` réservé aux titres). Base 16 px, échelle 13–34 px, chiffres tabular.
- **Anatomie — Accueil/chat** : en-tête papier avec sceau « C », date centrée (flèches 44 px), bouton flashcards à droite (sans cloche). Fil centré 720 px, dateline à filets, groupes par auteur (point vert pour Lys), bulles blanches à gauche / lavis rose à droite, tag de langue, bouton « Voir en FR / ខ្មែរ » 44 px, timbre horaire « 18:42 Paris · 00:42 Phnom Penh ». Composer en pilule bordée 1 px avec 3 icônes 44 px + envoi rose 44 px (désactivé tant que vide).
- **Anatomie — Horloge** : titre + sous-titre khmer hors illustration, pastille de phase à droite. Carte postale : illustration au trait (maison, arbre, deux visages aux fenêtres, cœur), légende « Chet & Lys · Montévrain », timbre crénelé. Heure serif 86/60 px en rose profond, date FR + khmer. Deux compteurs en cartes papier (En France depuis / Ensemble depuis) avec édition inline (date, enregistrer/annuler), bandeau Phnom Penh teinté sauge, liste des dates à fêter avec ajout/édition/suppression. Desktop : grille 1,25fr / 1fr, rail latéral.
- **Navigation** : mobile = onglets de carnet en bas, 5 colonnes, 58 px de haut, actif en lavis rose sans capitales ; desktop ≥ 900 px = rail gauche 236 px en papier, marque « Chet & Lys » en tête, onglets icône + FR + khmer, mention de version discrète en pied.
- **Motion** : « encre » — press 120 ms (échelle 0,96 + remplissage plus profond), chevron de traduction 180 ms, sceau actif qui se pose, toast 180 ms. Aucune animation en boucle. Reduced motion : durées 0,01 ms + remplissages de couleur conservés.
- **Ce qui change concrètement** : plus de ciel sombre derrière le contenu (papier constant → contraste stable à 22:20), base 16 px, toutes cibles ≥ 44 px, hiérarchie titre hors image, nav allégée, bulles à largeur de lecture, textes sur surfaces opaques.
- **Risque / à valider** : l'univers papier/cachet est le plus « éditorial » ; à confirmer que Chetana et Lys le trouvent assez moderne (les formes restent douces, mais moins « bulle » que l'actuel).

### Direction 2 — « Jardin de lumière »

> **Concept** : la maison ouverte sur le jardin de Montévrain, traversée par le soleil — vert sauge, terre cuite, soleil beurre, formes rondes.

- **Fichiers** : `direction-2-jardin-de-lumiere/accueil.html`, `horloge.html`, `style.css`, `app.js`.
- **Palette** :
  | Rôle | Token | Valeur | Note |
  |---|---|---|---|
  | Fond brume | `--bg` | `#F4F8EF` | vert-blanc frais |
  | Surface | `--surface` | `#FFFFFF` | cartes |
  | Encre | `--ink` | `#22352B` | 12,11:1 sur fond |
  | Encre douce | `--ink-soft` | `#4A6355` | 6,09:1 |
  | Feuille | `--leaf` | `#2E6A4E` | 5,94:1 ; blanc sur feuille 6,39:1 |
  | Feuille profonde | `--leaf-deep` | `#23533D` | 7,5:1 |
  | Terre cuite | `--terra` | `#A54323` | 5,70:1 |
  | Soleil | `--sun` / `--sun-wash` | `#FFE08A` / `#FFF3D6` | texte `--sun-ink` #6B5A12 6,15:1 |
  | Focus | `--focus` | `#1F5C86` | outline 3 px |
- **Typographie** : titres sans géométrique ronde `URW Gothic / Cantarell / Noto Sans` (graisses 700, interlettrage serré) ; texte `Noto Sans / Open Sans` ; khmer `Noto Sans Khmer`. Base 16 px, titres 29/38 px.
- **Anatomie — Accueil/chat** : mêmes fonctions que D1 mais grammaire ronde : sceau sauge, pilule dateline en lavis feuille, auteur avec monogramme « L » terracotta, bulles blanches 24 px / bulles « moi » en lavis feuille, tags soleils/terre cuite, composer pilule 28 px avec envoi feuille qui s'auréole de soleil au survol. Bandeau deux fuseaux non repris ici (réservé à D3).
- **Anatomie — Horloge** : grande illustration de jardin sans contours lourds (soleil, maison terracotta, fenêtres-jardinières, pas, fleurs), légende « Notre jardin à Montévrain », plaque d'heure blanche qui chevauche le bas de l'image, compteurs regroupés dans **un seul panneau** à deux colonnes séparées par un filet, carte Phnom Penh en dégradé soleil pâle, dates à fêter. Desktop : grille 1,18fr / 1fr, barre haute.
- **Navigation** : mobile = pilule flottante en bas avec marge, 26 px de rayon, actif en lavis feuille ; desktop = barre haute pleine largeur (marque à gauche, 5 onglets centrés en pilules, version à droite).
- **Motion** : ressort doux — press 140 ms avec `cubic-bezier(0.34, 1.4, 0.64, 1)` (échelle 0,94), chevron 200 ms, toast qui remonte, boucle d'auréole au survol de l'envoi. Aucune animation en boucle. Reduced motion : couleurs seules.
- **Ce qui change concrètement** : palette verte/terracotta/solaire à la place du rose sticker, compteurs réunis en un panneau, illustration plus douce et lumineuse, titre hors image, barre haute sur desktop.
- **Risque / à valider** : la barre haute desktop demande de réapprendre où se trouve la navigation (changement plus net que D1/D3) ; le vert sauge peut sembler moins « couple » que le rose si Lys y tient.

### Direction 3 — « Deux ciels »

> **Concept** : une fenêtre claire sur les deux fuseaux — bleu encre pour Montévrain, abricot pour Phnom Penh, sans bruit visuel.

- **Fichiers** : `direction-3-deux-ciels/accueil.html`, `horloge.html`, `style.css`, `app.js`.
- **Palette** :
  | Rôle | Token | Valeur | Note |
  |---|---|---|---|
  | Fond Canvas | `--canvas` | `#F6FAFC` | blanc ciel très pâle |
  | Surface | `--surface` | `#FFFFFF` | |
  | Encre | `--ink` | `#182A40` | 13,85:1 |
  | Encre douce | `--ink-soft` | `#465B73` | 6,66:1 |
  | Bleu Montévrain | `--blue` / `--blue-deep` | `#1F4E73` / `#163A57` | blanc sur blue 8,3:1 |
  | Ciel lavé | `--sky` | `#E1F0F9` | bulles « moi », bandeau Paris |
  | Abricot PP | `--apricot` | `#FFE7D2` | bandeau Phnom Penh |
  | Terre cuite | `--terra` / `--terra-deep` | `#A84327` / `#8C3320` | 5,72:1 / 7,66:1 |
  | Soleil | `--sun` | `#FFD9A3` | |
  | Focus | `--focus` | `#1F4E73` | outline 3 px |
- **Typographie** : titres et chiffres sans nette `Nimbus Sans / Helvetica Neue / Noto Sans`, très serrée (-0,025 à -0,03 em), chiffres tabular ; texte `Noto Sans` ; khmer `Noto Sans Khmer`. Base 16 px, heure 46 px desktop / 32–48 px mobile.
- **Anatomie — Accueil/chat** : en-tête blanc translucide avec sceau bleu, date centrée, flashcards encadrées. **Bandeau « deux ciels »** : moitié gauche bleu ciel « Montévrain 18:42 », moitié droite abricot « Phnom Penh 00:42 ». Bulles blanches / ciel lavé à coins peu arrondis (14 px, coin parlant 4 px), tags bleu/abricot, toggles de traduction bleus, composer rectangulaire 14 px avec envoi bleu carré 44 px. Fil centré 720 px.
- **Anatomie — Horloge** : illustration horizon coupé en deux (maison au trait bleu + lune pâle à gauche ; palmier, lotus, fleuve et soleil abricot à droite) ; **double horloge côte à côte** dans une carte blanche (Montévrain 22:20:22 / Phnom Penh 04:20 Nuit) ; compteurs dans une carte unique à deux colonnes (chiffres bleu vs terre cuite) ; dates à fêter. Desktop : grille 1,3fr / 1fr, capsule de navigation en bas.
- **Navigation** : mobile = barre nette en bas, indicateur bleu 3 px en haut de l'onglet actif, labels 12,5/13 px ; desktop = capsule flottante centrée en bas (620 px max), onglet actif en lavis ciel. Pas de pastille sticker.
- **Motion** : précise — press 120 ms (échelle 0,95 + remplissage), chevron 160 ms, toast 150 ms, focus 3 px. Aucune animation en boucle. Reduced motion : couleurs seules.
- **Ce qui change concrètement** : le couple de fuseaux devient la structure visuelle (bandeau chat + double horloge + horizon), moins de cartes empilées, palette plus fraîche et contemporaine, hiérarchie très nette.
- **Risque / à valider** : moins « doux rose » que l'actuel ; l'illustration divisée en deux est un parti pris fort à valider par Lys.

### Tableau comparatif

| | 1 · Lettre à deux | 2 · Jardin de lumière | 3 · Deux ciels |
|---|---|---|---|
| **Lead** | matière papier + typographie serif | illustration jardin + formes rondes | structure deux fuseaux + grille nette |
| **Palette** | crème, prune, rose cachet, vert postal | brume, feuille, terre cuite, soleil | blanc ciel, bleu encre, abricot |
| **Nav desktop** | rail latéral 236 px | barre haute + pilules | capsule basse centrée |
| **Nav mobile** | onglets de carnet | pilule flottante | barre nette + indicateur haut |
| **Horloge** | carte postale + heure + 2 cartes | jardin + plaque d'heure + panneau compteurs | horizon coupé + double horloge |
| **Motion** | encre (press 120 ms) | ressort doux (press 140 ms) | précise (press 120 ms) |
| **Force** | chaleur, lisibilité constante, identité | douceur, proximité avec l'existant | originalité produit, clarté |
| **Risque** | moins « moderne » pour certains | barre haute à réapprendre | moins rose/doux |

---

## 4. Recommandation

**Retenir la Direction 1 — « Lettre à deux ».**

1. **Elle garde l'ADN de Lys** : couple, correspondance, maison, douceur — sans reprendre le rose sticker ni les cartes standardisées.
2. **Elle règle le problème n° 1 durablement** : le papier clair ne change pas à 22:20 ; les contrastes mesurés sont ≥ 5,2:1 pour tous les textes, de jour comme de nuit.
3. **Elle est la plus lisible pour le bilinguisme** : le serif porte les titres et dates, le sans porte le corps, le khmer reste en Noto Sans Khmer ≥ 13,5 px, et le dock mobile laisse respirer les deux langues.
4. **Elle tient sur les deux formats** : rail latéral desktop (le contenu n'est plus perdu dans 1280 px) et onglets de carnet mobile (mêmes 5 destinations, cibles 58 px).

À reprendre éventuellement des deux autres : le **bandeau « deux ciels »** de la Direction 3 dans le chat (Paris / Phnom Penh lisibles d'un coup d'œil) et la **douceur des formes** de la Direction 2 pour les boutons. Si Chetana préfère un rendu plus minimal et contemporain, la Direction 3 est l'alternative la plus solide ; la Direction 2 est la plus proche de l'existant.

**Prochaine étape proposée (après choix)** : écrire `DESIGN.md` à partir de la direction retenue (tokens, type, tailles, états), puis implémenter la tranche verticale **navigation + Accueil/chat + Horloge** dans SvelteKit (sans toucher au backend), avec `npm run check`, les tests existants et une capture 390×844 / 1280×720 avant tout déploiement.

**Durée restante estimée** (indicative, 1 développeur, sans refonte backend) :

| Étape | Durée |
|---|---|
| Figer tokens + `DESIGN.md` + composants de base (boutons, tags, focus, motion) | ~0,5 jour |
| Tranche verticale Accueil/chat + Horloge + nav/dock (Svelte, états réels, tests check/e2e) | ~1 à 1,5 jour |
| Autres écrans (Coffre, Apprendre, Scénarios/Histoires, auth/fiancailles) aux mêmes tokens | ~2,5 à 3,5 jours |
| QA mobile 390×844, contrastes, khmer, captures, `deploy.sh` (sur feu vert) | ~0,5 jour |
| **Total** | **~4,5 à 6 jours** |

---

## 5. Fichiers, captures et validation

### Arborescence utile

```
design-lab/
  RAPPORT.md                 ce rapport
  index.html                 hub local cliquable (3 directions + liens)
  comparatif.html            planche comparative (capturée en comparatif.png)
  assets/fonts/              NotoSansKhmer-var.ttf, NotoSerifKhmer-var.ttf (embarqués, hors-ligne)
  direction-1-lettre-a-deux/ accueil.html, horloge.html, style.css, app.js
  direction-2-jardin-de-lumiere/ accueil.html, horloge.html, style.css, app.js
  direction-3-deux-ciels/    accueil.html, horloge.html, style.css, app.js
  captures/                  12 captures + comparatif.png
  evidence/                  16 captures « avant » + audit-metrics.json + audit-riches.json
  scripts/                   validate.mjs, capture.mjs (reproductibles)
  validation/                rapport-validation.md/.json, bench-metrics.json, motion/*.txt
```

### Captures des directions (`design-lab/captures/`, PNG palette optimisés)

- `d1-lettre-a-deux-{accueil,horloge}-{mobile,desktop}.png`
- `d2-jardin-de-lumiere-{accueil,horloge}-{mobile,desktop}.png`
- `d3-deux-ciels-{accueil,horloge}-{mobile,desktop}.png`
- `comparatif.png` — planche des 3 directions avec palettes, typo, nav et captures.

### Validation exécutée

- **`scripts/validate.mjs`** (Chromium headless local, `file://`) : 12 pages/vues — 0 erreur console, 0 requête externe, pas de débordement horizontal, 0 cible interactive < 44 px, 0 échec de contraste sur les textes (seuils 4,5:1 / 3:1 grands textes, fonds opaques calculés), focus visible sur les 6 premiers arrêts clavier, interactions testées (traduction, jour précédent/suivant, envoi d'un message local, toast, édition de date, ajout/suppression/édition de fête), reduced motion (durées 0,01 ms, 0 animation en cours). Détail : `validation/rapport-validation.md`.
- **`motion_probe.mjs`** (better-design) : 18 passages — chaque page en 390×844 normal, 390×844 reduced motion et 1280×720 normal — 0 erreur, 0 avertissement (fichiers dans `validation/motion/`).
- **`bench_metrics.mjs`** (better-design) : aucun drapeau de slop (pas d'eyebrow, pas de capitales espacées, pas de dégradé IA, pas de halo) ; seul `hero-fold` remonte sur les 3 `accueil.html` parce que le chat n'a pas de `h1` (choix de maquette : le titre est la date dans l'en-tête ; les 3 `horloge.html` sont à `flags: none`). Fichier : `validation/bench-metrics.json`.

### Limites assumées

- **Chromium uniquement** (pas Safari/WebKit ni vrai iPhone) : tailles et débordements mesurés en 390×844 et 1280×720, pas en zoom navigateur 150 % ni en paysage.
- **Contrastes** calculés depuis les styles calculés et les fonds opaques ; les textes posés sur les dégradés du bandeau « deux ciels » (D3) et les illustrations ne sont pas échantillonnés au pixel près. Aucun audit WCAG 2.2 AA certifié par outil tiers (axe/Lighthouse non lancés).
- **Mocks uniquement** : les maquettes ne parlent à aucun backend ; les messages et les dates sont des fixtures locales (heure figée à 22:20 / 04:20 pour des captures déterministes). Les états d'erreur et de chargement ne sont pas simulés dans les maquettes (ils sont signalés dans l'audit).
- **Périmètre** : seuls Accueil/chat, Horloge et la navigation sont maquettés ; Coffre, Apprendre, Scénarios/Histoires et auth restent à décliner après validation de la direction. Les boutons d'action non maquettés (emoji, photo, vocal, flashcards, onglets Coffre/Apprendre/Jouer) répondent par un toast honnête « maquette », jamais par une fausse réussite.
- **Khmer** : uniquement des chaînes existantes réutilisées ; toute nouvelle chaîne khmer devra être validée par Lys/Chetana avant implémentation.
- `validate_design.py` (better-design) n'a pas été exécuté : il attend un contrat JSON formel que cette phase de maquettes n'a pas produit ; le contrôle des tokens est fait par `validate.mjs` et la revue visuelle.

---

## 6. Prochaine étape

1. **Choisir la direction** (recommandation : Lettre à deux) en ouvrant `design-lab/index.html` sur mobile et desktop — 5 minutes.
2. Valider les points de copie khmer et les détails d'anatomie (nom du lien, place de la version, bandeau deux fuseaux ou non).
3. Lancer la tranche verticale SvelteKit : `DESIGN.md` + navigation + Accueil/chat + Horloge, puis le reste écran par écran ; déploiement uniquement sur feu vert explicite via `bash deploy.sh`.
