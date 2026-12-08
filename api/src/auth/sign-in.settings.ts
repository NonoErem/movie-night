export interface SignInSettings {
  apiKey: string;
  projectId: string;
  authDomain: string;
  /** Lowercase email addresses that may use the app. */
  allowed: Set<string>;
  /** Lets others join through a link. Without it, only the listed emails get in. */
  inviteCode?: string;
  /** Listed and invited people together. */
  maxPeople: number;
}

const MAX_PEOPLE = 10;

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
  const inviteCode = env.INVITE_CODE?.trim() || undefined;
  if (inviteCode && inviteCode.length < 16) {
    throw new Error('INVITE_CODE must have at least 16 characters, so it cannot be guessed.');
  }
  // Online this is the app's own host name: see auth-pages.ts.
  const authDomain = env.AUTH_DOMAIN?.trim() || `${projectId}.firebaseapp.com`;
  return { apiKey, projectId, authDomain, allowed, inviteCode, maxPeople: MAX_PEOPLE };
}
