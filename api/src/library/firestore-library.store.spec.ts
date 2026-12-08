import type { Firestore } from 'firebase-admin/firestore';
import { describe, expect, it, vi } from 'vitest';
import { FirestoreLibraryStore } from './firestore-library.store.js';

/** Just enough of Firestore: one document, and transactions on it. */
function fakeDb(saved?: object) {
  const snapshot = () => ({ data: () => (saved ? structuredClone(saved) : undefined) });
  const set = vi.fn((_ref: unknown, value: object) => {
    saved = value;
  });
  const db = {
    doc: () => ({ get: async () => snapshot() }),
    runTransaction: (run: (t: object) => unknown) => run({ get: async () => snapshot(), set }),
  };
  return { db: db as unknown as Firestore, set };
}

describe('FirestoreLibraryStore', () => {
  it('starts empty, then keeps changes', async () => {
    const store = new FirestoreLibraryStore(fakeDb().db);
    expect(await store.read()).toEqual({ members: [], entries: [], scale: 10 });

    await store.update((library) => library.members.push({ id: 'a', name: 'Sam' }));
    expect((await store.read()).members).toEqual([{ id: 'a', name: 'Sam' }]);
  });

  it('saves nothing when the change is refused', async () => {
    const { db, set } = fakeDb({ members: [], entries: [] });
    const refused = new FirestoreLibraryStore(db).update(() => {
      throw new Error('That name is already used.');
    });
    await expect(refused).rejects.toThrow('already used');
    expect(set).not.toHaveBeenCalled();
  });
});
