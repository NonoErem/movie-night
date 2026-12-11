import { Injectable } from '@nestjs/common';
import { getAuth } from 'firebase-admin/auth';
import { firebaseApp } from '../storage/firebase.js';

export interface Verified {
  email?: string;
  email_verified?: boolean;
}

/** Checks Firebase's signatures, and swaps a fresh Google sign-in for a longer-lived session. */
@Injectable()
export class TokenVerifier {
  /** A token the browser got from Google a moment ago. Used once, to start a session. */
  async verifyIdToken(token: string, projectId: string): Promise<Verified> {
    return getAuth(firebaseApp(projectId)).verifyIdToken(token);
  }

  /** The session cookie's contents, as issued by Firebase for this project. */
  async createSession(idToken: string, projectId: string, expiresInMs: number): Promise<string> {
    return getAuth(firebaseApp(projectId)).createSessionCookie(idToken, { expiresIn: expiresInMs });
  }

  async verifySession(cookie: string, projectId: string): Promise<Verified> {
    return getAuth(firebaseApp(projectId)).verifySessionCookie(cookie);
  }
}
