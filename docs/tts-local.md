# TTS local (item 441) — Piper FR + test MMS khmer, zéro GCP

La lecture vocale reste **100 % système** (`speechSynthesis`) sur les appareils qui ont une voix
exploitable (Android : Google TTS français/khmer). Sur un navigateur desktop sans voix adaptée
(Linux avec seulement espeak-ng/speech-dispatcher), le client bascule automatiquement sur le
**TTS local du serveur** pour le **français** :

- **Piper 1.9.2** (`piper-tts`, wheel manylinux) + voix `fr_FR-siwis-medium` (22 050 Hz, medium,
  1 locutrice) — modèle 61 Mo, ~196 Mo RSS desktop, ~0,7 s desktop pour 2,5 s d'audio ;
  sur chetbox : **3,41 s mur, 191 Mo RSS** pour 2,5 s d'audio (2 threads).
- **Khmer desktop : non activé en production.** Le test de `facebook/mms-tts-khm` (export ONNX
  q8 communautaire, 36,7 Mo) donne : desktop ~1,5–2,7 s / 206 Mo RSS / RMS 0,12–0,4 pour 2,3 s
  d'audio ; **chetbox 8,21 s mur (10,9 s CPU), 162 Mo RSS** pour 2,2 s d'audio, qualité non
  validée par un locuteur natif, licence **CC-BY-NC-4.0**. Trop lent pour un clic « Écouter »
  interactif sur la box → on garde la voix Android pour le khmer, et le desktop khmer affiche
  comme avant « Voix khmer indisponible sur cet appareil ». Le script de test
  `scripts/tts/mms_khm.py` reste dans le dépôt (non embarqué dans l'image) pour rejouer les
  mesures ; piste ultérieure : héberger MMS sur une machine plus musclée ou un modèle plus rapide.
- **Anglais** : pas de repli local (voix système seule, sinon message indisponible).

Aucun appel `aiplatform.googleapis.com` / `oauth2.googleapis.com` / LLM payant / service tiers :
le texte entre par stdin dans le process local Piper, le WAV sort par stdout, aucun audio n'est
stocké hors d'un cache LRU mémoire (32 entrées / 8 Mo max). Téléchargement du modèle uniquement
au build de l'image (sha256 épinglé).

## Fichiers

| Chemin | Rôle |
|---|---|
| `src/lib/server/tts-local.ts` | validation `{text, lang}` (fr uniquement, 415 sinon), plafond 300 caractères, cache LRU, concurrence max 2 (file 8), spawn Piper, WAV validé (RIFF/WAVE), erreurs typées |
| `src/routes/api/chat/speak/+server.ts` | `POST {text, lang}` authentifié (`requireAuth`), rate-limit 30/min/utilisateur (429) en plus du rate-limit IP des hooks, WAV `audio/wav`, 503/504/502 propres |
| `src/lib/tts.ts` | décision `speechEngineFor` : voix système exploitable prioritaire (espeak-ng/speech-dispatcher ignorés), sinon repli local fr, lecture via `<audio>`, cancel/cleanup |
| `src/lib/tts-local.ts` | `fetch('/api/chat/speak')` + `Audio` + `URL.createObjectURL` (WAV) |
| `scripts/tts/mms_khm.py` | script expérimental khmer (ONNX MMS, stdin→WAV) — **non embarqué en prod**, sert aux mesures |
| `Dockerfile` | runtime `node:20-bookworm-slim` + venv `/opt/lys-tts/venv` (piper-tts 1.9.2) + modèle FR dans `/opt/lys-tts/voices` épinglé sha256 |

Variables d'env optionnelles (défauts image) :

```
PIPER_BIN=/opt/lys-tts/venv/bin/piper
PIPER_VOICE_FR=/opt/lys-tts/voices/fr_FR-siwis-medium.onnx
TTS_THREADS=2
TTS_TIMEOUT_MS=15000
TTS_MAX_CONCURRENT=2
```

## Licences et tailles

- Piper (`piper-tts` 1.9.2) : **GPL-3.0-or-later** ; voix `fr_FR-siwis-medium` : dataset SIWIS
  (Université d'Édimbourg) **CC-BY 4.0**, carte modèle dans
  `/opt/lys-tts/voices/fr_FR-siwis-medium.MODEL_CARD`. Voix 61 Mo (+ config 6 Ko).
- `facebook/mms-tts-khm` (test only, non embarqué) : **CC-BY-NC-4.0** ; export ONNX q8 36,7 Mo.
- Image locale construite : **1,11 Go décompressée** (base bookworm-slim + venv Piper ~300 Mo
  + modèle FR 61 Mo + `npm ci --omit=dev` ~230 Mo + build 13 Mo), aucun modèle tiers.

## Tests / mesures

- Unitaires : `src/lib/server/tts-local.test.ts`, `src/routes/api/chat/speak/server.test.ts`,
  `src/lib/tts.test.ts`, `src/lib/tts-local.test.ts` (validation, limites, cache, concurrence,
  timeout/ENOENT, rate-limit 429, décision système > local, espeak ignoré, cancel/cleanup, 0 GCP).
- Mesures desktop (phrase « Bonjour ma chérie, comment ça va aujourd'hui ? », 2 threads) :
  Piper 0,70 s mur, 196 Mo RSS, WAV 2,53 s / 110 Ko, RMS 6524 non silencieux.
- Mesures chetbox (3 vCPU, ~1,5 Go libres, scope `MemoryMax=900M`) :
  Piper 3,41 s mur, 191,7 Mo RSS, WAV 2,52 s / 111 Ko.
  MMS khmer q8 « សួស្តីបង សុខសប្បាយទេ? » : 8,21 s mur, 162,6 Mo RSS, WAV 2,22 s / 71 Ko,
  RMS 3980 → **non activé**.
- Navigateur (Chrome/Chromium 1248) :
  - desktop 1280×720 sans voix système → clic Écouter → `POST /api/chat/speak` Piper →
    WAV valide (fr 2,54 s, 22 050 Hz, RMS 6113) lu via `<audio>`, bouton Arrêter coupe (pause),
    leçon listen en repli local OK ;
  - desktop avec `--enable-speech-dispatcher` (14 805 voix espeak-ng dont 315 fr) → espeak
    ignoré, Piper utilisé, aucune voix robotique ;
  - mobile 390×844 avec voix Google mockées (`fr-FR` / `km-KH`) → 100 % système, 0 requête
    `/api/chat/speak`, pas de débordement horizontal ;
  - panne locale (503) → toast « ❌ Lecture vocale impossible », pas de crash ;
    offline/online → bannière hors ligne OK.

## Déploiement / rollback

1. Le build de l'image (`bash deploy.sh` ou CI push `master`) télécharge Piper + voix FR au build
   (uniquement au build, épinglés sha256) et embarque `/opt/lys-tts`. Aucun fichier à installer
   sur chetbox, aucun changement de `compose.yml`. Image testée en local (`docker build`, Piper
   exécuté dans le conteneur).
2. Vérifier après déploiement : `curl -s https://lys.chetana.fr/api/version` puis, dans le chat
   desktop, clic Écouter sur un message français → WAV local ; `docker stats chet-lys-1` reste
   < ~500 Mo pendant une lecture.
3. Rollback : remettre le tag d'image précédent (workflow `rollback` ou `sed` dans
   `/opt/chet/compose.yml` + `docker compose up -d lys`). Les fichiers `/opt/lys-tts` vivent dans
   l'image : rien à nettoyer côté hôte. En cas de binaire/modèle absent, la route répond 503
   `voice_unavailable` et le client affiche un message discret (pas de crash).
4. Limites : Piper sur chetbox prend ~3,4 s pour une phrase (acceptable pour les messages courts,
   premier repli desktop) ; le khmer desktop reste indisponible (Android OK, cf. mesures MMS) ;
   `speechSynthesis` dépend du navigateur/OS ; sur Chrome desktop la voix `espeak-ng` est
   volontairement ignorée au profit de Piper.
