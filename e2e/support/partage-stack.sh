#!/usr/bin/env bash
# Pile JETABLE pour e2e/coffre-partage.spec.ts : Postgres + S3 (adobe/s3mock) en conteneurs, serveur dev sur 5175.
#   bash e2e/support/partage-stack.sh up     puis  npm run dev (avec l'environnement affiché)
#   bash e2e/support/partage-stack.sh down
set -euo pipefail
if [ "${1:-up}" = down ]; then docker rm -f lys-e2e-pg lys-e2e-s3 >/dev/null 2>&1 || true; exit 0; fi
docker rm -f lys-e2e-pg lys-e2e-s3 >/dev/null 2>&1 || true
docker run -d --rm --name lys-e2e-pg -e POSTGRES_PASSWORD=t -e POSTGRES_DB=t -p 127.0.0.1:54833:5432 postgres:16-alpine >/dev/null
docker run -d --rm --name lys-e2e-s3 -e COM_ADOBE_TESTING_S3MOCK_STORE_INITIAL_BUCKETS=lys-e2e -e initialBuckets=lys-e2e -p 127.0.0.1:54834:9090 adobe/s3mock:latest >/dev/null
until docker exec lys-e2e-pg pg_isready -q -h 127.0.0.1 -U postgres; do sleep 1; done
docker exec lys-e2e-pg psql -q -h 127.0.0.1 -U postgres -d t -c "CREATE TABLE users (id serial PRIMARY KEY, email text NOT NULL UNIQUE, name text, picture text, google_id text UNIQUE, logto_id text UNIQUE, created_at timestamp DEFAULT now(), last_login_at timestamp DEFAULT now()); INSERT INTO users (email, name) VALUES ('e2e@example.test', 'Chet E2E');"
until curl -sf http://127.0.0.1:54834/ >/dev/null; do sleep 1; done
cat <<'ENV'
NODE_ENV=development E2E_AUTH_USER='{"id":1,"email":"e2e@example.test","name":"Chet E2E","picture":""}' \
DATABASE_URL=postgres://postgres:t@127.0.0.1:54833/t GCS_BUCKET_NAME=lys-e2e S3_ENDPOINT=http://127.0.0.1:54834 S3_ACCESS_KEY=e2e S3_SECRET_KEY=e2e \
npm run dev -- --port 5175 --strictPort
# puis, une fois démarré, le même sans NODE_ENV/E2E_AUTH_USER sur 5176 (visiteur anonyme), et enfin :
# PARTAGE_E2E=1 npx playwright test -c e2e/partage.config.ts coffre-partage
ENV
