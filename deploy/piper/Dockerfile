# Speech for Spruchreif's moderator: Piper's HTTP server (CPU, no GPU needed).
#   POST /synthesize {"text": "..."} → audio/wav
# Another engine (e.g. on a GPU server) can replace it: same API, point TTS_URL there.
FROM python:3.12-slim

ARG PIPER_VERSION=1.9.2
ARG PIPER_VOICE=de_DE-thorsten-high

RUN pip install --no-cache-dir "piper-tts[http]==${PIPER_VERSION}" \
  && useradd --system --home /voices piper \
  && mkdir -p /voices && chown piper /voices

USER piper
WORKDIR /voices
RUN python -m piper_tts.download_voices --data-dir /voices "${PIPER_VOICE}"

ENV PIPER_VOICE=${PIPER_VOICE}
EXPOSE 5000
CMD ["sh", "-c", "exec python -m piper_tts.http_server --host 0.0.0.0 --port 5000 --data-dir /voices -m \"$PIPER_VOICE\""]
