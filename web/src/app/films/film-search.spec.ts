import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FilmSearch } from './film-search';

describe('FilmSearch live search', () => {
  let fixture: ComponentFixture<FilmSearch>;
  let http: HttpTestingController;

  const type = (text: string) => {
    const box: HTMLInputElement = fixture.nativeElement.querySelector('input');
    box.value = text;
    box.dispatchEvent(new Event('input'));
  };
  const wait = (ms: number) => {
    vi.advanceTimersByTime(ms);
    fixture.detectChanges();
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    vi.useFakeTimers();
    fixture = TestBed.createComponent(FilmSearch);
    fixture.detectChanges();
    http = TestBed.inject(HttpTestingController);
    http.expectOne('/api/films?q=');
  });

  afterEach(() => vi.useRealTimers());

  it('sends one request, half a second after the last keystroke', () => {
    type('pad');
    wait(400);
    type('paddington');
    wait(499);
    http.expectNone(() => true);

    wait(1);
    http.expectOne('/api/films?q=paddington');
  });

  it('searches at once on Enter, without a second request afterwards', () => {
    type('heat');
    fixture.nativeElement.querySelector('form').dispatchEvent(new Event('submit'));
    fixture.detectChanges();
    http.expectOne('/api/films?q=heat');

    wait(500);
    http.expectNone(() => true);
  });

  it('says why a search that is too long was refused', async () => {
    localStorage.setItem('movie-night.language', 'en');
    type('a'.repeat(200));
    wait(500);
    const request = http.expectOne((r) => r.url.startsWith('/api/films?q=a'));
    vi.useRealTimers();
    request.flush('', { status: 431, statusText: 'Too long' });
    await fixture.whenStable();

    expect(fixture.nativeElement.textContent).toContain('Search is limited to 100 characters.');
  });
});
