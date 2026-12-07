import 'dotenv/config';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { createAuthRouter, createSessionMiddleware } from './src/server/authRoutes.ts';
import { createAdminRouter } from './src/server/adminRoutes.ts';
import { createAiRouter } from './src/server/aiRoutes.ts';
import { GameEngine } from './src/server/gameEngine.ts';
import { AppStorage } from './src/server/storage.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

async function bootstrap(): Promise<void> {
  const storage = new AppStorage();
  await storage.init();

  const engine = new GameEngine(storage);
  await engine.init();

  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '64kb' }));

  // Basic security headers (compatible with AI Studio preview iframe)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  app.get('/health', (_req, res) => {
    res.status(200).send('ok');
  });

  app.use(createSessionMiddleware(storage));
  app.use('/api/auth', createAuthRouter(storage));
  app.use('/api/admin', createAdminRouter(engine));
  app.use('/api/ai', createAiRouter());

  app.get('/api/music/track/:trackId', async (req, res) => {
    try {
      const trackId = String(req.params.trackId || '');
      const track = await storage.getUploadedTrack();
      if (!track || track.id !== trackId) {
        res.status(404).end();
        return;
      }

      const total = track.buffer.length;
      res.setHeader('Content-Type', track.mimeType || 'audio/mpeg');
      res.setHeader('Accept-Ranges', 'bytes');
      res.setHeader('Cache-Control', 'private, max-age=3600');
      res.setHeader('X-Content-Type-Options', 'nosniff');

      const rangeHeader = String(req.headers.range || '').trim();
      if (rangeHeader) {
        const match = /^bytes=(\d*)-(\d*)$/i.exec(rangeHeader);
        if (!match || (!match[1] && !match[2])) {
          res.status(416).setHeader('Content-Range', `bytes */${total}`).end();
          return;
        }
        let start = match[1] ? Number(match[1]) : Math.max(0, total - Number(match[2]));
        let end = match[1] && match[2] ? Number(match[2]) : total - 1;
        if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || start >= total || start > end) {
          res.status(416).setHeader('Content-Range', `bytes */${total}`).end();
          return;
        }
        end = Math.min(end, total - 1);
        const chunk = track.buffer.subarray(start, end + 1);
        res.status(206);
        res.setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
        res.setHeader('Content-Length', String(chunk.length));
        res.end(chunk);
        return;
      }

      res.status(200);
      res.setHeader('Content-Length', String(total));
      res.end(track.buffer);
    } catch (err) {
      console.error('Music track stream error:', err);
      res.status(500).end();
    }
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const server = http.createServer(app);
  server.on('upgrade', (req, socket) => {
    const urlPath = (req.url || '').split('?')[0];
    // Allow game WebSocket at root '/' or '/ws', skip internal vite HMR if ever present
    if (urlPath !== '/' && urlPath !== '/ws') {
      socket.destroy();
      return;
    }
    void engine.handleUpgrade(req, socket).catch((err) => {
      console.error('WebSocket upgrade error:', err);
      socket.destroy();
    });
  });

  const shutdown = async () => {
    await engine.shutdown();
    await storage.shutdown();
    server.close(() => process.exit(0));
  };
  for (const sig of ['SIGTERM', 'SIGINT'] as const) {
    process.on(sig, () => {
      void shutdown();
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(
      `STANDOFFER server listening on :${PORT} (storage=${storage.mode}, env=${IS_PROD ? 'production' : 'development'})`
    );
  });
}

bootstrap().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
