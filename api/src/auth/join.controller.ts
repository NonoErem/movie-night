import { Body, Controller, HttpCode, Post, Req } from '@nestjs/common';
import { AccessService } from './access.service.js';
import { SignedInOnly } from './auth.guard.js';
import { GUESSABLE, Limited } from './rate-limit.guard.js';

@Controller('join')
export class JoinController {
  constructor(private readonly access: AccessService) {}

  /** For someone signed in with Google who holds the invite code. */
  @SignedInOnly()
  @Limited(GUESSABLE)
  @Post()
  @HttpCode(204)
  async join(@Req() request: { email?: string }, @Body() body?: { code?: unknown }): Promise<void> {
    if (request.email) await this.access.join(request.email, body?.code);
  }
}
