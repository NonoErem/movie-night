import type { Provider } from '@nestjs/common';
import { FileVectorStore, FirestoreVectorStore, VectorStore } from '../embeddings/vector.store.js';
import { FileLibraryStore } from '../library/file-library.store.js';
import { FirestoreLibraryStore } from '../library/firestore-library.store.js';
import { LibraryStore } from '../library/library.store.js';
import { storageKind } from './storage.kind.js';

export const storageProviders: Provider[] = [
  {
    provide: LibraryStore,
    useFactory: () => (storageKind() === 'firestore' ? new FirestoreLibraryStore() : new FileLibraryStore()),
  },
  {
    provide: VectorStore,
    useFactory: () => (storageKind() === 'firestore' ? new FirestoreVectorStore() : new FileVectorStore()),
  },
];
