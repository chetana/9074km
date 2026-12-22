#!/usr/bin/env python3
"""Test/bench MMS khmer (item 441) — EXPÉRIMENTAL, non embarqué en production.

Synthèse locale khmer avec le modèle ONNX q8 dérivé de facebook/mms-tts-khm.
Lit le texte khmer sur stdin, écrit un WAV PCM 16 kHz mono sur stdout.
Mesures chetbox : 8,2 s mur / 162 Mo RSS pour 2,2 s d'audio, qualité non validée par un
locuteur → le khmer desktop reste sur « Voix khmer indisponible sur cet appareil »
(voix système Android pour le khmer). Voir docs/tts-local.md.
Dépendances : onnxruntime + numpy (présents dans le venv piper-tts).
"""
import argparse
import io
import json
import os
import sys
import wave

import numpy as np
import onnxruntime as ort

SAMPLE_RATE = 16000


def load_vocab(path):
    with open(path, 'r', encoding='utf-8') as f:
        vocab = json.load(f)
    # <unk> n'est jamais mappé : les caractères hors vocabulaire sont retirés comme dans VitsTokenizer.
    return {k: int(v) for k, v in vocab.items() if k != '<unk>'}


def tokenize(text, vocab):
    """Reproduit le normalizer + add_blank du VitsTokenizer MMS (vérifié contre transformers)."""
    lowered = text.lower()
    cleaned = ''.join(ch for ch in lowered if ch in vocab).strip()
    if not cleaned:
        return []
    # add_blank=true : un jeton pad (0) avant chaque caractère et après le dernier.
    ids = [0]
    for ch in cleaned:
        ids.append(vocab[ch])
        ids.append(0)
    return ids


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--model', required=True)
    parser.add_argument('--vocab', required=True)
    parser.add_argument('--threads', type=int, default=int(os.environ.get('TTS_THREADS', '2')))
    args = parser.parse_args()

    text = sys.stdin.read()
    vocab = load_vocab(args.vocab)
    ids = tokenize(text, vocab)
    if not ids:
        print('texte khmer exploitable introuvable après normalisation', file=sys.stderr)
        return 2

    opts = ort.SessionOptions()
    opts.intra_op_num_threads = max(1, args.threads)
    opts.inter_op_num_threads = 1
    opts.log_severity_level = 3
    try:
        session = ort.InferenceSession(args.model, sess_options=opts, providers=['CPUExecutionProvider'])
        input_ids = np.asarray([ids], dtype=np.int64)
        attention_mask = np.ones_like(input_ids, dtype=np.int64)
        waveform = session.run(None, {'input_ids': input_ids, 'attention_mask': attention_mask})[0]
    except Exception as e:  # noqa: BLE001 — message propre vers le serveur Node
        print(f'synthèse MMS échouée: {e}', file=sys.stderr)
        return 3

    audio = np.asarray(waveform[0], dtype=np.float32)
    pcm = (np.clip(audio, -1.0, 1.0) * 32767.0).astype(np.int16)
    buf = io.BytesIO()
    with wave.open(buf, 'wb') as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SAMPLE_RATE)
        w.writeframes(pcm.tobytes())
    sys.stdout.buffer.write(buf.getvalue())
    sys.stdout.buffer.flush()
    return 0


if __name__ == '__main__':
    sys.exit(main())
