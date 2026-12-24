# Implémentation — Direction 2 « Jardin de lumière » (tranche 2)

**Date** : 24 décembre 2026 · **Branche** : `chetana/lys-ui-rework` · **Base** : `2c7ca0b` (prod 1.1.15) · **Pas de push, pas de MR, pas de deploy.**

Pages de la tranche 2 : **Coffre**, **Apprendre**, **Scénarios**, **Histoires**, **état d'erreur du chat/coffre**, plus le **correctif prod du carrousel évènements sur desktop**. La nav D2, l'horloge et le chat de la tranche 1 ne sont pas touchés (hors ajout de l'état d'erreur du chat).

---

## 1. Fichiers modifiés et effets

### Coffre

| Fichier | Changement |
|---|---|
| `src/routes/coffre/+page.svelte` (CRLF) | En-tête D2 : titre unique « Coffre · ប្រអប់ », plus de sous-titre dupliqué ; emojis d'action retirés (🗝️ → icône `LockKeyhole` SVG dans un cercle lavis feuille, 🎞️ → `Film`, 📅 → `CalendarDays`), `aria-label` sur les actions, avatar avec repli monogramme (plus d'image cassée), cibles 44 px, hover/active, styles D2. |
| `src/routes/coffre/components/Breadcrumb.svelte` | À la racine : titre seul, plus de ligne « Coffre » en doublon ; titre 20 px Fredoka ; bouton retour 44 px, hover lavis feuille. |
| `src/routes/coffre/components/ViewToggle.svelte` | Bascule Dates/Évènements D2 : carte blanche bord `--line`, rayon 22, actif lavis feuille, largeur max 860 centrée. |
| `YearList.svelte`, `MonthList.svelte`, `DayList.svelte` | Listes centrées max 900 px ; cartes D2 (bord `--line`, ombre douce, hover teinte feuille) ; états d'erreur `role="alert"` + bouton Réessayer 44 px ; vides sans emoji (🌸/🌱 remplacés par une icône `Sprout`/texte). |
| `DayFiles.svelte` | Barre de sélection : boutons 44 px, suppression avec icône `Trash2` (plus 🗑), contraste `terra-deep`, branche erreur + Réessayer. |
| `FileTile.svelte` | Badge « ajouté par » opaque `var(--text)` sur blanc (contraste AA ; avant texte blanc sur fond translucide). |
| `EventsGrid.svelte` | Champ de recherche à 44 px de haut (la cible mesurait 24 px). |

### Bug prod — carrousel évènements sur desktop (nav haute)

| Fichier | Changement |
|---|---|
| `src/routes/coffre/components/EventCarousel.svelte` | `measure()` lit `.nav-dock` : sur desktop D2 la barre de navigation est **en haut** (`dr.top ≈ 0`), donc `dockTop` devenait négatif et la hauteur de scène était écrasée. Correctif : `dockTop = dr.top > innerHeight / 2 ? dr.top : innerHeight` — la nav mobile (pilule basse) reste une limite basse, la nav haute desktop n'en est plus une. |
| `e2e/carousel-desktop.spec.ts` (nouveau) | 2 tests (desktop 1280×720 et mobile 390×844) sur `/coffre?v=events` vue album : `stageH > 200` (mesuré 280 px desktop, 390 px mobile), cartes > 120 px, scrub dans l'écran, pas de débordement, 0 erreur console, nav desktop en haut / nav mobile en bas. |

### Apprendre

