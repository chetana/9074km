# Lys Sauvegarde — app Android Expo

Sauvegarde automatique des photos et vidéos du téléphone vers le coffre **lys.chetana.fr** (S3 `chet-lys-coffre`).
Connexion **Logto native PKCE** (ID token envoyé en `Authorization: Bearer`), file locale SQLite anti-doublon avec reprise,
compression locale avant envoi, tâche de fond Android Wi-Fi + batterie en charge.
**Aucune suppression locale par défaut** : les fichiers d'origine restent dans la galerie.

## Ce qui est prêt

- `android-app/src/auth.ts` : flux OIDC Authorization Code + PKCE (S256) avec `expo-auth-session`, stockage sécurisé de la session
  (`expo-secure-store`), refresh automatique via `refresh_token`, déconnexion best-effort + locale.
  Pas de `@logto/rn` : le SDK 1.3.0 déclare des peerDeps `< 58` pour `expo-crypto`, `expo-secure-store`, `expo-web-browser`
  et `< 3` pour AsyncStorage, incompatibles avec Expo SDK 58. Le protocole Logto est standard (découverte OIDC + token endpoint).
- `android-app/src/media.ts` : scan MediaStore via la nouvelle API `expo-media-library` v58 (`Query`, `Asset`), photos + vidéos.
- `android-app/src/db.ts` : file SQLite (`media_queue`) clé `asset_id` (anti-doublon), statuts `pending/uploading/uploaded/done/failed`,
  fichiers compressés conservés pour reprendre sans recompresser, réglage `paused`. Table `settings`.
- `android-app/src/stage.ts` :
  - photo : `react-native-compressor` manuel, JPEG côté long ≤ 1600 px, qualité 0.75, skip GIF et fichiers < 500 Ko (comme le web),
    EXIF recopié par le module natif ; renvoie l'original si le JPEG n'est pas plus petit ;
  - vidéo : `Video.compress` manuel, `bitrate: 1 000 000`, `maxSize` calculé pour ~480 px sur le petit côté sans agrandir,
    `preserveMetadata: true`, audio conservé.
- `android-app/src/backup-engine.ts` : scan → compression → `POST /api/coffre/sign-upload` → `PUT` S3 signé
  (`File.upload` natif, progression, sans charger le fichier en mémoire) → GET+fusion+POST `/api/coffre/meta` → `POST /api/coffre/media` (best-effort) → `done`.
  Reprise : `uploaded` saute le PUT, `failed`/`uploading` réutilisent le fichier compressé s'il existe encore. 401 → refresh puis nouvel essai ;
  403 ou session morte → arrêt propre sans brûler les fichiers. Lot limité à 25 fichiers par passage de fond.
- `android-app/src/background.ts` : `expo-task-manager` + `expo-background-task`, tâche `lys-backup-task`, intervalle minimum 15 min,
  **Wi-Fi connecté + batterie CHARGING/FULL uniquement** pour le fond (le bouton manuel ignore ces deux conditions).
- `android-app/App.tsx` : connexion/déconnexion, permission média, interrupteur sauvegarde auto, pause/reprise de la file,
  bouton « Sauvegarder maintenant », progression (phase, fichier, %, envoyés/restants/échecs), message d'auteur et note « aucune suppression ».
- `android-app/src/lib/*.ts` + `*.test.ts` : logique pure testée sans Expo (dates/EXIF/dossiers `YYYY/MM/DD`, noms uniques,
  règles de compression, validation meta/media, PKCE/tokens, file/progression/conditions fond, config).
- Backend SvelteKit : `Authorization: Bearer <id_token Logto>` accepté sur `/api/*` via `src/lib/server/bearer-auth.ts`
  (JWKS RS256, cache clé, rotation par `kid`, vérifie `iss`, `aud` = `LOGTO_APP_ID` ou `LOGTO_NATIVE_APP_ID`, `exp`/`nbf`/`iat`, `sub`, `email`).
  Même allowlist `ALLOWED_EMAILS` et même upsert `users` que le cookie web ; tests `bearer-auth.test.ts`, `hooks-bearer.test.ts`.

## Actions humaines restantes (hors repo)

1. **Créer l'app native dans la console Logto** (type *Native* / *Traditional app*, pas SPA) : noter l'**App ID**.
   Ajouter l'URI de redirection **`lyssave://callback`** (ou modifier `EXPO_PUBLIC_LOGTO_REDIRECT_URI` et `app.json` scheme en conséquence).
   Scopes autorisés : `openid`, `profile`, `email`, `offline_access` (refresh token).
2. **Variables d'env du backend** (prod/chetbox et local) : `LOGTO_NATIVE_APP_ID=<app id native>` en plus des `LOGTO_*` existants
   (voir `.env.example`). Sans cette variable, le backend accepte déjà l'ID token de l'app web `LOGTO_APP_ID` ; la séparer est préférable.
   Redéployer le backend (pas fait dans ce chantier, conformément à la consigne).
