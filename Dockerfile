FROM node:20-alpine AS builder
WORKDIR /app
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci
COPY . .
RUN --mount=type=cache,target=/root/.npm npm run build

FROM node:20-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=8080
ENV PATH="/opt/lys-tts/venv/bin:${PATH}"

# TTS local (item 441) : Piper FR, aucun appel GCP/Gemini, aucun réseau au runtime.
# Binaire/modèle embarqués dans l'image, épinglés par sha256 (téléchargement au build uniquement).
# Le khmer desktop n'est pas activé (test MMS : 8,2 s sur chetbox, qualité non validée) : voix Android.
RUN apt-get update \
 && apt-get install -y --no-install-recommends python3 python3-venv ca-certificates curl \
 && rm -rf /var/lib/apt/lists/*
RUN python3 -m venv /opt/lys-tts/venv \
 && /opt/lys-tts/venv/bin/pip install --no-cache-dir --disable-pip-version-check piper-tts==1.9.2 \
 && mkdir -p /opt/lys-tts/voices \
 && curl -fsSL --retry 3 'https://huggingface.co/rhasspy/piper-voices/resolve/main/fr/fr_FR/siwis/medium/fr_FR-siwis-medium.onnx' -o /opt/lys-tts/voices/fr_FR-siwis-medium.onnx \
 && curl -fsSL --retry 3 'https://huggingface.co/rhasspy/piper-voices/resolve/main/fr/fr_FR/siwis/medium/fr_FR-siwis-medium.onnx.json' -o /opt/lys-tts/voices/fr_FR-siwis-medium.onnx.json \
 && curl -fsSL --retry 3 'https://huggingface.co/rhasspy/piper-voices/resolve/main/fr/fr_FR/siwis/medium/MODEL_CARD' -o /opt/lys-tts/voices/fr_FR-siwis-medium.MODEL_CARD \
 && printf '%s\n' \
    'b1d946fd68d0347155fa59bce0a018924abbef3c1561181db45ca463d83963ef  /opt/lys-tts/voices/fr_FR-siwis-medium.onnx' \
    '3b3efdbcdcae930c40d8255527170ec5c87bf05e510b67f53d75fd028df40f43  /opt/lys-tts/voices/fr_FR-siwis-medium.onnx.json' \
    > /tmp/tts.sha256 \
 && sha256sum -c /tmp/tts.sha256 \
 && rm /tmp/tts.sha256

COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --omit=dev
COPY --from=builder /app/build /app/build
EXPOSE 8080
CMD ["node", "build"]