| Fichier | Changement |
|---|---|
| `src/lib/curriculum.ts` | Couleurs de palier assombries pour les badges blancs : A1 `#6B58A6` (5,88:1), A2 `#2E6A4E` (6,39:1), B1 `#A54323` (6,13:1). |
| `src/routes/apprendre/+page.svelte` | `<style>` réécrit D2 : header collant clair, badge XP pilule soleil, carte progression blanche, bandeaux de palier teintés, nœuds 56 px, nœud courant en couleur de palier avec texte blanc (contraste emoji), nœud verrouillé lisible, titres 15 px, sous-titres 13 px, pastille « ici » statique (plus d'animation `here-bob` infinie), fiche leçon D2, bouton Démarrer plein feuille 48 px, cibles 44 px, `prefers-reduced-motion`. |

### Scénarios / Histoires

| Fichier | Changement |
|---|---|
| `src/lib/FunSwitcher.svelte` | Onglets Scénarios/Histoires refaits D2 : pilule blanche, liens **44 px** (avant 36), actif lavis feuille, focus 3 px, reduced motion. |
| `src/routes/scenarios/+page.svelte` | Harmonisation D2 : cartes blanches bord `--line` / ombre douce, palette des teintes assombrie pour le texte, titres 26/30 px, suppression des eyebrows `.fn-kicker`, boutons retour 44 px, scène/choix/feedback D2, boutons primaires pleins feuille 48 px (plus de dégradé), focus `--focus` ; couleurs des étoiles conservées (#F2A54A / #A98E95). |
| `src/routes/histoires/+page.svelte` | Même harmonisation D2 : onglets 44 px, suppression des eyebrows, cartes histoires blanches, lecteur/glossaire D2 (surlignage soleil), boutons 44/48 px (retour, écoute, fermer le glossaire), badge de fin soleil, focus `--focus`. |

### État d'erreur du chat et du coffre

| Fichier | Changement |
|---|---|
| `src/lib/api.ts` (CRLF) | `fetchMessages` et `listObjects` : en cas d'échec, renvoient le cache s'il existe, sinon **propagent l'erreur** (avant : `[]` / coffre vide simulé). Les appelants SWR affichent un état d'erreur réel. |
| `src/routes/chat/+page.svelte` (CRLF) | Branche `swrMessages.error && messages.length === 0` : carte d'erreur blanche bord terre cuite, icône `CloudOff`, « Chargement impossible » / « មិនអាចផ្ទុកបានទេ », bouton **Réessayer** 44 px (`swrMessages.refresh()`). Chaînes khmer reprises de `events-i18n` (aucune nouvelle chaîne inventée). |
| `e2e/error-states.spec.ts` (nouveau) | 4 tests (2 viewports × chat + coffre) : erreur 500 → état d'erreur `role="alert"`, pas de faux message vide, bouton ≥ 44 px, clic → données chargées, erreur disparue, appels réseau incrémentés, 0 débordement. |

### E2E ajustés

| Fichier | Changement |
|---|---|
| `e2e/coffre-measure.spec.ts` | Support `PW_CHROME_PATH` (Chromium local 1248). |
| `e2e/ui-rework.spec.ts` | Mock `/api/version` aligné sur `APP_VERSION` (évite un reload quand la version déployée change). |
| `e2e/fun-516.spec.ts` | Assertion version du dock : visible sur desktop ≥ 900 px, masquée sur la pilule mobile D2 (la version est dans la barre haute desktop). |
| `e2e/coffre-carrousel.spec.ts` | Support `PW_CHROME_PATH` (Chromium local 1248), comme les autres specs coffre. |

Aucun changement de backend, aucune dépendance ajoutée, aucun CDN/police externe, aucune nouvelle chaîne khmer (seulement des chaînes existantes réutilisées).

---

## 2. Vérifications et chiffres

| Vérification | Résultat |
|---|---|
| `npm run check` (svelte-check) | **0 erreur**, 26 warnings (préexistants, 9 fichiers) |
| `npm run test` (vitest) | **56 fichiers passés / 4 ignorés**, **708 tests passés / 33 ignorés** |
| Playwright chromium (`ui-rework`, `maison-555`, `nav-dock`, `error-states`, `carousel-desktop`, `fun-516`) | **44 passés** (37,4 s), 0 échec |
| Playwright iphone-14-pro (`coffre-measure`, `coffre-carrousel`) | **28 passés** (18 + 10), 0 échec |
| `npm run build` (adapter-node) | **OK** |
| Audit navigateur réel 390×844 et 1280×720 (`design-lab/evidence/audit2.json`) | **22 vues / 22** : 0 erreur console, 0 débordement horizontal, 0 cible < 44 px, 0 échec de contraste mesuré |

### Audit navigateur réel — détail

Script `/tmp/opencode/audit2.mjs` (hors dépôt) exécuté contre le serveur dev local 5174 avec `E2E_AUTH_USER` (base/S3 injoignables, routes `/api/**` mockées : messages chat, listes/évènements/cover/note du coffre, progression Apprendre — aucune donnée réelle). Heure figée à 13:00 (23/12/2026) pour des captures déterministes.

- **22 vues** : `chat-error`, `coffre-dates`, `coffre-jour`, `coffre-events` (grille), `coffre-events-album`, `coffre-event-view`, `apprendre`, `scenarios`, `scenarios-play`, `histoires`, `histoires-scene` — chacune en **mobile 390×844** et **desktop 1280×720**.
- **0 erreur console** (hors « Failed to load resource » attendu par le scénario d'erreur chat), **0 débordement du document** (seuls les descendants intentionnellement clippés par le carrousel/overflow hidden sont exclus du scan), **0 cible < 44 px** (exception documentée : le lien inline `.gloss-term` dans un paragraphe d'histoire répond à l'exception WCAG de cible intégrée au texte), **0 échec de contraste** aux seuils AA calculés.
- Carrousel album : `stageH` = **280 px** desktop / **390 px** mobile (seuil de test > 200 px).
- Correctifs de contraste/cibles issus de l'audit : champ recherche 44 px, badge « ajouté par » opaque, nœud courant Apprendre texte blanc, surlignage glossaire D2 soleil.

### Captures après (`design-lab/evidence/after2-*.png`, 22 PNG compressés)

`after2-chat-error-{mobile,desktop}.png`, `after2-coffre-dates-{mobile,desktop}.png`,
`after2-coffre-jour-{mobile,desktop}.png`, `after2-coffre-events-{mobile,desktop}.png`,
`after2-coffre-events-album-{mobile,desktop}.png`, `after2-coffre-event-view-{mobile,desktop}.png`,
`after2-apprendre-{mobile,desktop}.png`, `after2-scenarios-{mobile,desktop}.png`,
`after2-scenarios-play-{mobile,desktop}.png`, `after2-histoires-{mobile,desktop}.png`,
`after2-histoires-scene-{mobile,desktop}.png`, `audit2.json`.

---

## 3. Limites

- **Chromium uniquement** (pas WebKit/Safari ni vrai iPhone) ; viewports testés 390×844 et 1280×720, pas de zoom 150 % ni paysage.
- **Contrastes** calculés à partir des styles calculés et des fonds opaques (pas d'échantillonnage pixel des dégradés, pas d'audit axe/Lighthouse tiers). Le lien inline `.gloss-term` des histoires est une exception WCAG de cible intégrée au texte.
- **Mocks** : l'audit navigateur et les tests e2e mockent `/api/**` ; les captures ne prouvent pas le rendu avec de vraies photos S3 (le mock cover est un SVG pastel générique).
- **Hors tranche 2** : la page `/fiancailles`, les écrans internes du coffre non touchés (upload, viewer, formulaire évènement, mode tri) gardent leurs styles hérités des tokens D2 ; pas de refonte au-delà de ce qui était listé.
- **Pas de test visuel pixel-perfect** : les captures servent de preuve de revue.
- Serveur local de dev arrêté avant les commits finaux ; aucun déploiement.

---

## 4. Commits locaux

Voir `git log` après les commits de la branche `chetana/lys-ui-rework` : un commit par page/sujet (carrousel desktop, Coffre, Apprendre, Scénarios/Histoires, erreurs chat/coffre, documentation/audit). Aucun push, aucune MR.