3. **Variables de build de l'app** (`android-app/.env` ou EAS env) :
   ```bash
   EXPO_PUBLIC_LYS_API_URL=https://lys.chetana.fr
   EXPO_PUBLIC_LOGTO_ENDPOINT=https://<tenant-logto>     # avec ou sans /oidc
   EXPO_PUBLIC_LOGTO_APP_ID=<app id native Logto>
   EXPO_PUBLIC_LOGTO_REDIRECT_URI=lyssave://callback
   ```
   `app.json` contient déjà `scheme: "lyssave"` et le package Android `fr.chetana.lyssave`.
4. **Compte Expo / build** : pas de build APK possible dans ce worktree (pas de SDK Android local : `~/Android/Sdk` absent, pas de `gradle`,
   pas de CLI `eas`/`expo` global). Deux options :
   - **EAS Build (recommandé, sans SDK local)** :
     ```bash
     cd android-app
     npm install
     npx eas-cli login
     npx eas-cli build:configure            # génère eas.json / projectId au 1er lancement
     npx eas-cli build --platform android --profile preview   # APK installable
     ```
     Puis sur le téléphone : activer « Installer des applis inconnues » / `adb install -r lys-sauvegarde.apk` (ou scan du QR EAS).
   - **Build local** : installer Android Studio + SDK (plateforme 35/36 selon Expo 58), `JAVA_HOME` JDK 17, puis
     `npx expo prebuild --platform android && cd android && ./gradlew assembleRelease`. Un **development build / APK** est obligatoire :
     **Expo Go ne contient pas `react-native-compressor` / nitro ni la tâche de fond**.
5. **Branchement téléphone** : installer l'APK, ouvrir, se connecter avec un compte de `ALLOWED_EMAILS` (Chet/Lys), autoriser l'accès
   photos+videos, activer la sauvegarde auto, ou lancer « Sauvegarder maintenant ». Vérifier dans le coffre que le dossier du jour contient
   les fichiers et que `meta.json` a l'auteur. Android peut demander de désactiver l'optimisation batterie pour l'app (réglages → Batterie →
   Pas de restriction) pour que les passages de fond soient plus réguliers.
6. **Cadrage chiffré Google One** : non mesuré ici faute d'accès au bucket (aucune variable S3/GCS/LOGTO/DB dans l'environnement du worker,
   pas de `.env`). À faire depuis chetbox ou avec des credentials : compter `photos/vidéos`, octets totaux, et estimer l'économie Google One.
   Les commandes serveur pourront lister `getFiles()`/S3 avec `GCS_BUCKET_NAME`, mais **aucun secret ne doit être affiché ni copié dans le repo**.

## Tests

```bash
# logique pure de l'app (Node 22, sans dépendances installées)
cd android-app && npm test          # node --experimental-strip-types --test src/lib/*.test.ts

# backend (depuis la racine, quand les node_modules de la racine sont installés)
npm test -- src/lib/server/bearer-auth.test.ts src/lib/server/hooks-bearer.test.ts src/lib/server/hooks-access.test.ts src/lib/server/dev-auth.test.ts
npm run check                       # svelte-check 0 erreur avant commit

# typecheck app (après npm install dans android-app)
cd android-app && npm run typecheck
```

## Limites assumées

- **Vidéo** : `react-native-compressor` n'expose pas CRF 27, plafond 30 fps, bitrate audio AAC 64k ni `+faststart` explicite.
  Le mode manuel applique 1 Mbit/s, borne ~480p petit côté, conserve la fréquence source (plafonnée 60 fps par le module) et l'audio ;
  `preserveMetadata: true` conserve date/GPS. La qualité/le poids peuvent différer de `scripts/encode-videos.mjs`.
- **Fond Android** : `expo-background-task` s'appuie sur WorkManager (min 15 min, moment inexact) ; Doze, optimisation constructeur
  (Xiaomi/Huawei/Samsung) et la politique batterie peuvent espacer ou suspendre les passages. Le passage n'est déclenché que sur
  Wi-Fi + charge ; la file et la reprise assurent que rien n'est perdu, seulement retardé. Un lot de fond traite au plus 25 fichiers.
- **Photos** : la copie EXIF dépend du module natif (copie des tags EXIF connus) ; les dimensions/EXIF sont aussi envoyés à `/api/coffre/media`
  pour l'indexation même si un tag manque dans le JPEG réduit.
- **Upload** : `File.upload` (expo-file-system) envoie en binaire direct vers l'URL S3 signée (pas de multipart/reprise octet par octet) ;
  un gros fichier interrompu est renvoyé depuis le début au passage suivant. Le PUT écrase le même chemin (idempotent).
- **Concurrence** : un seul passage de sauvegarde à la fois dans le processus JS (verrou module). Un task de fond qui démarre pendant
  un passage manuel partage la même promesse/est ignoré ; les statuts SQLite restent cohérents au redémarrage.
- **Suppression locale** : aucune. Les copies temporaires compressées restent dans le cache système (nettoyées par Android) ; seules
  les données SQLite grandissent (une ligne par média, statut `done` conservé pour l'anti-doublon).
- **Pas de test instrumenté Android ni build APK dans ce worktree** : tests purs + tests backend vitest ; le behavior natif
  (MediaStore v58, compressor nitro, upload natif, WorkManager) reste à valider sur téléphone après build EAS.
