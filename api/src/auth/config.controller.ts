import { Controller, Get } from '@nestjs/common';
import { Public } from './auth.guard.js';
import { signInSettings } from './sign-in.settings.js';

@Controller('config')
export class ConfigController {
  /** What the browser needs to show the sign-in button. None of it is secret. */
  @Public()
  @Get()
  get() {
    const settings = signInSettings();
    if (!settings) return { firebase: null };
    const { apiKey, authDomain, projectId } = settings;
    return { firebase: { apiKey, authDomain, projectId } };
  }
}
