import { describe, expect, it } from 'vitest';
import { policyFor } from './security-headers.js';

describe('Content policy', () => {
  it('allows only our scripts and Google sign-in on our pages', () => {
    for (const path of ['/', '/tonight', '/api/library', '/main-ABC.js']) {
      expect(policyFor(path)).toContain("script-src 'self' https://apis.google.com;");
    }
  });

  it("leaves Google's sign-in pages their inline scripts, but not framing by other sites", () => {
    const policy = policyFor('/__/auth/handler');
    expect(policy).not.toContain('script-src');
    expect(policy).toContain("frame-ancestors 'self'");
  });
});
