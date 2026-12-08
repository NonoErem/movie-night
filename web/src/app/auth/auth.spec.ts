import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { App } from '../app';
import { authInterceptor } from './auth.interceptor';
import { AuthService, AuthState } from './auth.service';
import { forgetInvite, pendingInvite, rememberInvite } from './invite';
import { TokenStream } from './token-stream';

const fakeAuth = (state: AuthState) => ({
  state: signal(state),
  email: signal(''),
  error: signal(''),
  init: vi.fn(),
  signIn: vi.fn(),
  signOut: vi.fn(),
  token: async () => 'secret-token',
});

function setUp(auth: ReturnType<typeof fakeAuth>) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      provideHttpClient(withInterceptors([authInterceptor])),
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
    const request = http.expectOne('/api/library');
    expect(request.request.headers.get('Authorization')).toBe('Bearer secret-token');
  });

  it('opens straight away when the API asks for no sign-in', async () => {
    const http = setUp(fakeAuth('off'));
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();

    expect(fixture.nativeElement.querySelector('nav')).not.toBeNull();
    expect(http.expectOne('/api/library').request.headers.has('Authorization')).toBe(false);
  });

  it('never sends the token to another site', () => {
    const http = setUp(fakeAuth('signed-in'));
    TestBed.inject(HttpClient).get('https://example.com/api/').subscribe();
    expect(http.expectOne('https://example.com/api/').request.headers.has('Authorization')).toBe(false);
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

describe('TokenStream', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('sends the token and reads messages and pings, even split in pieces', async () => {
    const pieces = ['id: 1\ndata: {"vo', 'te":null}\n\nevent: ping\nid: 2\ndata: \n\n'];
    const body = new ReadableStream({
      start(controller) {
        pieces.forEach((piece) => controller.enqueue(new TextEncoder().encode(piece)));
        controller.close();
      },
    });
    const fetched = vi.fn().mockResolvedValue(new Response(body));
    vi.stubGlobal('fetch', fetched);

    const stream = new TokenStream('/api/vote/events', async () => 'secret-token');
    const messages: string[] = [];
    const ping = vi.fn();
    stream.onmessage = (event) => messages.push(event.data);
    stream.addEventListener('ping', ping);

    await vi.waitFor(() => expect(ping).toHaveBeenCalledTimes(1));
    expect(messages).toEqual(['{"vote":null}']);
    expect(fetched.mock.calls[0][1].headers.Authorization).toBe('Bearer secret-token');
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
