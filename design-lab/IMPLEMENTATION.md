# Implémentation — Direction 2 « Jardin de lumière » (tranche 1)

**Date** : 24 décembre 2026 · **Branche** : `chetana/lys-ui-rework` · **Base** : `fe4d549` (master 1.1.14 inclus, compteurs séparés conservés) · **Pas de push, pas de MR, pas de deploy.**

---

## 1. Fichiers modifiés

| Fichier | Changement |
|---|---|
| `src/app.css` | Palette D2 en variables (`--bg #F4F8EF`, `--leaf #2E6A4E`, `--terra #A54323`, `--sun #FFE08A`, `--focus #1F5C86`…), anciens tokens remappés pour les pages hors périmètre, base 16 px et échelle 12→24 px, rayons ronds 12/20/28, ombres douces, `.glass` clair, focus 3 px, `prefers-reduced-motion` global. |
| `src/app.html` | `theme-color` `#F4F8EF` (plus de thème crème/sombre). |
| `src/routes/+layout.svelte` | `<Sky />` retiré du layout ; navigation D2 : mobile = pilule flottante basse (5 onglets, FR + khmer, actif lavis feuille, 5×58 px), desktop ≥ 900 px = barre haute (marque « Chet & Lys » à gauche, onglets en pilules centrés, version discrète à droite, plus de badge dans le dock) ; `--dock-h` vaut 0 sur desktop (FAB coffre inchangé) ; classes `.nav-dock`, `.dock-tab`, `.dock-version`, `.nav-dock` conservées. |
| `src/lib/MaisonScene.svelte` | Illustration « jardin » lumineuse (soleil beurre, maison terracotta, fenêtres-jardinières, pas, fleurs), avatars locaux conservés dans les fenêtres, fenêtres allumées au crépuscule/nuit en état (plus de ciel sombre, plus d'étoiles/lune/fumée/animations en boucle). |
| `src/lib/Sky.svelte` | Simplifié en fond clair sans assombrissement (plus monté dans le layout ; conservé sans code de nuit sombre). |
| `src/routes/horloge/+page.svelte` | Titre + sous-titre khmer hors illustration, pastille de phase à icône, plaque d'heure blanche chevauchante, **un seul panneau compteurs** à deux colonnes (`En France depuis` / `Ensemble depuis` toujours réglables séparément, mêmes clés localStorage et defaults), carte Phnom Penh soleil, dates à fêter ; cibles 44 px, focus, contrastes AA, `reduced-motion`. |
| `src/routes/chat/+page.svelte` | En-tête D2 (monogramme sans emoji, date + flèches 44 px, flashcards 44 px), **cloche de notifications push retirée** (état/fonctions/imports), fil centré 720 px sur desktop, état vide avec icône SVG (plus d'emoji), panneau leçons sans emoji, loader/icônes SVG, `auth-btn` 44 px, styles D2. Fichier conservé en **CRLF** comme exigé. |
| `src/routes/chat/components/ChatBubble.svelte` | Bulles blanches (gauche) / lavis feuille (droite), marqueur sauge/terracotta, toggle de traduction 44 px, tags, timbre deux fuseaux conservé, spinner CSS à la place de ✨/⏳, plus d'animation de pulse infinie. |
| `src/routes/chat/components/ChatInput.svelte` | Composer pilule 28 px, boutons 44 px, envoi feuille 44 px, spinner CSS à la place de ✦, focus anneau feuille, animations fonctionnelles seulement (enregistrement/envoi) coupées en reduced motion. |
| `src/routes/chat/components/SuggestionCard.svelte` | Carte soleils/lavis, boutons 44 px, palette D2. |
| `src/routes/chat/components/BubbleMenu.svelte` | Cibles 44 px (emoji, langues, actions), largeur 11 rem, `tabindex="-1"` sur le menu. |
| `src/routes/chat/components/ChatToast.svelte` | Toast copie feuille profond / erreur contraste AA. |
| `src/lib/LangTag.svelte` | Tag D2 (FR lavis feuille, ខ្មែរ lavis soleil, 12/13,5 px). |
| `e2e/maison-555.spec.ts` | Assertions mises à jour pour le jardin clair : nuit claire, pas d'étoiles/fumée/clignements, zéro animation dans la scène, fenêtres allumées, compteurs/dates/nav conservés. |
| `e2e/nav-dock.spec.ts` | Support `PW_CHROME_PATH` (comme `maison-555`) ; assertions `nav-dock` inchangées. |
| `e2e/ui-rework.spec.ts` | **Nouveau** : 6 tests × 2 viewports (mobile 390×844, desktop 1280×720) — chat/traduction/composer, état vide, horloge + compteurs séparés + dates, nuit claire, navigation, non-régression `/scenarios`, `/histoires`, `/coffre`, `/apprendre` ; cibles 44 px, contrastes mesurés, zéro débordement. |
| `design-lab/evidence/after-*.png`, `audit-after.json` | 9 captures après + mesures. |

Aucun changement de backend, aucune dépendance ajoutée, aucun CDN/police externe ajouté, aucune nouvelle chaîne khmer (chaînes existantes réutilisées ; l'emoji final de `authMsg` a seulement été retiré).

---

## 2. Vérifications et chiffres

| Vérification | Résultat |
|---|---|
| `npm run check` (svelte-check) | **0 erreur**, 26 warnings (préexistants sur les pages hors périmètre) |
| `npm run test` (vitest) | **56 fichiers passés / 4 ignorés**, **708 tests passés / 33 ignorés** (les tests compteurs séparés, dates, chat/groupes restent verts) |
| Playwright (`ui-rework` + `maison-555` + `nav-dock`, projet chromium) | **32 passés**, 1 flaky transitoire au premier run (retry vert), **32 passés propres** au second run (34 s) |
| `npm run build` | **✓ build OK** (adapter-node) |
| Audit navigateur réel (`design-lab/evidence/audit-after.json`) | `chat` mobile/desktop, `horloge` mobile/desktop et `horloge-nuit` mobile : **0 erreur console, 0 débordement horizontal, 0 cible < 44 px, 0 échec de contraste mesuré, 0 `.sky`** ; fond `#F4F8EF` et scène claire à 23:00 |
| Non-régression hors périmètre | `/scenarios`, `/histoires`, `/coffre`, `/apprendre` en 390×844 : **0 erreur console, 0 débordement du document (390/390)**, nav visible ; thème D2 appliqué par les tokens |
| Reduced motion | Global `animation-duration: .01ms`, `transition-duration: .01ms`, `animation-iteration-count: 1` ; scène horloge sans animation, fenêtres allumées conservées ; test e2e réduit OK |

### Mesures à retenir

- Avant (audit) : chat = 9 cibles < 44 px, horloge = 7, contrastes sur ciel 1,02–4,25:1, 16 captures `avant-*`.
- Après : 0 cible < 44 px sur chat + horloge + nav (mobile et desktop) ; contrastes mesurés ≥ seuils AA sur tous les textes visibles ; fil chat 720 px centré ; nav mobile 58 px de haut / desktop barre 46 px ; version visible uniquement en haut à droite desktop.
- `design-lab/evidence/` : 16 captures avant (2,0 Mo) + 9 captures après (0,5 Mo compressées) + `audit-metrics.json` + `audit-after.json`.

---

## 3. Limites

- **Chromium uniquement** (pas WebKit/Safari ni vrai iPhone) ; viewports testés 390×844 et 1280×720, pas de test zoom 150 % ni paysage.
- **Contrastes** calculés sur les styles calculés et fonds opaques ; les textes posés sur dégradés (cartes sun-wash, badge flashcards) ne sont pas échantillonnés au pixel près. Pas d'audit axe/Lighthouse complet.
- **Pages hors périmètre** : seuls les tokens globaux et la navigation les touchent ; elles n'ont pas été refondues. Restent volontairement en l'état : titre dupliqué + emoji 📅 dans l'en-tête du Coffre, onglets Scénarios/Histoires hauts de 36 px, badges de niveau Apprendre aux contrastes préexistants (blanc sur lavande/vert/orange) ; `histoires` signale des éléments SVG internes qui dépassent leur `viewBox` mais sont clippés dans leur carte (le document ne déborde pas : 390/390).
- **État d'erreur chat** : l'état vide et le chargement sont propres, mais `fetchMessages`/`listObjects` transforment toujours une erreur réseau en vide (comportement `src/lib/api.ts` non modifié, hors tranche) ; à traiter avec un état erreur + réessayer.
- **Pas de test visuel automatisé pixel-perfect** ; les captures servent de preuve de revue.
- Serveur local de dev arrêté avant le commit final ; aucun déploiement.

---

## 4. Reste à faire / prochaine étape

1. **Décliner les pages restantes** aux tokens D2 (même grammaire : carte blanche/28 px, ombres douces, tue-tête 44 px, icônes SVG, zéro emoji structurel) : Coffre (dates/évènements/viewer/upload), Apprendre, Scénarios + Histoires, auth/fiancailles. Ajouter les états erreur + réessayer dans le chat et le coffre.
2. **Durée estimée** : ~2,5 à 3,5 jours pour les pages restantes + QA (le total du RAPPORT était ~4,5–6 jours ; la tranche 1 en a consommé environ 0,5 à 1).
3. **Avant déploiement** : revalider sur dev/préprod avec `deploy.sh` sur feu vert explicite de Chetana (pas de MR ni de push ici), vérifier le rendu mobile réel (PWA safe areas) et valider toute nouvelle chaîne khmer par Lys/Chetana.
