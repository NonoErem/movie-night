import type { NestExpressApplication } from '@nestjs/platform-express';
import type { NextFunction, Request, Response } from 'express';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';

/**
 * Serves the built website from the API, so online there is a single service.
 * Does nothing in development, where Angular's own server shows the pages.
 */
export function serveWeb(app: NestExpressApplication, folder = process.env.WEB_DIR): void {
  if (!folder) return;
  const root = resolve(folder);
  const index = join(root, 'index.html');
  if (!existsSync(index)) throw new Error(`No website found in ${root}.`);

  app.useStaticAssets(root);
  // Addresses such as /tonight belong to the website, which decides what to show.
  app.use((request: Request, response: Response, next: NextFunction) => {
    const page = request.method === 'GET' && !/^\/api(\/|$)/.test(request.path) && request.accepts('html');
    if (page) response.sendFile(index);
    else next();
  });
}
