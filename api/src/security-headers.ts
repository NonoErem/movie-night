import type { NestExpressApplication } from '@nestjs/platform-express';
import type { NextFunction, Request, Response } from 'express';

/**
 * Only our own scripts may run. A script slipped into a page (the usual attack on a website) is
 * then refused by the browser. Google's sign-in needs a few addresses:
 * - apis.google.com: the script Firebase's sign-in loads
 * - googleapis.com: the sign-in calls it makes, and the frames it opens
 * - firebaseapp.com: the sign-in pages, when not served from our own address
 * - accounts.google.com: the Google sign-in frame
 * Styles keep 'unsafe-inline' because Angular writes each component's styles into the page.
 */
export const CONTENT_POLICY = [
  "default-src 'self'",
  "script-src 'self' https://apis.google.com",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: https://image.tmdb.org",
  "connect-src 'self' https://*.googleapis.com https://*.firebaseapp.com",
  "frame-src 'self' https://*.firebaseapp.com https://*.googleapis.com https://accounts.google.com",
  "font-src 'self'",
  "form-action 'self'",
  "frame-ancestors 'self'",
  "object-src 'none'",
  "base-uri 'self'",
].join('; ');

/**
 * Google's own sign-in pages (/__/auth/..., see auth-pages.ts) run small inline scripts, which the
 * policy above would block. They are Google's code, not ours, so they only get the framing rules.
 */
const SIGN_IN_PAGES_POLICY = "frame-ancestors 'self'; object-src 'none'; base-uri 'self'";

export const policyFor = (path: string) => (path.startsWith('/__/') ? SIGN_IN_PAGES_POLICY : CONTENT_POLICY);

/** Tells browsers to be strict: no framing by other sites, no guessing file types, only our scripts. */
export function securityHeaders(app: NestExpressApplication): void {
  app.disable('x-powered-by');
  app.use((request: Request, response: Response, next: NextFunction) => {
    response.set({
      'Content-Security-Policy': policyFor(request.path),
      'X-Frame-Options': 'SAMEORIGIN',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      'Strict-Transport-Security': 'max-age=31536000',
    });
    next();
  });
}
