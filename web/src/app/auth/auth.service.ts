import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { FirebaseOptions, initializeApp } from 'firebase/app';
import { Auth, GoogleAuthProvider, getAuth, inMemoryPersistence, setPersistence, signInWithPopup, signOut } from 'firebase/auth';
import { LanguageService } from '../i18n/language.service';
import { forgetInvite, pendingGroup, pendingInvite, rememberInvite } from './invite';

/** "off" means the API asks for no sign-in. */
export type AuthState = 'loading' | 'off' | 'signed-out' | 'signed-in';

/**
 * Google signs the person in once. The API then swaps that for a session cookie the page cannot
 * read, and the page forgets Google's token at once: nothing a script could steal stays in the browser.
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private auth?: Auth;
  private readonly i18n = inject(LanguageService);
  readonly state = signal<AuthState>('loading');
  readonly email = signal('');
  readonly error = signal('');

  /** Asks the API whether sign-in is needed, then whether this browser already has a session. */
  init(): void {
    rememberInvite();
    this.http.get<{ firebase: FirebaseOptions | null }>('/api/config').subscribe({
      next: async ({ firebase }) => {
        if (!firebase) {
          this.state.set('off');
          return;
        }
        this.auth = getAuth(initializeApp(firebase));
        // Never write Google's token to the browser's storage.
        await setPersistence(this.auth, inMemoryPersistence);
        this.http.get<{ email: string }>('/api/session').subscribe({
          next: async ({ email }) => this.enter(email),
          error: () => this.state.set('signed-out'),
        });
      },
      error: () => this.error.set('Could not reach the API. Reload the page to try again.'),
    });
  }

  private async enter(email: string): Promise<void> {
    this.email.set(email);
    await this.useInvite();
    this.state.set('signed-in');
  }

  /**
   * Joins with the code from an invite link, if the person came through one. A group link lets them
   * in too; the library puts them in the group once they have a name.
   */
  private async useInvite(): Promise<void> {
    const code = pendingInvite();
    const group = pendingGroup();
    if (!code && !group) return;
    try {
      await firstValueFrom(this.http.post('/api/join', code ? { code } : { group }));
      forgetInvite();
    } catch (response) {
      this.error.set((response as HttpErrorResponse).error?.message ?? 'Could not use the invite link.');
    }
  }

  async signIn(): Promise<void> {
    this.error.set('');
    this.auth!.languageCode = this.i18n.language();
    try {
      const { user } = await signInWithPopup(this.auth!, new GoogleAuthProvider());
      const { email } = await firstValueFrom(
        this.http.post<{ email: string }>('/api/session', { idToken: await user.getIdToken() }),
      );
      await signOut(this.auth!);
      await this.enter(email);
    } catch (error) {
      const failure = error as { code?: string; error?: { message?: string } };
      this.error.set(failure.error?.message ?? `Sign-in did not finish (${failure.code ?? 'unknown error'}).`);
    }
  }

  async signOut(): Promise<void> {
    await firstValueFrom(this.http.delete('/api/session')).catch(() => undefined);
    // Start clean, so nothing from the family stays on screen.
    location.reload();
  }
}
