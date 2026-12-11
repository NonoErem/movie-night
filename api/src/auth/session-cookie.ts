import type { CookieOptions } from 'express';

/** Firebase allows 14 days at most. After that, the person signs in with Google again. */
export const SESSION_MS = 14 * 24 * 60 * 60 * 1000;

/**
 * Online, the "__Host-" prefix makes browsers refuse the cookie unless it is secure, has no
 * Domain and covers the whole site, so no other address can set or overwrite it.
 */
export const sessionCookieName = (env = process.env) => (env.NODE_ENV === 'production' ? '__Host-session' : 'session');

/**
 * HttpOnly: scripts on the page cannot read it, so a script slipped into the page cannot steal it.
 * SameSite=Strict: other sites cannot make the browser send it.
 */
export function sessionCookieOptions(env = process.env): CookieOptions {
  return { httpOnly: true, secure: env.NODE_ENV === 'production', sameSite: 'strict', path: '/', maxAge: SESSION_MS };
}

/** Finds one cookie in the Cookie header, without a library. */
export function readCookie(header: string | undefined, name: string): string {
  for (const part of (header ?? '').split(';')) {
    const at = part.indexOf('=');
    if (at > 0 && part.slice(0, at).trim() === name) return part.slice(at + 1).trim();
  }
  return '';
}
