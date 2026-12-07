import { Injectable } from '@nestjs/common';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { SAMPLE_FILMS } from '../films/sample-films.js';
import type { Library } from './library.js';

/**
 * Keeps the library in a local JSON file. Swap this class for a Firestore one later.
 * Calls are synchronous, so two requests cannot interleave a read and a write.
 */
@Injectable()
export class LibraryStore {
  private readonly path = resolve(process.env.LIBRARY_FILE ?? 'data/library.json');

  read(): Library {
    if (!existsSync(this.path)) {
      return { members: [], entries: [] };
    }
    const library = JSON.parse(readFileSync(this.path, 'utf8')) as Library;
    // Films saved before genres existed get them filled in.
    for (const { film } of library.entries) {
      film.genres ??= SAMPLE_FILMS.find((sample) => sample.id === film.id)?.genres ?? [];
    }
    return library;
  }

  write(library: Library): void {
    mkdirSync(dirname(this.path), { recursive: true });
    // Write beside the file, then rename, so a crash cannot leave half a file.
    const temporary = `${this.path}.tmp`;
    writeFileSync(temporary, JSON.stringify(library, null, 2));
    renameSync(temporary, this.path);
  }
}
