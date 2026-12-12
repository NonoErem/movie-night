import { ForbiddenException, Injectable } from '@nestjs/common';
import { createHash, timingSafeEqual } from 'node:crypto';
import { AccessStore } from './access.store.js';
import { signInSettings } from './sign-in.settings.js';

/** How long the joined list is remembered, so not every request reads the database. */
const CACHE_MS = 60_000;

const digest = (text: string) => createHash('sha256').update(text).digest();

/** Who may use the app: the listed emails, plus those who joined with the invite link. */
@Injectable()
export class AccessService {
  private readonly settings = signInSettings();
  private joined?: { emails: Set<string>; until: number };

  constructor(private readonly store: AccessStore) {}

  async isAllowed(email: string): Promise<boolean> {
    if (this.settings?.allowed.has(email)) return true;
    if (!this.joined || Date.now() > this.joined.until) {
      this.joined = { emails: new Set(await this.store.list()), until: Date.now() + CACHE_MS };
    }
    return this.joined.emails.has(email);
  }

  async join(email: string, code: unknown): Promise<void> {
    if (!this.settings || (await this.isAllowed(email))) return;
    const { inviteCode } = this.settings;
    // Compared in constant time, so the code cannot be guessed a letter at a time.
    if (!inviteCode || typeof code !== 'string' || !timingSafeEqual(digest(code), digest(inviteCode))) {
      throw new ForbiddenException('That invite link is not valid.');
    }
    await this.admit(email);
  }

  /** Lets someone in who showed a valid code: the invite code, or a group's. Same limit on people. */
  async admit(email: string): Promise<void> {
    if (!this.settings || (await this.isAllowed(email))) return;
    const { allowed, maxPeople } = this.settings;
    if (!(await this.store.add(email, maxPeople - allowed.size))) {
      throw new ForbiddenException(`Movie Night is full: ${maxPeople} people already use it.`);
    }
    this.joined = undefined;
  }
}
