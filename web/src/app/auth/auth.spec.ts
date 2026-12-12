import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { App } from '../app';
import { AuthService, AuthState } from './auth.service';
import { FirebaseOptions } from 'firebase/app';
import { forgetInvite, pendingInvite, rememberInvite } from './invite';

const fakeAuth = (state: AuthState) => ({
  state: signal(state),
  email: signal(''),
  error: signal(''),
  init: vi.fn(),
  signIn: vi.fn(),
  signOut: vi.fn(),
});

function setUp(auth: ReturnType<typeof fakeAuth>) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: AuthService, useValue: auth },
    ],
  });
  return TestBed.inject(HttpTestingController);
}

describe('App with sign-in', () => {
  it('shows only the sign-in button until someone signs in, then loads the library', async () => {
    const auth = fakeAuth('signed-out');
    const http = setUp(auth);
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const element: HTMLElement = fixture.nativeElement;

    expect(element.querySelector('nav')).toBeNull();
    http.expectNone('/api/library');
    element.querySelector<HTMLButtonElement>('button.primary')!.click();
    expect(auth.signIn).toHaveBeenCalled();

    auth.state.set('signed-in');
    await fixture.whenStable();
    expect(element.querySelector('nav')).not.toBeNull();
    http.expectOne('/api/library');
  });

  it('opens straight away when the API asks for no sign-in', async () => {
    const http = setUp(fakeAuth('off'));
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();

    expect(fixture.nativeElement.querySelector('nav')).not.toBeNull();
    http.expectOne('/api/library');
  });

});

describe('Choosing a name', () => {
  const members = [{ id: 'a', name: 'Sam' }, { id: 'b', name: 'Alex' }];

  it('asks a new account for a name, offering only those not taken', async () => {
    const http = setUp(fakeAuth('signed-in'));
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const element: HTMLElement = fixture.nativeElement;
    (await vi.waitFor(() => http.expectOne('/api/library'))).flush({ members, entries: [], me: null, claimed: ['b'] });
    await fixture.whenStable();

    expect(element.querySelector('nav')).toBeNull();
    expect(element.textContent).toContain('I am Sam');
    expect(element.textContent).not.toContain('I am Alex');

    [...element.querySelectorAll('button')].find((b) => b.textContent!.trim() === 'I am Sam')!.click();
    const claim = await vi.waitFor(() => http.expectOne('/api/library/me'));
    expect(claim.request.body).toEqual({ memberId: 'a' });
    claim.flush({ members, entries: [], me: 'a', claimed: ['a', 'b'] });
    await fixture.whenStable();

    expect(element.querySelector('nav')).not.toBeNull();
    expect(element.textContent).toContain('Hello, Sam');
    // No way to pretend to be someone else.
    expect(element.textContent).not.toContain('I am:');
  });
});

describe('Invite link', () => {
  afterEach(() => forgetInvite());

  it('keeps the code from the address until it is used', () => {
    rememberInvite('#invite=abc123');
    rememberInvite('');
    expect(pendingInvite()).toBe('abc123');
  });
});

const firebase = vi.hoisted(() => ({
  signOut: vi.fn(async () => undefined),
  signInWithPopup: vi.fn(async () => ({ user: { getIdToken: async () => 'google-token' } })),
  setPersistence: vi.fn(async () => undefined),
}));
vi.mock('firebase/app', () => ({ initializeApp: () => ({}) }));
vi.mock('firebase/auth', () => ({
  getAuth: () => ({}),
  GoogleAuthProvider: class {},
  inMemoryPersistence: 'memory',
  ...firebase,
}));

describe('AuthService', () => {
  const options: FirebaseOptions = { apiKey: 'k', authDomain: 'a', projectId: 'p' };

  it('starts a session from the Google token, then forgets the token', async () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const http = TestBed.inject(HttpTestingController);
    const auth = TestBed.inject(AuthService);

    auth.init();
    http.expectOne('/api/config').flush({ firebase: options });
    // Not signed in yet: the API has no cookie to go by.
    (await vi.waitFor(() => http.expectOne('/api/session'))).flush({}, { status: 401, statusText: 'Unauthorized' });
    expect(auth.state()).toBe('signed-out');
    expect(firebase.setPersistence).toHaveBeenCalledWith(expect.anything(), 'memory');

    const signedIn = auth.signIn();
    const start = await vi.waitFor(() => http.expectOne({ method: 'POST', url: '/api/session' }));
    expect(start.request.body).toEqual({ idToken: 'google-token' });
    start.flush({ email: 'sam@example.com' });
    await signedIn;

    expect(firebase.signOut).toHaveBeenCalled();
    expect(auth.state()).toBe('signed-in');
    expect(auth.email()).toBe('sam@example.com');
  });

  it('is signed in at once when the browser already has a session', async () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const http = TestBed.inject(HttpTestingController);
    const auth = TestBed.inject(AuthService);

    auth.init();
    http.expectOne('/api/config').flush({ firebase: options });
    (await vi.waitFor(() => http.expectOne('/api/session'))).flush({ email: 'sam@example.com' });
    await vi.waitFor(() => expect(auth.state()).toBe('signed-in'));
  });
  it('uses a group link to get in, as it would an invite link', async () => {
    localStorage.setItem('movie-night.group-code', 'abc123def456');
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const http = TestBed.inject(HttpTestingController);
    const auth = TestBed.inject(AuthService);

    auth.init();
    http.expectOne('/api/config').flush({ firebase: options });
    (await vi.waitFor(() => http.expectOne('/api/session'))).flush({ email: 'new@example.com' });
    const join = await vi.waitFor(() => http.expectOne('/api/join'));
    expect(join.request.body).toEqual({ group: 'abc123def456' });
    join.flush(null, { status: 204, statusText: 'No Content' });
    await vi.waitFor(() => expect(auth.state()).toBe('signed-in'));
    // Kept until the library has put them in the group.
    expect(localStorage.getItem('movie-night.group-code')).toBe('abc123def456');
    localStorage.clear();
  });
});
