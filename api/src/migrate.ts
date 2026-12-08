/** Copies the local data into Firestore, once. The local files are left as they are. */
import { existsSync, readFileSync } from 'node:fs';
import { FirestoreVectorStore } from './embeddings/vector.store.js';
import { FileLibraryStore } from './library/file-library.store.js';
import { FirestoreLibraryStore } from './library/firestore-library.store.js';

if (existsSync('.env')) process.loadEnvFile('.env');
if (!process.env.GOOGLE_CLOUD_PROJECT) throw new Error('Set GOOGLE_CLOUD_PROJECT in .env.');

const local = await new FileLibraryStore().read();
const remote = new FirestoreLibraryStore();

const saved = await remote.update((library) => {
  if (library.members.length || library.entries.length) {
    throw new Error('Firestore already holds a library, so nothing was copied.');
  }
  library.members = local.members;
  library.entries = local.entries;
});
console.log(`Copied ${saved.members.length} members and ${saved.entries.length} films.`);

const vectorFile = process.env.EMBEDDINGS_FILE ?? 'data/embeddings.json';
if (existsSync(vectorFile)) {
  const cache = JSON.parse(readFileSync(vectorFile, 'utf8')) as { model: string; vectors: Record<string, number[]> };
  const vectors = new Map(Object.entries(cache.vectors).map(([id, v]) => [Number(id), v]));
  await new FirestoreVectorStore().save(cache.model, vectors);
  console.log(`Copied ${vectors.size} film vectors.`);
}
