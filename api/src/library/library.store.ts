import type { Library } from './library.js';

/** Where the library is kept. */
export abstract class LibraryStore {
  abstract read(): Promise<Library>;

  /**
   * Applies a change and saves it, with no other change slipping in between.
   * Throwing inside `change` saves nothing. It may be run more than once.
   */
  abstract update(change: (library: Library) => void): Promise<Library>;
}
