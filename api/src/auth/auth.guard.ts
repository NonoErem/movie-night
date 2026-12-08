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
import { signInSettings } from './sign-in.settings.js';
import { TokenVerifier } from './token-verifier.js';

const PUBLIC = 'public';
/** Marks a route that needs no sign-in. */
export const Public = () => SetMetadata(PUBLIC, true);

/** Applied to every route: only people on the family list get through. */
@Injectable()
export class AuthGuard implements CanActivate {
  private readonly logger = new Logger(AuthGuard.name);
  private readonly settings = signInSettings();

  constructor(
    private readonly reflector: Reflector,
    private readonly tokens: TokenVerifier,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (!this.settings || this.reflector.get<boolean>(PUBLIC, context.getHandler())) return true;

    const header = context.switchToHttp().getRequest<{ headers: { authorization?: string } }>()
      .headers.authorization;
    const token = header?.startsWith('Bearer ') ? header.slice(7) : '';
    const user = token
      ? await this.tokens.verify(token, this.settings.projectId).catch((error: Error) => {
          this.logger.warn(`Sign-in token rejected: ${error.message}`);
          return null;
        })
      : null;
    if (!user) throw new UnauthorizedException('Please sign in.');

    if (!user.email_verified || !this.settings.allowed.has(user.email?.toLowerCase() ?? '')) {
      this.logger.warn(`Refused ${user.email}: not on the family list, or not verified.`);
      throw new ForbiddenException('This account is not on the family list.');
    }
    return true;
  }
}
