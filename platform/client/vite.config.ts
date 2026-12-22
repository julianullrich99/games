import { createReadStream, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { brotliCompressSync, constants, gzipSync } from 'node:zlib';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

const api = `http://localhost:${process.env.PORT ?? 3000}`;

/**
 * Face detection for the selfie filters: the library's program files under /mediapipe, from our own
 * server (nothing is loaded from a CDN), the big one also compressed.
 *
 * Stay on the pinned 0.10 version: newer ones (1.x) report usage to Google. The build stops if
 * that ever comes in.
 */
function faceDetection(): Plugin {
  const dir = join(dirname(createRequire(import.meta.url).resolve('@mediapipe/tasks-vision')), 'wasm');
  const files = ['vision_wasm_internal.js', 'vision_wasm_internal.wasm'];
  return {
    name: 'face-detection',
    configureServer(server) {
      server.middlewares.use('/mediapipe', (req, res, next) => {
        const file = files.find(f => req.url?.split('?')[0] === `/${f}`);
        if (!file) return next();
        res.setHeader('Content-Type', file.endsWith('.js') ? 'text/javascript' : 'application/wasm');
        createReadStream(join(dir, file)).pipe(res);
      });
    },
    generateBundle(_options, bundle) {
      for (const chunk of Object.values(bundle)) {
        if (chunk.type === 'chunk' && /odml\.pa\.googleapis|googleapis\.com\/v1\/log/.test(chunk.code)) this.error(`${chunk.fileName} reports usage to Google`);
      }
      for (const file of files) {
        const source = readFileSync(join(dir, file));
        this.emitFile({ type: 'asset', fileName: `mediapipe/${file}`, source });
        if (!file.endsWith('.wasm')) continue;
        this.emitFile({ type: 'asset', fileName: `mediapipe/${file}.br`, source: brotliCompressSync(source, { params: { [constants.BROTLI_PARAM_QUALITY]: 9 } }) });
        this.emitFile({ type: 'asset', fileName: `mediapipe/${file}.gz`, source: gzipSync(source) });
      }
    },
  };
}

export default defineConfig({
  plugins: [react(), faceDetection()],
  server: {
    host: true,
    proxy: {
      '/socket.io': { target: api, ws: true },
      '/api': { target: api },
      '/health': { target: api },
    },
  },
});
