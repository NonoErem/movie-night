import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { SAMPLE_FILMS } from '../films/sample-films.js';
import { rescaleRatings, type Library } from './library.js';
import { LibraryStore } from './library.store.js';

/** Keeps the library in a local JSON file. */
export class FileLibraryStore extends LibraryStore {
  private readonly path = resolve(process.env.LIBRARY_FILE ?? 'data/library.json');

  async read(): Promise<Library> {
    return this.readFile();
  }

  /** Nothing here waits, so two requests cannot interleave a read and a write. */
  async update(change: (library: Library) => void): Promise<Library> {
    const library = this.readFile();
    change(library);
    mkdirSync(dirname(this.path), { recursive: true });
    // Write beside the file, then rename, so a crash cannot leave half a file.
    const temporary = `${this.path}.tmp`;
    writeFileSync(temporary, JSON.stringify(library, null, 2));
    renameSync(temporary, this.path);
    return library;
  }

  private readFile(): Library {
    if (!existsSync(this.path)) {
      return rescaleRatings({ members: [], entries: [] });
    }
    const library = JSON.parse(readFileSync(this.path, 'utf8')) as Library;
    // Films saved before genres existed get them filled in.
    for (const { film } of library.entries) {
      film.genres ??= SAMPLE_FILMS.find((sample) => sample.id === film.id)?.genres ?? [];
    }
    return rescaleRatings(library);
  }
}
