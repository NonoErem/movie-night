import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { FirebaseOptions, initializeApp } from 'firebase/app';
import { Auth, GoogleAuthProvider, getAuth, onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth';
import { LanguageService } from '../i18n/language.service';
import { forgetInvite, pendingInvite, rememberInvite } from './invite';
import { LiveStream, TokenStream } from './token-stream';

/** "off" means the API asks for no sign-in. */
export type AuthState = 'loading' | 'off' | 'signed-out' | 'signed-in';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private auth?: Auth;
  private readonly i18n = inject(LanguageService);
  readonly state = signal<AuthState>('loading');
  readonly email = signal('');
  readonly error = signal('');

  /** Asks the API whether sign-in is needed, then follows who is signed in. */
  init(): void {
    rememberInvite();
    this.http.get<{ firebase: FirebaseOptions | null }>('/api/config').subscribe({
      next: ({ firebase }) => {
        if (!firebase) {
          this.state.set('off');
          return;
        }
        this.auth = getAuth(initializeApp(firebase));
        onAuthStateChanged(this.auth, async (user) => {
          this.email.set(user?.email ?? '');
          if (user) await this.useInvite();
          this.state.set(user ? 'signed-in' : 'signed-out');
        });
      },
      error: () => this.error.set('Could not reach the API. Reload the page to try again.'),
    });
  }

  /** Joins with the code from an invite link, if the person came through one. */
  private async useInvite(): Promise<void> {
    const code = pendingInvite();
    if (!code) return;
    const headers = { Authorization: `Bearer ${await this.token()}` };
    try {
      await firstValueFrom(this.http.post('/api/join', { code }, { headers }));
      forgetInvite();
    } catch (response) {
      this.error.set((response as HttpErrorResponse).error?.message ?? 'Could not use the invite link.');
    }
  }

  async signIn(): Promise<void> {
    this.error.set('');
    this.auth!.languageCode = this.i18n.language();
    try {
      await signInWithPopup(this.auth!, new GoogleAuthProvider());
    } catch (error) {
      this.error.set(`Sign-in did not finish (${(error as { code?: string }).code ?? 'unknown error'}).`);
    }
  }

  async signOut(): Promise<void> {
    await signOut(this.auth!);
    // Start clean, so nothing from the family stays on screen.
    location.reload();
  }

  token(): Promise<string | null> {
    return this.auth?.currentUser?.getIdToken() ?? Promise.resolve(null);
  }

  /** The live event stream, carrying the token when there is one. */
  stream(url: string): LiveStream {
    return this.state() === 'signed-in'
      ? new TokenStream(url, () => this.token())
      : (new EventSource(url) as LiveStream);
  }
}
