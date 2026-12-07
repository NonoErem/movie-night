import { Injectable, Logger } from '@nestjs/common';
import { GoogleAuth } from 'google-auth-library';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import type { Film } from '../films/film.js';

const MODEL = 'gemini-embedding-001';
const LOCATION = 'us-central1';
const DIMENSIONS = 768;
/** The model takes one text per request, so a few are sent at a time. */
const PARALLEL = 5;
const TIMEOUT_MS = 10_000;

/** A film id mapped to the numbers describing what the film is about. */
export type Vectors = Map<number, number[]>;

interface Cache {
  model: string;
  vectors: Record<string, number[]>;
}

/** Only facts about the film are sent to Google: never names or ratings. */
const describe = (film: Film) =>
  `${film.title} (${film.year ?? 'unknown year'}). Genres: ${film.genres.join(', ')}. ${film.overview}`;

/**
 * Asks Gemini to turn film descriptions into vectors, and keeps them in a local file
 * so each film is only sent once. Does nothing unless GOOGLE_CLOUD_PROJECT is set.
 */
@Injectable()
export class EmbeddingsService {
  private readonly logger = new Logger(EmbeddingsService.name);
  private readonly path = resolve(process.env.EMBEDDINGS_FILE ?? 'data/embeddings.json');
  private readonly auth = new GoogleAuth({ scopes: 'https://www.googleapis.com/auth/cloud-platform' });

  /** Vectors for as many of the films as possible. Never throws because of Google. */
  async vectors(films: Film[]): Promise<Vectors> {
    const project = process.env.GOOGLE_CLOUD_PROJECT;
    if (!project) return new Map();

    const cache = this.read();
    const missing = films.filter((film) => !cache.vectors[film.id]);
    let added = 0;
    for (let start = 0; start < missing.length; start += PARALLEL) {
      const batch = missing.slice(start, start + PARALLEL);
      const results = await Promise.allSettled(
        batch.map(async (film) => {
          cache.vectors[film.id] = await this.embed(project, describe(film));
          added++;
        }),
      );
      const failure = results.find((result) => result.status === 'rejected');
      if (failure) {
        this.logger.warn(`Gemini is not available, using genres: ${(failure.reason as Error).message}`);
        break;
      }
    }
    if (added) this.write(cache);

    return new Map(
      films.flatMap((film) => (cache.vectors[film.id] ? [[film.id, cache.vectors[film.id]]] : [])),
    );
  }

  protected async embed(project: string, text: string): Promise<number[]> {
    const { data } = await this.auth.request<{ predictions: { embeddings: { values: number[] } }[] }>({
      url:
        `https://${LOCATION}-aiplatform.googleapis.com/v1/projects/${project}` +
        `/locations/${LOCATION}/publishers/google/models/${MODEL}:predict`,
      method: 'POST',
      timeout: TIMEOUT_MS,
      data: {
        instances: [{ content: text, task_type: 'SEMANTIC_SIMILARITY' }],
        parameters: { outputDimensionality: DIMENSIONS },
      },
    });
    return data.predictions[0].embeddings.values;
  }

  private read(): Cache {
    const empty = { model: MODEL, vectors: {} };
    if (!existsSync(this.path)) return empty;
    const cache = JSON.parse(readFileSync(this.path, 'utf8')) as Cache;
    // Vectors from different models cannot be compared.
    return cache.model === MODEL ? cache : empty;
  }

  private write(cache: Cache): void {
    mkdirSync(dirname(this.path), { recursive: true });
    const temporary = `${this.path}.tmp`;
    writeFileSync(temporary, JSON.stringify(cache));
    renameSync(temporary, this.path);
  }
}
