import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { groupLink, pendingGroup, rememberInvite } from '../auth/invite';
import { Groups } from './groups';
import { LibraryService } from './library.service';

const people = [{ id: 'a', name: 'Sam' }];
const family = { id: 'g1', name: 'Family', memberIds: ['a'], code: 'abc123def456' };

describe('Group links', () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem('movie-night.language', 'en');
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
  });
  afterEach(() => {
    localStorage.clear();
    vi.unstubAllGlobals();
  });

  it('builds a link that keeps the code out of server logs', () => {
    expect(groupLink('abc123def456', 'https://app.example')).toBe('https://app.example/#group=abc123def456');
  });

  it('joins the group from a link once the account has a name, and only once', () => {
    rememberInvite('#group=abc123def456');
    const http = TestBed.inject(HttpTestingController);
    const library = TestBed.inject(LibraryService);

    library.load();
    http.expectOne('/api/library').flush({ members: [], entries: [], groups: [], me: null });
    http.expectNone('/api/library/groups/join');
    expect(pendingGroup()).toBe('abc123def456');

    library.claim({ name: 'Sam' });
    http.expectOne('/api/library/me').flush({ members: people, entries: [], groups: [], me: 'a' });
    const join = http.expectOne('/api/library/groups/join');
    expect(join.request.body).toEqual({ code: 'abc123def456' });
    join.flush({ members: people, entries: [], groups: [family], me: 'a' });

    expect(pendingGroup()).toBeNull();
    expect(library.activeGroup()?.name).toBe('Family');
  });

  async function openGroup() {
    const http = TestBed.inject(HttpTestingController);
    const library = TestBed.inject(LibraryService);
    library.load();
    http.expectOne('/api/library').flush({ members: people, entries: [], groups: [family], me: 'a' });
    library.selectGroup('g1');
    const fixture = TestBed.createComponent(Groups);
    await fixture.whenStable();
    const element: HTMLElement = fixture.nativeElement;
    const button = (label: string) => [...element.querySelectorAll('button')].find((b) => b.textContent!.trim() === label)!;
    return { fixture, element, button };
  }

  it('copies the link where the phone has no share sheet', async () => {
    const writeText = vi.fn(async () => undefined);
    vi.stubGlobal('navigator', { ...navigator, share: undefined, clipboard: { writeText } });
    const { fixture, element, button } = await openGroup();

    button('Edit group').click();
    await fixture.whenStable();
    button('Share link').click();
    await vi.waitFor(() => expect(writeText).toHaveBeenCalledWith(`${location.origin}/#group=abc123def456`));
    await fixture.whenStable();
    expect(element.textContent).toContain('Link copied.');

    button('Copy code').click();
    await vi.waitFor(() => expect(writeText).toHaveBeenLastCalledWith('abc123def456'));
  });

  it('opens the share sheet when there is one', async () => {
    const share = vi.fn(async () => undefined);
    vi.stubGlobal('navigator', { ...navigator, share, clipboard: { writeText: vi.fn() } });
    const { fixture, button } = await openGroup();

    button('Edit group').click();
    await fixture.whenStable();
    button('Share link').click();
    await vi.waitFor(() =>
      expect(share).toHaveBeenCalledWith(expect.objectContaining({ url: `${location.origin}/#group=abc123def456` })),
    );
  });

  it('pastes a code into the join box', async () => {
    vi.stubGlobal('navigator', { ...navigator, clipboard: { readText: async () => '  abc123def456\n' } });
    const { fixture, element, button } = await openGroup();

    button('Join a group').click();
    await fixture.whenStable();
    button('Paste').click();
    const box = element.querySelector<HTMLInputElement>('form input')!;
    await vi.waitFor(() => expect(box.value).toBe('abc123def456'));
  });
  it('shows Delete group only to the maker', async () => {
    const http = TestBed.inject(HttpTestingController);
    const library = TestBed.inject(LibraryService);
    library.load();
    const groups = [
      { ...family, canDelete: false },
      { id: 'g2', name: 'Mine', memberIds: ['a'], code: 'c2', canDelete: true },
    ];
    http.expectOne('/api/library').flush({ members: people, entries: [], groups, me: 'a' });
    const fixture = TestBed.createComponent(Groups);
    await fixture.whenStable();
    const element: HTMLElement = fixture.nativeElement;
    const labels = () => [...element.querySelectorAll('button')].map((b) => b.textContent!.trim());

    library.selectGroup('g1');
    await fixture.whenStable();
    [...element.querySelectorAll('button')].find((b) => b.textContent!.trim() === 'Edit group')!.click();
    await fixture.whenStable();
    expect(labels()).not.toContain('Delete group');

    fixture.componentInstance['open']('g2');
    await fixture.whenStable();
    expect(labels()).toContain('Delete group');
  });
  it('lets a member leave a group they did not make', async () => {
    vi.stubGlobal('confirm', () => true);
    const http = TestBed.inject(HttpTestingController);
    const library = TestBed.inject(LibraryService);
    library.load();
    const groups = [
      { ...family, ownerId: 'b', canDelete: false },
      { id: 'g2', name: 'Mine', memberIds: ['a'], code: 'c2', ownerId: 'a', canDelete: true },
    ];
    http.expectOne('/api/library').flush({ members: people, entries: [], groups, me: 'a' });
    library.selectGroup('g1');
    const fixture = TestBed.createComponent(Groups);
    await fixture.whenStable();
    const element: HTMLElement = fixture.nativeElement;
    const button = (label: string) => [...element.querySelectorAll('button')].find((b) => b.textContent!.trim() === label);

    fixture.componentInstance['open']('g2');
    await fixture.whenStable();
    expect(button('Leave group')).toBeUndefined();

    fixture.componentInstance['open']('g1');
    await fixture.whenStable();
    button('Leave group')!.click();
    http.expectOne({ method: 'POST', url: '/api/library/groups/g1/leave' })
      .flush({ members: people, entries: [], groups: [groups[1]], me: 'a' });
    expect(library.activeGroup()).toBeUndefined();
  });
});
