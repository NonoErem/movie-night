import {
  HttpException,
  HttpStatus,
  Injectable,
  SetMetadata,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';

export interface Limit {
  max: number;
  ms: number;
}

const MINUTE = 60_000;
/** Far more than a person clicks, so only a script reaches it. */
const EVERYTHING: Limit[] = [{ max: 300, ms: MINUTE }];
/** Suggestions can call Google, which costs money. */
export const COSTLY: Limit[] = [
  { max: 30, ms: MINUTE },
  { max: 300, ms: 60 * MINUTE },
];
/** Guessing codes. */
export const GUESSABLE: Limit[] = [{ max: 10, ms: 10 * MINUTE }];

const LIMITS = 'limits';
/** Gives a route its own, tighter limits, on top of the one for everything. */
export const Limited = (limits: Limit[]) => SetMetadata(LIMITS, limits);

/**
 * Counts each signed-in account's requests. Must run after the sign-in guard. The counts live in
 * memory, which is enough for a single instance. Without sign-in there is nothing to count.
 */
@Injectable()
export class RateLimitGuard implements CanActivate {
  private readonly counts = new Map<string, { count: number; until: number }>();

  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const { email } = context.switchToHttp().getRequest<{ email?: string }>();
    if (!email) return true;

    const route = this.reflector.get<Limit[] | undefined>(LIMITS, context.getHandler());
    const name = `${context.getClass().name}.${context.getHandler().name}`;
    this.count(`${email}`, EVERYTHING);
    if (route) this.count(`${email} ${name}`, route);
    return true;
  }

  private count(key: string, limits: Limit[]): void {
    const now = Date.now();
    for (const { max, ms } of limits) {
      const id = `${key} ${ms}`;
      let window = this.counts.get(id);
      if (!window || now >= window.until) {
        window = { count: 0, until: now + ms };
        this.counts.set(id, window);
      }
      if (++window.count > max) {
        throw new HttpException('Too many requests. Wait a little and try again.', HttpStatus.TOO_MANY_REQUESTS);
      }
    }
  }
}
