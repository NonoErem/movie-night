import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EmbeddingsService } from './embeddings.service.js';

const film = (id: number) => ({ id, title: `Film ${id}`, year: 2000, overview: 'A story.', genres: ['Drama'] });

describe('EmbeddingsService', () => {
  let folder: string;

  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), 'embeddings-'));
    vi.stubEnv('EMBEDDINGS_FILE', join(folder, 'embeddings.json'));
    vi.stubEnv('GOOGLE_CLOUD_PROJECT', 'test-project');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    rmSync(folder, { recursive: true, force: true });
  });

  /** A service whose calls to Google are replaced by a fake. */
  const create = (fake: () => Promise<number[]>) => {
    const service = new EmbeddingsService();
    const embed = vi.fn(fake);
    Object.assign(service, { embed });
    return { service, embed };
  };

  it('asks Google once per film and remembers the answer', async () => {
    const first = create(async () => [1, 0]);
    expect((await first.service.vectors([film(1), film(2)])).size).toBe(2);

    const second = create(async () => [0, 1]);
    expect((await second.service.vectors([film(1)])).get(1)).toEqual([1, 0]);
    expect(second.embed).not.toHaveBeenCalled();
  });

  it('gives up quietly when Google fails', async () => {
    const { service, embed } = create(async () => {
      throw new Error('API disabled');
    });
    const films = Array.from({ length: 12 }, (_, i) => film(i + 1));
    expect((await service.vectors(films)).size).toBe(0);
    // Only the first batch is tried.
    expect(embed).toHaveBeenCalledTimes(5);
  });

  it('does nothing without a Google Cloud project', async () => {
    vi.stubEnv('GOOGLE_CLOUD_PROJECT', '');
    const { service, embed } = create(async () => [1]);
    expect((await service.vectors([film(1)])).size).toBe(0);
    expect(embed).not.toHaveBeenCalled();
  });
});
