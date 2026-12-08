import { getFirestore } from 'firebase-admin/firestore';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { firebaseApp } from '../storage/firebase.js';

/** A film id mapped to the numbers describing what the film is about. */
export type Vectors = Map<number, number[]>;

/** Remembers vectors, so each film is only paid for once. */
export abstract class VectorStore {
  /** Those of the given films that are saved. Vectors from another model do not count. */
  abstract load(model: string, ids: number[]): Promise<Vectors>;
  abstract save(model: string, vectors: Vectors): Promise<void>;
}

interface CacheFile {
  model: string;
  vectors: Record<string, number[]>;
}

export class FileVectorStore extends VectorStore {
  private readonly path = resolve(process.env.EMBEDDINGS_FILE ?? 'data/embeddings.json');

  async load(model: string, ids: number[]): Promise<Vectors> {
    const { vectors } = this.read(model);
    return new Map(ids.flatMap((id) => (vectors[id] ? [[id, vectors[id]]] : [])));
  }

  async save(model: string, added: Vectors): Promise<void> {
    const cache = this.read(model);
    for (const [id, vector] of added) cache.vectors[id] = vector;
    mkdirSync(dirname(this.path), { recursive: true });
    const temporary = `${this.path}.tmp`;
    writeFileSync(temporary, JSON.stringify(cache));
    renameSync(temporary, this.path);
  }

  private read(model: string): CacheFile {
    const empty = { model, vectors: {} };
    if (!existsSync(this.path)) return empty;
    const cache = JSON.parse(readFileSync(this.path, 'utf8')) as CacheFile;
    return cache.model === model ? cache : empty;
  }
}

/** One document per film, in the "embeddings" collection. */
export class FirestoreVectorStore extends VectorStore {
  private readonly db = getFirestore(firebaseApp());

  async load(model: string, ids: number[]): Promise<Vectors> {
    if (!ids.length) return new Map();
    const documents = await this.db.getAll(...ids.map((id) => this.db.doc(`embeddings/${id}`)));
    return new Map(
      documents.flatMap((document) => {
        const data = document.data();
        return data?.model === model ? [[Number(document.id), data.values as number[]]] : [];
      }),
    );
  }

  async save(model: string, vectors: Vectors): Promise<void> {
    await Promise.all(
      [...vectors].map(([id, values]) => this.db.doc(`embeddings/${id}`).set({ model, values })),
    );
  }
}
