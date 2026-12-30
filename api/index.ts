import type { IncomingMessage, ServerResponse } from 'http';
import { createApiApp } from '../server.ts';

// Reuse a single Express app instance across warm serverless invocations
const app = createApiApp();

export default function handler(
  req: IncomingMessage & { url?: string },
  res: ServerResponse
) {
  // Ensure Express always receives the /api/* path even when rewritten by Vercel
  if (req.url && !req.url.startsWith('/api')) {
    req.url = `/api${req.url.startsWith('/') ? '' : '/'}${req.url}`;
  }
  return app(req as Parameters<typeof app>[0], res as Parameters<typeof app>[1]);
}
