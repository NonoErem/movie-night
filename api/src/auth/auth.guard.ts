import {
  ForbiddenException,
  Injectable,
  Logger,
  SetMetadata,
  UnauthorizedException,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AccessService } from './access.service.js';
import { readCookie, sessionCookieName } from './session-cookie.js';
import { signInSettings } from './sign-in.settings.js';
import { TokenVerifier } from './token-verifier.js';

const PUBLIC = 'public';
/** Marks a route that needs no sign-in. */
export const Public = () => SetMetadata(PUBLIC, true);
const SIGNED_IN_ONLY = 'signed-in-only';
/** Marks a route open to any verified Google account, on the list or not. */
export const SignedInOnly = () => SetMetadata(SIGNED_IN_ONLY, true);

/** Applied to every route: only people with access get through. */
@Injectable()
export class AuthGuard implements CanActivate {
  private readonly logger = new Logger(AuthGuard.name);
  private readonly settings = signInSettings();

  constructor(
    private readonly reflector: Reflector,
    private readonly tokens: TokenVerifier,
    private readonly access: AccessService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (!this.settings || this.reflector.get<boolean>(PUBLIC, context.getHandler())) return true;

    const request = context.switchToHttp().getRequest<{ headers: { cookie?: string }; email?: string }>();
    const session = readCookie(request.headers.cookie, sessionCookieName());
    const user = session
      ? await this.tokens.verifySession(session, this.settings.projectId).catch((error: Error) => {
          this.logger.warn(`Session rejected: ${error.message}`);
          return null;
        })
      : null;
    if (!user) throw new UnauthorizedException('Please sign in.');

    const email = user.email_verified ? user.email?.toLowerCase() : undefined;
    if (email && this.reflector.get<boolean>(SIGNED_IN_ONLY, context.getHandler())) {
      request.email = email;
      return true;
    }
    if (!email || !(await this.access.isAllowed(email))) {
      this.logger.warn(`Refused ${user.email}: no access, or not verified.`);
      throw new ForbiddenException('This account does not have access. Ask for the invite link.');
    }
    // Routes use this to know who is asking.
    request.email = email;
    return true;
  }
}
