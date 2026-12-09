import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import { firebaseApp } from '../storage/firebase.js';
import { rescaleRatings, type Library } from './library.js';
import { LibraryStore } from './library.store.js';

const empty = (): Library => ({ members: [], entries: [] });

/**
 * Keeps the whole library in one Firestore document. Simple, and enough for a family:
 * a document holds 1 MB, roughly a thousand films.
 */
export class FirestoreLibraryStore extends LibraryStore {
  constructor(private readonly db: Firestore = getFirestore(firebaseApp())) {
    super();
  }

  private get document() {
    return this.db.doc('family/library');
  }

  async read(): Promise<Library> {
    return rescaleRatings(((await this.document.get()).data() as Library | undefined) ?? empty());
  }

  update(change: (library: Library) => void): Promise<Library> {
    return this.db.runTransaction(async (transaction) => {
      const snapshot = await transaction.get(this.document);
      const library = rescaleRatings((snapshot.data() as Library | undefined) ?? empty());
      change(library);
      transaction.set(this.document, library);
      return library;
    });
  }
}
