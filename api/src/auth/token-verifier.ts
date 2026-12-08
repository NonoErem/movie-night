import { Injectable } from '@nestjs/common';
import { getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

/** Checks that a token really was issued by Firebase for this project. */
@Injectable()
export class TokenVerifier {
  async verify(token: string, projectId: string): Promise<{ email?: string; email_verified?: boolean }> {
    const app = getApps()[0] ?? initializeApp({ projectId });
    return getAuth(app).verifyIdToken(token);
  }
}
