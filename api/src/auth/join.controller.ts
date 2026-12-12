import { Body, Controller, ForbiddenException, HttpCode, Post, Req } from '@nestjs/common';
import { LibraryService } from '../library/library.service.js';
import { AccessService } from './access.service.js';
import { SignedInOnly } from './auth.guard.js';
import { GUESSABLE, Limited } from './rate-limit.guard.js';

@Controller('join')
export class JoinController {
  constructor(
    private readonly access: AccessService,
    private readonly library: LibraryService,
  ) {}

  /**
   * For someone signed in with Google who holds the invite code, or a group's code from a group link.
   * A group code only lets them in: they join the group itself once they have chosen a name.
   */
  @SignedInOnly()
  @Limited(GUESSABLE)
  @Post()
  @HttpCode(204)
  async join(@Req() request: { email?: string }, @Body() body?: { code?: unknown; group?: unknown }): Promise<void> {
    if (!request.email) return;
    if (body?.group === undefined) return this.access.join(request.email, body?.code);
    if (!(await this.library.hasGroupCode(body.group))) throw new ForbiddenException('That group link is not valid.');
    await this.access.admit(request.email);
  }
}
