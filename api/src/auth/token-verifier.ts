import { Injectable } from '@nestjs/common';
import { getAuth } from 'firebase-admin/auth';
import { firebaseApp } from '../storage/firebase.js';

/** Checks that a token really was issued by Firebase for this project. */
@Injectable()
export class TokenVerifier {
  async verify(token: string, projectId: string): Promise<{ email?: string; email_verified?: boolean }> {
    return getAuth(firebaseApp(projectId)).verifyIdToken(token);
  }
}
