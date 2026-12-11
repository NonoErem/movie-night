import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Logger,
  NotFoundException,
  Post,
  Req,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import type { Response } from 'express';
import { Public, SignedInOnly } from './auth.guard.js';
import { SESSION_MS, sessionCookieName, sessionCookieOptions } from './session-cookie.js';
import { signInSettings } from './sign-in.settings.js';
import { TokenVerifier } from './token-verifier.js';

/** Google's tokens are about 1 KB. */
const MAX_TOKEN_LENGTH = 4096;

@Controller('session')
export class SessionController {
  private readonly logger = new Logger(SessionController.name);

  constructor(private readonly tokens: TokenVerifier) {}

  /**
   * Swaps the token from a Google sign-in for a session cookie. The browser then forgets the token:
   * from here on it holds nothing a script could read.
   */
  @Public()
  @Post()
  async start(@Body() body: { idToken?: unknown } | undefined, @Res({ passthrough: true }) response: Response) {
    const settings = signInSettings();
    if (!settings) throw new NotFoundException('Sign-in is off.');
    const idToken = body?.idToken;
    if (typeof idToken !== 'string' || !idToken || idToken.length > MAX_TOKEN_LENGTH) {
      throw new BadRequestException('Send the sign-in token.');
    }
    try {
      const user = await this.tokens.verifyIdToken(idToken, settings.projectId);
      const email = user.email_verified ? user.email?.toLowerCase() : undefined;
      if (!email) throw new Error('The Google account has no verified email.');
      const session = await this.tokens.createSession(idToken, settings.projectId, SESSION_MS);
      response.cookie(sessionCookieName(), session, sessionCookieOptions());
      return { email };
    } catch (error) {
      this.logger.warn(`Session refused: ${(error as Error).message}`);
      throw new UnauthorizedException('Sign-in did not work. Try again.');
    }
  }

  /** Who the cookie belongs to, so the page knows whether to show the sign-in button. */
  @SignedInOnly()
  @Get()
  who(@Req() request: { email?: string }) {
    return { email: request.email };
  }

  @Public()
  @Delete()
  @HttpCode(204)
  end(@Res({ passthrough: true }) response: Response): void {
    const { maxAge: _ignored, ...options } = sessionCookieOptions();
    response.clearCookie(sessionCookieName(), options);
  }
}
