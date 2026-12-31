import type { IncomingMessage, ServerResponse } from 'http';
import { createApiApp } from '../server/apiApp.ts';

type ExpressHandler = ReturnType<typeof createApiApp>;

const ROOT_LEVEL_PATHS = new Set(['/robots.txt', '/sitemap.xml']);

let cachedApp: ExpressHandler | null = null;

function getApp(): ExpressHandler {
  if (!cachedApp) {
    cachedApp = createApiApp();
  }
  return cachedApp;
}

function sendJsonError(res: ServerResponse, statusCode: number, message: string): void {
  if (res.headersSent || res.writableEnded) return;
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify({ error: message }));
}

export default function handler(
  req: IncomingMessage & { url?: string },
  res: ServerResponse
) {
  try {
    const app = getApp();

    if (req.url) {
      const pathname = req.url.split('?')[0];
      if (!pathname.startsWith('/api') && !ROOT_LEVEL_PATHS.has(pathname)) {
        req.url = `/api${req.url.startsWith('/') ? '' : '/'}${req.url}`;
      }
    }

    return app(req as Parameters<ExpressHandler>[0], res as Parameters<ExpressHandler>[1]);
  } catch (err) {
    console.error('[api/index] Serverless handler failed:', err);
    sendJsonError(
      res,
      500,
      'A server error occurred while processing your request. Please try again.'
    );
  }
}
