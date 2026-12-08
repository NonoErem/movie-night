import { getApps, initializeApp, type App } from 'firebase-admin/app';

/** The one Firebase app, shared by sign-in and storage. */
export function firebaseApp(projectId = process.env.GOOGLE_CLOUD_PROJECT): App {
  return getApps()[0] ?? initializeApp({ projectId });
}
