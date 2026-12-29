import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export function createApp({ rootDir = __dirname } = {}) {
  const app = express();

  app.disable('x-powered-by');

  const staticOpts = {
    dotfiles: 'ignore',
    index: false,
    setHeaders: (res, filePath) => {
      res.setHeader('Cache-Control', 'no-cache');
      if (filePath && filePath.endsWith('.mjs')) {
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      }
    }
  };

  app.use('/css', express.static(path.join(rootDir, 'css'), staticOpts));
  app.use('/js', express.static(path.join(rootDir, 'js'), staticOpts));
  app.use('/icons', express.static(path.join(rootDir, 'icons'), staticOpts));

  app.get('/manifest.json', (_req, res) => {
    res.setHeader('Cache-Control', 'no-cache');
    res.type('application/manifest+json');
    res.sendFile(path.join(rootDir, 'manifest.json'));
  });

  app.get('/sw.js', (_req, res) => {
    res.setHeader('Cache-Control', 'no-cache');
    res.type('application/javascript');
    res.sendFile(path.join(rootDir, 'sw.js'));
  });

  app.get('/hike-math.js', (_req, res) => {
    res.setHeader('Cache-Control', 'no-cache');
    res.type('application/javascript');
    res.sendFile(path.join(rootDir, 'hike-math.js'));
  });

  app.get(['/', '/index.html'], (_req, res) => {
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(path.join(rootDir, 'index.html'));
  });

  app.get(['/privacy', '/privacy/', '/privacy.html'], (_req, res) => {
    res.setHeader('Cache-Control', 'no-cache');
    res.type('text/html; charset=utf-8');
    res.sendFile(path.join(rootDir, 'privacy.html'));
  });

  app.get(['/terms', '/terms/', '/terms.html'], (_req, res) => {
    res.setHeader('Cache-Control', 'no-cache');
    res.type('text/html; charset=utf-8');
    res.sendFile(path.join(rootDir, 'terms.html'));
  });

  app.get('/legal.css', (_req, res) => {
    res.setHeader('Cache-Control', 'no-cache');
    res.type('text/css; charset=utf-8');
    res.sendFile(path.join(rootDir, 'legal.css'));
  });

  app.get('/legal.js', (_req, res, next) => {
    const p = path.join(rootDir, 'legal.js');
    if (!fs.existsSync(p)) return next();
    res.setHeader('Cache-Control', 'no-cache');
    res.type('application/javascript; charset=utf-8');
    res.sendFile(p);
  });

  app.use((_req, res) => {
    res.status(404).send('Not found');
  });

  return app;
}

const isMainModule =
  process.argv[1] && path.resolve(process.argv[1]) === __filename;

if (isMainModule) {
  const useDist =
    process.argv.includes('--dist') || process.env.VIAPEAK_DIST === '1';
  const rootDir = useDist ? path.join(__dirname, 'dist') : __dirname;

  if (useDist && !fs.existsSync(path.join(rootDir, 'index.html'))) {
    console.error('Error: dist/index.html not found. Run "npm run build:prod" first.');
    process.exit(1);
  }

  const PORT = Number(process.env.PORT) || 3000;
  const HOST = '0.0.0.0';
  const app = createApp({ rootDir });

  app.listen(PORT, HOST, () => {
    const mode = useDist ? 'prod/dist' : 'dev/root';
    console.log(`ViaPeak server (${mode}) listening on http://${HOST}:${PORT}`);
  });
}
