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
});
