import { defineConfig } from 'vitest/config';
import glsl from 'vite-plugin-glsl';
import path from 'node:path';

const libPath = path.resolve(import.meta.dirname, '../../lib');

export default defineConfig({
  root: '.',
  publicDir: libPath,
  plugins: [
    glsl({
      minify: true
    }),
    {
      name: 'reload',
      configureServer(server) {
        const { ws, watcher } = server;
        const buildLibPath = path.resolve(libPath, './p5.js');
        watcher.add(buildLibPath);
        watcher.on('change', file => {
          if (file === buildLibPath) {
            ws.send({
              type: 'full-reload'
            });
          }
        });
      }
    }
  ]
});
