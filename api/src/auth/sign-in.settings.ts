export interface SignInSettings {
  apiKey: string;
  projectId: string;
  authDomain: string;
  /** Lowercase email addresses that may use the app. */
  allowed: Set<string>;
}

/**
 * Sign-in is on when FIREBASE_API_KEY is set. A half-finished setup stops the API,
 * so that it can never run open by mistake.
 */
export function signInSettings(env = process.env): SignInSettings | null {
  const apiKey = env.FIREBASE_API_KEY?.trim();
  if (!apiKey) {
    if (env.NODE_ENV === 'production') {
      throw new Error('Set FIREBASE_API_KEY: sign-in is required in production.');
    }
    return null;
  }

  const projectId = env.GOOGLE_CLOUD_PROJECT?.trim();
  const emails = (env.ALLOWED_EMAILS ?? '').split(',').map((e) => e.trim().toLowerCase());
  const allowed = new Set(emails.filter(Boolean));
  if (!projectId || !allowed.size) {
    throw new Error('Sign-in needs GOOGLE_CLOUD_PROJECT and ALLOWED_EMAILS.');
  }
  return { apiKey, projectId, authDomain: `${projectId}.firebaseapp.com`, allowed };
}
