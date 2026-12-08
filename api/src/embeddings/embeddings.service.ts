import { Injectable, Logger } from '@nestjs/common';
import { GoogleAuth } from 'google-auth-library';
import type { Film } from '../films/film.js';
import { FileVectorStore, VectorStore, type Vectors } from './vector.store.js';

export type { Vectors };

const MODEL = 'gemini-embedding-001';
const LOCATION = 'us-central1';
const DIMENSIONS = 768;
/** The model takes one text per request, so a few are sent at a time. */
const PARALLEL = 5;
const TIMEOUT_MS = 10_000;

/** Only facts about the film are sent to Google: never names or ratings. */
const describe = (film: Film) =>
  `${film.title} (${film.year ?? 'unknown year'}). Genres: ${film.genres.join(', ')}. ${film.overview}`;

/**
 * Asks Gemini to turn film descriptions into vectors, and saves them
 * so each film is only sent once. Does nothing unless GOOGLE_CLOUD_PROJECT is set.
 */
@Injectable()
export class EmbeddingsService {
  private readonly logger = new Logger(EmbeddingsService.name);
  private readonly auth = new GoogleAuth({ scopes: 'https://www.googleapis.com/auth/cloud-platform' });

  constructor(private readonly store: VectorStore = new FileVectorStore()) {}

  /** Vectors for as many of the films as possible. Never throws because of Google. */
  async vectors(films: Film[]): Promise<Vectors> {
    const project = process.env.GOOGLE_CLOUD_PROJECT;
    if (!project) return new Map();

    try {
      const known = await this.store.load(MODEL, films.map((film) => film.id));
      const added: Vectors = new Map();
      const missing = films.filter((film) => !known.has(film.id));
      for (let start = 0; start < missing.length; start += PARALLEL) {
        const batch = missing.slice(start, start + PARALLEL);
        const results = await Promise.allSettled(
          batch.map(async (film) => {
            added.set(film.id, await this.embed(project, describe(film)));
          }),
        );
        const failure = results.find((result) => result.status === 'rejected');
        if (failure) {
          this.logger.warn(`Gemini is not available, using genres: ${(failure.reason as Error).message}`);
          break;
        }
      }
      if (added.size) await this.store.save(MODEL, added);
      return new Map([...known, ...added]);
    } catch (error) {
      this.logger.warn(`Could not use saved vectors, using genres: ${(error as Error).message}`);
      return new Map();
    }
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
}
