import { defineConfig } from 'vite';
import path from 'node:path';
import fs from 'node:fs';

/**
 * Serves ../assets directly at /assets/* in dev mode so processed layers
 * (assets/models/winter_coat/layers/*.png and assets/models/winter_coat/layers/rig_config.json) hot-reload without copying.
 */
function serveProjectAssets() {
  const assetsRoot = path.resolve(__dirname, '../assets');
  const middleware = (req: { url?: string }, res: any, next: Function) => {
    const cleanUrl = (req.url || '').split('?')[0];
    const target = path.resolve(assetsRoot, '.' + cleanUrl);
    if (!target.startsWith(assetsRoot) || !fs.existsSync(target) || fs.statSync(target).isDirectory()) {
      next();
      return;
    }
    const ext = path.extname(target).toLowerCase();
    const mime =
      ext === '.png'
        ? 'image/png'
        : ext === '.json'
          ? 'application/json; charset=utf-8'
          : ext === '.jpg' || ext === '.jpeg'
            ? 'image/jpeg'
            : 'application/octet-stream';
    res.setHeader('Content-Type', mime);
    res.setHeader('Cache-Control', 'no-cache');
    fs.createReadStream(target).pipe(res);
  };
  return {
    name: 'serve-project-assets',
    configureServer(server: { middlewares: { use: Function } }) {
      server.middlewares.use('/assets', middleware);
    },
    configurePreviewServer(server: { middlewares: { use: Function } }) {
      server.middlewares.use('/assets', middleware);
    },
  };
}

export default defineConfig({
  plugins: [serveProjectAssets()],
  server: {
    port: 5173,
    strictPort: false,
  },
});
