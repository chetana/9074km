# Implémentation — Coffre › Cadeaux (3e section, fil chronologique horizontal, Direction 2)

**Date** : 24 décembre 2026 · **Branche** : `chetana/lys-ui-rework` · **Pas de push, pas de MR, pas de deploy.**
Cible : `/coffre?v=gifts` sur la base Direction 2 « Jardin de lumière » (1.1.18).

---

## 1. Ce qui est livré

### Modèle & serveur

| Fichier | Rôle |
|---|---|
| `scripts/sql/004-gifts.sql` | Table `gifts` : `id serial`, `date_start date NOT NULL`, `title`, `title_kh`, `story`, `story_kh`, `giver` (`chetana`/`lys`/`nous`/`autres`), `giver_label` (nom libre quand `giver=autres`, ex. « Kevin & Barbara »), `kind` (`attention`/`cadeau`/`souvenir`, défaut `cadeau`), `media jsonb DEFAULT '[]'`, `created_at`, `updated_at`, `deleted_at` (soft delete). Contraintes CHECK sur `giver` et `kind`, index sur `date_start` et `deleted_at`. |
| `src/lib/server/coffre-db.ts` | `004-gifts.sql` ajouté à `COFFRE_MIGRATIONS` (12 instructions idempotentes au total). |
| `src/lib/server/coffre-path.ts` | `isValidGiftPath` (`cadeaux/AAAA/MM/JJ/fichier` strict, sans traversal), `isGiftKey`, `GIFT_PREFIX`. Étanche avec `isValidCoffrePath` / `isValidCoffrePrefix` (aucun préfixe `cadeaux/` n'est un préfixe coffre). |
| `src/lib/server/gifts-validate.ts` | Validation pure : titre 1–100 cp, titre khmer 120 cp, histoires multi-lignes 1000 cp (CRLF normalisé, contrôles refusés), `giver`/`kind` énumérés, `giverLabel` 80 cp, média ≤ 20 chemins tous sous `cadeaux/` en jpg/jpeg/png/webp, dédoublonnés (1re = couverture). `parseGiftSignUpload` : chemin cadeaux/ + date réelle + type `image/jpeg|png|webp` + taille ≤ 12 Mo. |
| `src/lib/server/gifts-store.ts` | `listGifts` (`date_start ASC, id ASC`), `getGift`, `createGift`, `patchGift`, `softDeleteGift`. |
| `src/lib/server/gifts-limits.ts` | Plafond 30 créations/heure/utilisateur (remboursé si l'écriture échoue). |
| `src/routes/api/coffre/gifts/+server.ts` | `GET` liste chronologique (`no-store`), `POST` création 201 (auth, validation, plafond, schéma garanti). |
| `src/routes/api/coffre/gifts/[id]/+server.ts` | `PATCH` partiel, `DELETE` soft delete, 400/404/401. |
| `src/routes/api/coffre/gifts/sign-upload/+server.ts` | PUT S3 signé réservé aux chemins `cadeaux/` (le sign-upload du coffre continue de refuser `cadeaux/`). |
| `src/routes/api/coffre/list/+server.ts` | Filtre explicite : les préfixes non coffre (dont `cadeaux/`) et toute clé `cadeaux/` ne sortent jamais de `/api/coffre/list`. |
| `src/routes/api/coffre/og-image/+server.ts`, `sign-download/+server.ts` | Acceptent en plus les chemins `cadeaux/` validés strictement par `isValidGiftPath` (affichage / vignettes ; clés UUID non devinables). |

### Côté client & UI

| Fichier | Rôle |
|---|---|
| `src/lib/gifts-types.ts` | `GiftDTO`, `GiftGiver`, `GiftKind`, `CoffreView`. |
| `src/lib/gifts-api.ts` | `fetchGifts`/`createGift`/`patchGift`/`deleteGift` (timeout 15 s, 401 → `signOutSilent`), `uploadGiftPhotos` (compression cliente `compressImage` JPEG max 1600 px q0.75, EXIF géré, chemin `cadeaux/AAAA/MM/JJ/<uuid>.<ext>`, sign-upload puis PUT, plafond 12 Mo, échec par photo compté). |
| `src/lib/gifts.svelte.ts` | Store partagé (liste triée, `upsert`, `remove`, états loading/failed/offline). |
| `src/lib/gifts-i18n.ts` | Toutes les chaînes FR + KH de la section. |
| `src/lib/gifts-ui.ts` | Dates FR/KH, pastilles donateur (`giver=autres` → `De Kevin & Barbara`), titres selon lecteur, slots avec repères de mois, bornage du curseur. |
| `src/routes/coffre/components/GiftsTimeline.svelte` | Vue Cadeaux : ruban dégradé sauge → soleil, nœuds colorés par type, jalons de mois FR+KH, cartes en snap horizontal, ouverture sur le plus récent à droite, flèches ‹ › 44 px, swipe/trackpad natif, scrubber `<input type=range>` 44 px avec date du cadeau courant en FR+KH, états chargement / vide / erreur + Réessayer, bannière hors ligne, confirmation de suppression en BottomSheet, toasts FR+KH, `prefers-reduced-motion`. |
| `src/routes/coffre/components/GiftCard.svelte` | Carte étiquette/polaroïd : photo 4/5 coins doux, badge type (soleil / sauge / terracotta), date FR+KH, titre FR + khmer, histoire clampée, pastille donateur FR+KH, mini-carrousel photo dans la carte (1/2…), actions Modifier / Supprimer 44 px. |
| `src/routes/coffre/components/GiftForm.svelte` | BottomSheet ajout/édition : date, titre, titre khmer, histoires FR/KH, donneur (4 choix + nom libre si `autres`), type, photos multiples avec compression + preview + retrait, messages d'erreur bilingues, focus initial. **Préremplissage EXIF** : à la sélection des photos, lecture de l'EXIF sur les fichiers originaux (`loadExif` → `src/lib/exif.ts`), la `DateTimeOriginal` de la première photo qui en a une remplit le champ date (création, si le champ est vide et non modifié à la main) et la mention discrète « Date proposée depuis la photo · កាលបរិច្ឆេទដែលបានស្នើពីរូបថត » s'affiche ; sans EXIF, la date reste à saisir ; elle reste modifiable (modifier la date efface la mention). L'EXIF est aussi réinjecté par `compressImage` pendant l'upload (`uploadGiftPhotos(files, date, exif)`). |
| `src/routes/coffre/components/ViewToggle.svelte` | 3 onglets : `Dates / ថ្ងៃខែ` · `Évènements / ព្រឹត្តិការណ៍` · `Cadeaux / អំណោយ`, grille 3 colonnes, khmer 20 px, cible 44 px, focus visible. |
| `src/routes/coffre/+page.svelte` (CRLF conservé) | `view: 'dates' \| 'events' \| 'gifts'`, deep-link `?v=gifts`, `pushState`/`popstate`, bouton bascule sur la racine Cadeaux, rendu de la vue via **import dynamique** (chunk séparé : le budget du bundle initial du coffre reste intact). |

### Seed

- `scripts/seed-gifts.json` : 8 cadeaux / 11 photos (`cadeau-01..11.png`), avec titres et histoires FR + KH, donneur, type, ordre des photos.
- `scripts/seed-gifts.mjs` : plan à blanc par défaut, `--apply` pour envoyer ; compresse chaque photo avec `sharp` (rotation EXIF, max 1600 px, JPEG q75), signe un PUT `cadeaux/...`, l'envoie, puis `POST /api/coffre/gifts`. Idempotent (saute un cadeau déjà présent avec même `dateStart|title`, `--force` pour outrepasser). Auth : serveur local avec `E2E_AUTH_USER` (bypass DEV-ONLY) ou `GIFTS_AUTH_TOKEN` en Bearer Logto pour un environnement réel.

**Dates du seed** : dates confirmées par Chetana depuis Google Photos (24/12/2026), toutes modifiables dans l'app. Seules les tasses de Noël (2026-12-15) et le manteau/blazer (2026-12-12) restent à ajuster en app ; les billets Disneyland mentionnent dans leur histoire qu'ils sont valables le 30 novembre 2026 :

| Date | Cadeau | Type | Donneur | Photos |
|---|---|---|---|---|
| 2026-10-19 | Disneyland Paris — le premier cadeau pour la France (billets valables le 30/11/2026) | cadeau | chetana | 10, 11 |
| 2026-11-17 | Son premier cocktail | attention | chetana | 8 |
| 2026-11-19 | Sa première visite à la tour Eiffel | souvenir | nous | 6, 7 |
| 2026-11-21 | Le café crémeux Coffee mate | attention | lys | 1 |
| 2026-11-28 | Le cadeau de Kevin & Barbara — musée Grévin | souvenir | autres (Kevin & Barbara) | 9 |
| 2026-11-30 | Bracelet et bague de Disneyland Paris | cadeau | chetana | 4, 5 |
| 2026-12-12 | Le manteau façon travailleuse (à ajuster en app) | cadeau | chetana | 3 |
| 2026-12-15 | Les tasses de Noël (à ajuster en app) | cadeau | nous | 2 |

**Seed testé en local** (Postgres jetable `postgres:16-alpine` sur 54329 + stub S3 local sur 9100 + `npm run dev -- --port 5175` avec `E2E_AUTH_USER`, jamais la prod) : 8 cadeaux créés, 11 chemins `cadeaux/...` envoyés, 2e exécution → `0 créé(s), 8 sauté(s)` (run initial avec les dates approximatives ; le JSON final aux dates confirmées a été validé par `node scripts/seed-gifts.mjs` en plan à blanc : 8 cadeaux / 11 photos). **Pas exécuté sur la prod.** Chemin d'auth prod décrit sans l'exécuter : jeton Bearer de l'app native Logto (accepté par `bearerAuth`) passé via `GIFTS_AUTH_TOKEN`, `BASE_URL=https://lys.chetana.fr`, ou cookie de session ; le bypass `E2E_AUTH_USER` est inactif en production (`NODE_ENV=production` + garde `dev`).

---

## 2. Preuve d'étanchéité `cadeaux/` ↔ Dates

1. `isValidCoffrePath` refuse `cadeaux/...` ; `isValidCoffrePrefix` refuse `cadeaux/` ; `parseMediaBatch` (`POST /api/coffre/media`) refuse un chemin `cadeaux/...` → aucune photo de cadeau n'entre dans la table `media` ni dans « à classer ».
2. `/api/coffre/list` filtre les préfixes par `isValidCoffrePrefix` et exclut toute clé `cadeaux/` (`src/routes/api/coffre/list/server.test.ts` : préfixes `2026/`, `cadeaux/`, `chat/`, `apprendre/` → seul `2026/` sort ; `prefix=cadeaux/` → 400 ; clé `cadeaux/...` → absente des items).
3. Vérifié sur l'app locale réelle après seed : le stub S3 contenait 11 clés `cadeaux/AAAA/MM/JJ/<uuid>.jpg` ; `GET /api/coffre/list?prefix=` a répondu `200 {"prefixes":[],"items":[]}` (le préfixe `cadeaux/` a bien été retiré) et `GET /api/coffre/list?prefix=cadeaux%2F` → `400`.

---

## 3. Vérifications et chiffres

| Vérification | Résultat |
|---|---|
| `npm run check` (svelte-check) | **0 erreur**, 28 warnings (10 fichiers, préexistants) |
| `npm run test` (vitest) | **744 tests passés / 36 ignorés** ; seul échec de ce run : `bundle-budget.test.ts` (81 530 > 76 202) avant le passage de la vue Cadeaux en import dynamique — corrigé depuis, mesure `check:bundle` ci-dessous (même fonction `measureCoffreBundle`/`verdict`, non rejouée via vitest : file `heavy` saturée par d'autres sessions). |
| `TEST_PG_URL=… npx vitest run gifts-store.pg` (Postgres local jetable) | **3 passés** (ordre chronologique date puis id, patch partiel + soft delete, contraintes SQL) |
| `npx vitest run src/lib/gifts-ui.test.ts` (dont préremplissage EXIF) | **11 passés** (9 existants + EXIF présente / absente) |
| Playwright `e2e/coffre-gifts.spec.ts` (chromium) | **7 passés** (mobile 390×844 + desktop 1280×720 : 3 onglets, fil horizontal sans débordement, cartes, flèches/scrubber, formulaire ajout/édition/suppression, état vide, erreur+Réessayer, reduced-motion, deep-link) |
| Playwright `e2e/coffre-gifts.spec.ts` (iphone-14-pro) | non relancé séparément (file `heavy` saturée) — les tests posent eux-mêmes `viewport 390×844` et `1280×720` dans chaque cas et sont passés en chromium |
| Non-régression `ui-rework`, `maison-555`, `nav-dock`, `coffre-*` (chromium) | **98 passés**, 6 échecs préexistants sans lien (voir note ci-dessous) |
| `npm run build` | **OK** |
| `npm run check:bundle` | **71 406 octets gzip** (référence 66 263, limite 76 202, +7,8 %) — vue Cadeaux en chunk dynamique |
| Audit navigateur réel (`design-lab/evidence/audit3.json`) | **9 vues / 9** : 0 erreur console, 0 débordement horizontal, 0 cible < 44 px, 0 échec de contraste |

### Audit navigateur réel

Script `/tmp/opencode/audit3.mjs` exécuté contre le serveur dev local 5175 (`E2E_AUTH_USER`, API mockées) ; vues mobiles 390×844 et desktop 1280×720 ; captures `design-lab/evidence/after3-*.png` :

- `gifts-mobile`, `gifts-desktop` : 8 cartes, 0/0/0/0.
- `gifts-form-mobile` (formulaire ouvert), `gifts-delete-mobile` (confirmation), `gifts-empty-mobile` / `gifts-empty-desktop`, `gifts-error-mobile` : 0 erreur, 0 débordement, 0 cible < 44, 0 contraste.
- `dates-mobile`, `dates-desktop` : 0/0/0/0 (sélecteur à 3 onglets toujours lisible, aucune régression).

### Note sur les échecs de la suite élargie

Sur le run chromium élargi (104 tests, 98 passés), 6 échecs sont préexistants et sans rapport avec ce changement (fichiers non touchés par le diff) : `coffre-events.spec.ts:87` et `coffre-rattacher.spec.ts:69` attendent 18 px sur des libellés que `DayFiles.svelte:748` fixe à 16 px dans HEAD ; `coffre-exif.spec.ts:122` (hauteur de la feuille EXIF de `FabUpload`) ; `coffre-lot34.spec.ts:238` (download annulé) ; `maison-555.spec.ts` assets locaux de la page Horloge. Aucun de ces fichiers n'est modifié par ce diff.

---

## 4. Limites / points à arbitrer

- **Dates du seed** : confirmées par Chetana depuis Google Photos ; restent à ajuster en app les tasses de Noël (2026-12-15) et le manteau/blazer (2026-12-12).
- **`giver_label`** ajouté à la table (nullable) pour porter « Kevin & Barbara » quand `giver=autres` — la spec ne listait pas cette colonne ; le formulaire l'expose et l'affiche en pastille « De Kevin & Barbara » / `ពី Kevin & Barbara`.
- **Photos** : retirer une photo d'un cadeau ou supprimer le cadeau ne supprime pas l'objet S3 (soft delete, pas de route de suppression `cadeaux/`) — pas de perte de données.
- **og-image** reste public mais n'accepte que `isValidCoffrePath` ou `isValidGiftPath` strict ; les clés cadeaux contiennent un UUID aléatoire.
- Pas de push, pas de MR, pas de deploy ; seed prod en attente du go explicite.
