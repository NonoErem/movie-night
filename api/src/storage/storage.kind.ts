/**
 * Where data is kept: a local file, or Firestore when STORAGE=firestore.
 * Online, local files are lost at each restart, so production insists on Firestore.
 */
export function storageKind(env = process.env): 'file' | 'firestore' {
  if (env.STORAGE?.trim() === 'firestore') {
    if (!env.GOOGLE_CLOUD_PROJECT) throw new Error('Firestore needs GOOGLE_CLOUD_PROJECT.');
    return 'firestore';
  }
  if (env.NODE_ENV === 'production') {
    throw new Error('Set STORAGE=firestore: local files are not kept in production.');
  }
  return 'file';
}
