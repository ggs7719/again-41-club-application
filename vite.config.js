import { defineConfig } from 'vite';
import fs from 'node:fs';
import path from 'node:path';

const ASSETS_SRC = path.resolve(__dirname, '素材');

const MIME_TYPES = {
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.mp3': 'audio/mpeg',
  '.json': 'application/json',
};

const FOLDER_MAP = {
  cg: 'CG8張',
  bg: '背景14張',
  char: '角色立繪68張',
  sfx: '音效34個',
  bgm: '音樂13首',
};

function resolveAssetFile(reqUrl) {
  const cleanUrl = decodeURIComponent(reqUrl.split('?')[0]);
  const match = cleanUrl.match(/^\/assets\/(cg|bg|char|sfx|bgm)\/(.+)$/);
  if (!match) return null;
  const [, category, filename] = match;
  const folder = FOLDER_MAP[category];
  if (!folder) return null;
  const target = path.join(ASSETS_SRC, folder, filename);
  if (!target.startsWith(ASSETS_SRC)) return null;
  return fs.existsSync(target) ? target : null;
}

function copyDirRecursive(src, dest) {
  if (!fs.existsSync(src)) return;
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDirRecursive(srcPath, destPath);
    } else {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

function starterKitAssetsPlugin() {
  return {
    name: 'starter-kit-assets',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const filePath = resolveAssetFile(req.url || '');
        if (!filePath) return next();
        const ext = path.extname(filePath).toLowerCase();
        res.setHeader('Content-Type', MIME_TYPES[ext] || 'application/octet-stream');
        fs.createReadStream(filePath).pipe(res);
      });
    },
    configurePreviewServer(server) {
      server.middlewares.use((req, res, next) => {
        const filePath = resolveAssetFile(req.url || '');
        if (!filePath) return next();
        const ext = path.extname(filePath).toLowerCase();
        res.setHeader('Content-Type', MIME_TYPES[ext] || 'application/octet-stream');
        fs.createReadStream(filePath).pipe(res);
      });
    },
    writeBundle(options) {
      const outDir = options.dir || path.resolve(__dirname, 'dist');
      for (const [alias, folder] of Object.entries(FOLDER_MAP)) {
        copyDirRecursive(path.join(ASSETS_SRC, folder), path.join(outDir, 'assets', alias));
      }
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [starterKitAssetsPlugin()],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
});
