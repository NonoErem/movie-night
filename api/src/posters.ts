/** Adds posters to films saved before the app kept them. Changes nothing else. */
import { existsSync } from 'node:fs';
import { FilmsService } from './films/films.service.js';
import { FileLibraryStore } from './library/file-library.store.js';
import { FirestoreLibraryStore } from './library/firestore-library.store.js';
import { storageKind } from './storage/storage.kind.js';

if (existsSync('.env')) process.loadEnvFile('.env');
if (!process.env.TMDB_READ_TOKEN) throw new Error('Set TMDB_READ_TOKEN in .env.');

const store = storageKind() === 'firestore' ? new FirestoreLibraryStore() : new FileLibraryStore();
const films = new FilmsService();

const found = new Map<number, string>();
for (const { film } of (await store.read()).entries) {
  if (film.posterUrl) continue;
  const url = await films.posterFor(film);
  if (url) found.set(film.id, url);
}
const saved = await store.update((library) => {
  for (const { film } of library.entries) {
    const url = found.get(film.id);
    if (url) film.posterUrl = url;
  }
});
console.log(`${saved.entries.filter((e) => e.film.posterUrl).length} of ${saved.entries.length} films have a poster.`);
