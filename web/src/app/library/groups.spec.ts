import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Groups } from './groups';
import { LibraryService } from './library.service';

describe('Groups', () => {
  const people = [
    { id: 'a', name: 'Sam' },
    { id: 'b', name: 'Robin' },
    { id: 'c', name: 'Stranger' },
  ];
  const family = { id: 'g1', name: 'Family', memberIds: ['b'] };

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
  });
  afterEach(() => localStorage.clear());

  function start(groups = [family]) {
    const http = TestBed.inject(HttpTestingController);
    const library = TestBed.inject(LibraryService);
    library.selectMember('a');
    library.load();
    http.expectOne('/api/library').flush({ members: people, entries: [], groups });
    return { http, library };
  }

  const names = (library: LibraryService) => library.members().map((m) => m.name);

  it('shows everybody until a group is picked, then its people and you', () => {
    const { library } = start();
    expect(names(library)).toEqual(['Sam', 'Robin', 'Stranger']);

    library.selectGroup('g1');
    expect(names(library)).toEqual(['Sam', 'Robin']);

    library.selectGroup(null);
    expect(names(library)).toHaveLength(3);
  });

  it('remembers the group on this device, and forgets one that was deleted', () => {
    const { library } = start();
    library.selectGroup('g1');
    expect(localStorage.getItem('movie-night.group')).toBe('g1');

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const { library: later } = start([]);
    expect(later.activeGroup()).toBeUndefined();
    expect(names(later)).toHaveLength(3);
  });

  it('makes a group from the ticked people, with you ticked first', async () => {
    const { http } = start([]);
    const fixture = TestBed.createComponent(Groups);
    await fixture.whenStable();
    const element: HTMLElement = fixture.nativeElement;

    element.querySelector<HTMLButtonElement>('button.link')!.click();
    fixture.detectChanges();
    const boxes = [...element.querySelectorAll<HTMLInputElement>('input[type=checkbox]')];
    expect(boxes.map((box) => box.checked)).toEqual([true, false, false]);

    boxes[1].checked = true;
    element.querySelector<HTMLInputElement>('input:not([type=checkbox])')!.value = ' Cousins ';
    element.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));

    const request = http.expectOne('/api/library/groups');
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({ name: ' Cousins ', memberIds: ['a', 'b'] });
    request.flush({ members: people, entries: [], groups: [{ id: 'g2', name: 'Cousins', memberIds: ['a', 'b'] }] });
    expect(TestBed.inject(LibraryService).activeGroup()?.id).toBe('g2');
  });

  it('adds a new person to the open group', () => {
    const { http, library } = start();
    library.selectGroup('g1');
    library.addMember('Alex');
    expect(http.expectOne('/api/library/members').request.body).toEqual({ name: 'Alex', groupId: 'g1' });
  });

  it('deletes a group and goes back to everybody', () => {
    const { http, library } = start();
    library.selectGroup('g1');
    library.deleteGroup('g1');
    http.expectOne('/api/library/groups/g1').flush({ members: people, entries: [], groups: [] });
    expect(library.activeGroup()).toBeUndefined();
    expect(localStorage.getItem('movie-night.group')).toBeNull();
  });
});

describe('Groups with sign-in', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
  });
  afterEach(() => localStorage.clear());

  it('joins a group with its code and opens it', () => {
    const http = TestBed.inject(HttpTestingController);
    const library = TestBed.inject(LibraryService);
    library.load();
    http.expectOne('/api/library').flush({ members: [{ id: 'a', name: 'Sam' }], entries: [], groups: [], me: 'a' });

    library.joinGroup(' abc123 ');
    const request = http.expectOne('/api/library/groups/join');
    expect(request.request.body).toEqual({ code: 'abc123' });
    request.flush({
      members: [{ id: 'a', name: 'Sam' }, { id: 'b', name: 'Robin' }],
      entries: [],
      groups: [{ id: 'g9', name: 'Friends', memberIds: ['a', 'b'], code: 'abc123' }],
      me: 'a',
    });
    expect(library.activeGroup()?.name).toBe('Friends');
    expect(library.members()).toHaveLength(2);
  });
});
