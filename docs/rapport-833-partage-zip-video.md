# Item 833 — partage d'évènement, export ZIP, vidéo souvenir

Branche `chetana/coffre-photo-video-task` (depuis `9220300`), non poussée, non déployée, version inchangée.

## Livré
- **API** : `GET/POST/DELETE /api/coffre/events/[id]/share`, `GET /api/coffre/events/[id]/zip[?check=1]` (auth) ; publics : `/partage/<token>` et `/partage/<token>/m/<id>`.
- **Table** : `event_shares` (`scripts/sql/005-event-shares.sql` + `ensureCoffreSchema`), jeton 192 bits, un seul lien actif par évènement.
- **UI** : trois entrées dans le menu ⋯ (partager, vidéo souvenir, ZIP), page publique bilingue avec diaporama, 404 douce.
- **ZIP** : flux sans dépendance, sans compression ni zip64, plafond 2 Go / 5000 fichiers.
- **Vidéo** : canvas + MediaRecorder dans le navigateur, 1280×720, 30 i/s, 15/20/30 s, 8 à 15 photos.

## Vérifié
- `svelte-check` 0 erreur ; vitest 861/861 (tests Postgres inclus, base jetable).
- Parcours complet sur pile réelle jetable (Postgres + s3mock), bureau et 390×844, visiteur anonyme sur build de production : 2/2, 0 erreur console (hors le 404 voulu). Vidéo relue par ffprobe : H.264, 1280×720, 450 images, 15,0 s.
- E2E coffre + maison + ui-rework : 256 passés, 19 ignorés, 13 échecs, tous sur les tests préexistants listés. `coffre-rattacher:39/59` (menu déplacé) passent si on corrige leur sélecteur `/Plus/`, devenu ambigu avant ce lot (correctif non commité).
- Budget bundle : 76 112 / 76 202 octets (**90 octets de marge**).

## Tester à la main (après déploiement)
1. Coffre → un évènement → ⋯ → « Partager l'évènement » → Créer → Copier ; ouvrir en navigation privée.
2. « Révoquer le lien » puis recharger la page privée : « Lien expiré ou révoqué ».
3. ⋯ → ZIP : ouvrir l'archive (`LISEZMOI.txt` + fichiers datés).
4. ⋯ → « Créer une vidéo souvenir » → 15 s → Créer → Télécharger. Refaire avec ♪.

## Limites
- **Safari/iOS réel, Firefox et Android réel non testés.** La musique dans la vidéo n'a pas été testée.
- La vidéo se crée en temps réel ; écran à garder affiché. Un WebM (repli) n'a pas de durée dans ses métadonnées.
- Après révocation, une URL signée de vidéo déjà émise reste valable jusqu'à 15 min ; elle contient le chemin S3 (pas de clé).
- La vidéo lit les photos via `og-image` (même origine) et non via des URL signées, pour ne pas « teinter » le canvas.
- Le jeton est stocké en clair (pour réafficher le lien) en plus de son empreinte.

Captures : `docs/captures/{menu-partage,partage-*,video-souvenir-*,zip-etat}-{mobile,desktop}.png` (photos synthétiques).
