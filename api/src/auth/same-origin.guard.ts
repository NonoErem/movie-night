import { ForbiddenException, Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';

/**
 * A cookie is sent by the browser whoever asked for the request, so changes must come from our own
 * pages. SameSite=Strict already stops other sites; this refuses them again, by what the browser
 * says about where the request came from (Origin, Sec-Fetch-Site). Reads are not affected.
 */
@Injectable()
export class SameOriginGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<{
      method: string;
      headers: Record<string, string | undefined>;
    }>();
    if (['GET', 'HEAD', 'OPTIONS'].includes(request.method)) return true;

    const { origin, host } = request.headers;
    const site = request.headers['sec-fetch-site'];
    if ((site && site !== 'same-origin' && site !== 'none') || (origin && originHost(origin) !== host)) {
      throw new ForbiddenException('This request came from another site.');
    }
    return true;
  }
}

function originHost(origin: string): string | null {
  try {
    return new URL(origin).host;
  } catch {
    return null;
  }
}
