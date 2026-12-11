import type { NestExpressApplication } from '@nestjs/platform-express';
import type { NextFunction, Request, Response } from 'express';
import { signInSettings } from './sign-in.settings.js';

/** Sign-in forms are tiny. This route is open to anyone, so it must not hold whatever it is sent. */
const MAX_BODY_BYTES = 64 * 1024;

/**
 * Shows Firebase's sign-in pages (/__/...) from the app's own address. Phone browsers
 * keep storage apart per site, so sign-in on a second address loses track of itself.
 * Active only when AUTH_DOMAIN is set.
 * https://firebase.google.com/docs/auth/web/redirect-best-practices
 */
export function serveAuthPages(app: NestExpressApplication, env = process.env): void {
  const settings = signInSettings(env);
  if (!settings || !env.AUTH_DOMAIN) return;
  // Always this one host, whatever the request says.
  const upstream = `https://${settings.projectId}.firebaseapp.com`;

  app.use(async (request: Request, response: Response, next: NextFunction) => {
    if (!request.path.startsWith('/__/') || !['GET', 'HEAD', 'POST'].includes(request.method)) {
      next();
      return;
    }
    try {
      const chunks: Buffer[] = [];
      if (request.method === 'POST') {
        let received = 0;
        for await (const chunk of request) {
          received += (chunk as Buffer).length;
          if (received > MAX_BODY_BYTES) {
            response.status(413).set('Connection', 'close').send('Too large.');
            return;
          }
          chunks.push(chunk as Buffer);
        }
      }
      const type = request.headers['content-type'];
      const reply = await fetch(upstream + request.originalUrl, {
        method: request.method,
        headers: type ? { 'content-type': type } : {},
        body: chunks.length ? Buffer.concat(chunks) : undefined,
        redirect: 'manual',
        signal: AbortSignal.timeout(10_000),
      });
      for (const name of ['content-type', 'cache-control', 'location']) {
        const value = reply.headers.get(name);
        if (value) response.setHeader(name, value);
      }
      response.status(reply.status).send(Buffer.from(await reply.arrayBuffer()));
    } catch {
      response.status(502).send('Sign-in is not responding. Try again.');
    }
  });
}
