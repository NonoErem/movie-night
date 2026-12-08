import { getFirestore } from 'firebase-admin/firestore';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { firebaseApp } from '../storage/firebase.js';

/** The people who joined with the invite link. */
export abstract class AccessStore {
  abstract list(): Promise<string[]>;

  /** Adds someone unless `limit` people have already joined. True if they are on the list. */
  abstract add(email: string, limit: number): Promise<boolean>;
}

/** The new list, or null when there is no room. */
function withPerson(emails: string[], email: string, limit: number): string[] | null {
  if (emails.includes(email)) return emails;
  return emails.length < limit ? [...emails, email] : null;
}

export class FileAccessStore extends AccessStore {
  private readonly path = resolve(process.env.ACCESS_FILE ?? 'data/access.json');

  async list(): Promise<string[]> {
    return this.read();
  }

  async add(email: string, limit: number): Promise<boolean> {
    const emails = withPerson(this.read(), email, limit);
    if (!emails) return false;
    mkdirSync(dirname(this.path), { recursive: true });
    const temporary = `${this.path}.tmp`;
    writeFileSync(temporary, JSON.stringify({ emails }, null, 2));
    renameSync(temporary, this.path);
    return true;
  }

  private read(): string[] {
    return existsSync(this.path) ? (JSON.parse(readFileSync(this.path, 'utf8')) as { emails: string[] }).emails : [];
  }
}

/** The document `family/access`. A transaction stops two people taking the last place. */
export class FirestoreAccessStore extends AccessStore {
  private readonly db = getFirestore(firebaseApp());

  async list(): Promise<string[]> {
    return ((await this.db.doc('family/access').get()).data()?.emails as string[] | undefined) ?? [];
  }

  add(email: string, limit: number): Promise<boolean> {
    const document = this.db.doc('family/access');
    return this.db.runTransaction(async (transaction) => {
      const current = ((await transaction.get(document)).data()?.emails as string[] | undefined) ?? [];
      const emails = withPerson(current, email, limit);
      if (!emails) return false;
      transaction.set(document, { emails });
      return true;
    });
  }
}
