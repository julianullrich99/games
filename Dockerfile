# One image: the bundled server (no node_modules at runtime) plus the built client
FROM node:22-alpine AS build
WORKDIR /app
COPY . .
RUN npm ci && npm run typecheck && npm test && npm run build

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production PORT=8080 CLIENT_DIST=/app/client
COPY --from=build /app/platform/server/dist/index.js ./server.js
COPY --from=build /app/platform/client/dist ./client
# Spruchreif's moderator: pre-made voice clips (found relative to the working directory)
COPY --from=build /app/games/spruchreif/voice ./games/spruchreif/voice
# ... and its show music: pre-rendered loops (scripts/music)
COPY --from=build /app/games/spruchreif/music ./games/spruchreif/music
# The same for Bauchgefühl
COPY --from=build /app/games/bauchgefuehl/voice ./games/bauchgefuehl/voice
COPY --from=build /app/games/bauchgefuehl/music ./games/bauchgefuehl/music
# Schwindel's moderator and music
COPY --from=build /app/games/schwindel/voice ./games/schwindel/voice
COPY --from=build /app/games/schwindel/music ./games/schwindel/music
RUN mkdir -p /app/state && chown node:node /app/state
USER node
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://127.0.0.1:8080/health || exit 1
# node directly (not npm), so SIGTERM reaches the server and it can hand the rooms over
CMD ["node", "server.js"]
