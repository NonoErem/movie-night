import { ForbiddenException, type ExecutionContext } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { SameOriginGuard } from './same-origin.guard.js';

const check = (method: string, headers: Record<string, string>) =>
  new SameOriginGuard().canActivate({
    switchToHttp: () => ({ getRequest: () => ({ method, headers }) }),
  } as unknown as ExecutionContext);

describe('SameOriginGuard', () => {
  const host = 'movie-night.example.app';

  it('lets our own pages change things', () => {
    expect(check('POST', { host, origin: `https://${host}` })).toBe(true);
    expect(check('PUT', { host, origin: `https://${host}`, 'sec-fetch-site': 'same-origin' })).toBe(true);
    expect(check('DELETE', { host })).toBe(true);
  });

  it('refuses other sites, other ports and sibling subdomains', () => {
    expect(() => check('POST', { host, origin: 'https://evil.example' })).toThrow(ForbiddenException);
    expect(() => check('POST', { host, origin: `https://${host}:8443` })).toThrow(ForbiddenException);
    expect(() => check('POST', { host, origin: `https://evil.${host}` })).toThrow(ForbiddenException);
    expect(() => check('POST', { host, 'sec-fetch-site': 'same-site' })).toThrow(ForbiddenException);
    expect(() => check('POST', { host, origin: 'not an address' })).toThrow(ForbiddenException);
  });

  it('does not stand in the way of reads', () => {
    expect(check('GET', { host, origin: 'https://evil.example', 'sec-fetch-site': 'cross-site' })).toBe(true);
  });
});
