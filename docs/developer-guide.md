# Developer guide

How Movie Night is built, and how to change it. To simply use it, see the [user guide](user-guide.md).

## Overview

```mermaid
flowchart LR
  B[Angular app<br/>localhost:4200] -->|/api, via dev proxy| A[NestJS API<br/>localhost:3000]
  A --> F[(data/library.json<br/>or Firestore)]
  A -->|only if a token is set| T[TMDB]
  A -->|only if a project is set| G[Gemini on Google Cloud]
```

| Part | Technology | Role |
|---|---|---|
| `web/` | Angular 21, standalone components, signals | Screens |
| `api/` | NestJS 12, TypeScript, ES modules | Rules, storage, TMDB access |

The browser never talks to TMDB directly, so the token stays on the server.

In development, `web/proxy.conf.json` forwards `/api` to port 3000. This is why the web code
uses relative URLs and the API needs no CORS setup.

## Where things are

```text
api/src/
  main.ts                    Loads .env, adds the /api prefix, starts the server
  serve-web.ts               Serves the website from the API, when online
  app.module.ts              Registers controllers and providers
  auth/
    sign-in.settings.ts      Reads the sign-in settings
    auth.guard.ts            Checks the session cookie on every request; @Public() opts a route out
    same-origin.guard.ts     Refuses changes sent from other sites
    session.controller.ts    POST, GET and DELETE /api/session: start, check and end a session
    session-cookie.ts        The cookie's name and settings
    token-verifier.ts        firebase-admin: checks Google's token, makes and checks session cookies
    config.controller.ts     GET /api/config
    access.service.ts        Who may use the app, and joining
    access.store.ts          Saves who joined, in a file or Firestore
    join.controller.ts       POST /api/join
  films/
    film.ts                  Film type
    films.controller.ts      GET /api/films, /api/films/well-known, /api/films/translations, /api/films/watch
                             and /api/films/countries
    films.service.ts         Searches TMDB, or the samples without a token
    watch.service.ts         Where films can be watched, per country (JustWatch through TMDB), kept a day
    sample-films.ts          The 8 offline films (negative ids)
    tmdb-genres.ts           TMDB genre id to name
  library/
    library.ts               Member, LibraryEntry, Library types
    library.controller.ts    Members, watchlist and ratings routes
    library.service.ts       Validation and rules
    library.store.ts         What a store must do
    file-library.store.ts    Keeps the library in a JSON file
    firestore-library.store.ts  Keeps it in Firestore
  storage/                   Chooses file or Firestore
  migrate.ts                 Copies local data to Firestore
  posters.ts                 Adds posters to films saved without one
  embeddings/
    embeddings.service.ts    Gets film vectors from Gemini
    vector.store.ts          Saves them, in a file or Firestore
  taste/
    taste.ts                 Taste types
    taste.service.ts         Asks Gemini what notes say about films still to choose
  recommendations/
    recommend.ts             Scoring (pure function, no framework)
    recommendations.service.ts  Gathers the library and new films, then scores them
    recommendations.controller.ts
  vote/
    vote.service.ts          The vote in progress, held in memory
    vote.controller.ts       Vote routes and the live event stream
api/test/                    End-to-end tests

web/src/app/
  app.ts, app.html           Header, navigation, member picker
  app.routes.ts              The three pages
  auth/                      Sign-in and the invite link
  films/                     Search page, Film type and the poster component
  i18n/                      The words in each language, and translated film text
  library/
    library.service.ts       Shared state and API calls
    film-card.*              A film with its watchlist button and stars
    our-films.ts             "Our films" page
  tonight/                   "Tonight" page and the live vote panel; where-to-watch.service.ts keeps the country,
                             the family's platforms (localStorage) and each film's options; watch-picker and
                             watch-badges show them; genre-picker holds the genres left out tonight
                             (in memory only)
  profile/                   "Taste" page: rate films one at a time until 10 are rated; taste-learning.ts mixes
                             famous, less famous, world cinema and one-genre-at-a-time films, brings little-seen
                             genres forward, allows two films per saga and ranks kinds of film skipped twice or
                             more lower. A fame skipped three times net (wantsFame) is no longer fetched and its
                             waiting films come last, so people who never watch blockbusters reach 10 ratings.
                             The version before that is tagged taste-v1.
```

A **controller** receives a web request, a **service** holds the logic, and a **module** connects them.

## How a click travels

Rating a film:

1. `FilmCard.rate()` calls `LibraryService.rate()` in the web app.
2. It sends `PUT /api/library/films/:filmId/ratings/:memberId`.
3. `LibraryController` passes it to the API's `LibraryService`, which validates it.
4. `LibraryStore` saves it.
5. The API returns the **whole library**. The web app replaces its `library` signal,
   and every screen using it updates.

Returning the whole library keeps the code simple. It would be wasteful with thousands of films.

## Data

```json
{
  "members": [{ "id": "a-uuid", "name": "Sam" }],
  "groups": [{ "id": "g-uuid", "name": "Family", "memberIds": ["a-uuid"] }],
  "entries": [
    {
      "film": { "id": -1, "title": "Spirited Away", "year": 2001, "overview": "...", "genres": ["Animation"] },
      "onWatchlist": true,
      "wantedBy": ["a-uuid"],
      "ratings": { "a-uuid": 6 },
      "notes": { "a-uuid": "Warm and funny." }
    }
  ],
  "scale": 7
}
```

- In Firestore, this whole object is the document `family/library`, and each film vector is a document in `embeddings/`.
  One document holds 1 MB, roughly a thousand films; beyond that, give each entry its own document.
- Changes go through `LibraryStore.update()`, a transaction in Firestore, so two people rating at once
  do not overwrite each other. Its callback may run more than once.
- The browser never reads Firestore itself, so production-mode security rules (deny all) are right.
- Ratings are out of 7 (`MAX_STARS` in `library.ts` and `rating.ts`; change both). The library records its
  `scale`, and `rescaleRatings()` converts older ratings (out of 5 when `scale` is missing) when it reads them.
  The next save keeps it that way. Changing the number later works the same, though converting loses a little.
- Watchlists are personal: `wantedBy` lists who wants a film, and `onWatchlist` is true while it is not empty.
  With sign-in, `setWatchlist` changes only the account's own wish; without, the `memberId` sent. `view()` keeps only
  the wishes of people the account can see, and `RecommendationsService` counts only the viewers' wishes. Entries
  saved before this have no `wantedBy`: `getFor()` gives them once to the starting group (or everybody), and
  `wanters()` treats a missing list as everybody meanwhile.
- An entry is deleted when nobody wants it and it has no ratings or notes.
- Groups (`library.groups`, at most 20) do not split the library: films stay shared. Without sign-in they are a filter in
  the browser (open group in `localStorage` as `movie-night.group`). With sign-in they are access:
  `LibraryService.visibleTo()` gives an account itself plus the people of the groups it is in, and `view()` sends only
  those members, their ratings, the groups containing the account (with their `code`) and the entries that still
  matter. Recommendations, votes, group changes and name claims check `checkVisible()`.
- `getFor(email)` saves the starting group once: id `family`, everyone not owned by an account outside `ALLOWED_EMAILS`.
  A listed account with no name yet sees the unclaimed names of that group so that it can still take one.
- Known limits: a vote's voters are the same for everyone, and "That name is already used"
  tells that a hidden person exists.
- Notes are private: `LibraryService.view()` gives each signed-in account only its own. Without sign-in, there is no
  account to hide them from, so everyone sees all (the screen still shows only yours).
- Each entry keeps a copy of the film, so listing films needs no call to TMDB.
- `posterUrl` is saved only if it is a TMDB image address, so a request cannot make browsers load anything else.
- Sample films have negative ids so they never clash with TMDB ids.

## API

| Method and path | Body or query | Returns |
|---|---|---|
| `GET /api/config` | | `{ firebase }`, `null` if sign-in is off. The only public route |
| `POST /api/library/me` | `{ memberId }` or `{ name }`, signed in | Library |
| `POST /api/join` | `{ code }` (invite) or `{ group }` (a group's code), signed in | Nothing (204) |
| `GET /api/films` | `?q=title`, optional `&lang=fr` | `{ source, films }`, plus `lang` and `translations` with `lang` |
| `GET /api/films/well-known` | `?page=1` to `25`, optional `&lang=fr` (as for search), `&kind=famous` (default: the most voted films on TMDB), `lesser` (rated 7+, 1,500 to 6,000 votes) or `world` (rated 7.3+, 100 to 2,000 votes, not in English), optional `&genre=Horror` (one TMDB genre name; famous ones then need 500+ votes); 20 a page; every film carries its fame in `tags` (`Blockbuster` from 9,000 votes, `Well known` from 2,500, else `Little known`), superhero films also `'Superhero'`, and films of a saga `collection` (TMDB collection id, fetched once per film and remembered) (samples without a token) | `{ source, films }` |
| `GET /api/films/translations` | `?lang=fr&ids=1,2` (40 at most) | `{ id: { title?, overview?, posterUrl? } }` |
| `GET /api/films/watch` | `?country=FR&ids=1,2` (40 at most); variants such as "Netflix Standard with Ads" become one platform; films TMDB cannot answer for are left out; `{}` without a token | `{ id: { link?, stream: [{ name, logoUrl? }], rent, buy } }` |
| `GET /api/films/platforms` | `?country=FR` | `[{ name, logoUrl? }]`, best known first, `[]` without a token |
| `GET /api/films/countries` | | ISO codes JustWatch covers, `[]` without a token |
| `GET /api/library` | | Library |
| `POST /api/library/members` | `{ name, groupId? }`, the person joins that group | Library |
| `POST /api/library/groups` | `{ name, memberIds }` | Library |
| `PUT /api/library/groups/:groupId` | `{ name?, memberIds? }` | Library |
| `POST /api/library/groups/join` | `{ code }`, adds the account's person to that group | Library |
| `POST /api/library/groups/:id/leave` | Takes the account's person out; not the maker (409). An empty group is removed | Library |
| `DELETE /api/library/groups/:groupId` | | Library |
| `PUT /api/library/films/:filmId/watchlist` | `{ film, onWatchlist, memberId }`; with sign-in, always your own | Library |
| `PUT /api/library/films/:filmId/ratings/:memberId` | `{ film, stars }`, `null` removes | Library |
| `DELETE /api/library/members/:memberId/ratings` | none; only as yourself. Removes all your ratings and notes, keeps your watchlist | Library |
| `PUT /api/library/films/:filmId/notes/:memberId` | `{ film, note }`, `null` or empty removes | Library |
| `GET /api/recommendations` | `?members=id1,id2`, optional `&method=genres`, optional `&country=FR&platforms=Netflix,Canal%2B`: only films on those platforms: new ones through TMDB `with_watch_providers` (every variant's id), library ones when TMDB says they are on one; `502` if TMDB is down, rather than films from anywhere; optional `&without=Animation,Horror`: leaves films of those TMDB genres out (TMDB `without_genres` for new ones), without changing anyone's tastes; `400` for a name that is not a genre | `{ suggestions, ruledOut }` |
| `GET /api/vote` | | `{ vote }`, `null` if none |
| `GET /api/vote/events` | | Stream of `{ vote }` |
| `POST /api/vote` | `{ members: [id], country?, platforms?: [name], without?: [genre] }`: `country`, `platforms` and `without` make the suggestions as `GET /api/recommendations` does with them | `{ vote }`, replaces any running vote |
| `PUT /api/vote/choices/:memberId` | `{ filmId }` | `{ vote }` |
| `DELETE /api/vote` | | `{ vote: null }` |

Errors: `401` not signed in, `403` no access, `400` invalid input, `404` unknown member or no vote running, `409` name taken or vote already over, `502` TMDB unavailable.

## Languages

Everything stored and compared is **English**: saved films, genres, Gemini vectors and the matching
of duplicates. Only the screen is translated, so the language never changes a suggestion and two
people can share one vote in two languages.

- **App words:** `web/src/app/i18n/messages.ts`. French has the type of English, so a missing entry
  stops the build.
- **Film text:** search and the taste profile ask with `&lang=fr` (`filmText.langParam()`), so the
  French text comes with the films, and pass the answer to `filmText.remember()`. For other films
  (Our films, Tonight), `FilmTextService` collects the films on screen and asks
  `/api/films/translations` for them in one go. Until a film's text is there, `filmText.pending(film)`
  is true and cards hide the title, summary and poster, so English never shows first; if it cannot be
  fetched, the English text shows. The API asks TMDB once per film and keeps the answer in memory.
  Show `filmText.film(film)`, but send `film` itself back to the API.
- **Reasons:** the API sends data such as `{ key: 'likes', name, genre, stars }`, and the web app
  words it.
- **Errors:** the API writes them in English. French looks each one up by its exact text, so reword
  an error in both places. An unknown one is shown in English.

I chose this over Angular's built-in i18n, which builds a separate app for each language and cannot
switch while running.

## Sign-in

It is on when `FIREBASE_API_KEY` is set. With `NODE_ENV=production` the API refuses to start without it.

1. The web app asks `/api/config`, then `GET /api/session`. A 401 shows the sign-in button.
2. Signing in opens Google's popup. The page sends the Firebase ID token once to `POST /api/session`,
   which checks it and answers with a session cookie made by Firebase (`createSessionCookie`, 14 days).
   The page then signs out of Firebase, whose storage is set to memory only: no token stays in the browser.
3. The browser sends the cookie with every call by itself. `AuthGuard` checks it (`verifySessionCookie`),
   then asks `AccessService` whether the verified email is in `ALLOWED_EMAILS` or has joined.
4. Signing out calls `DELETE /api/session`, which clears the cookie.

**Why a cookie.** It is `HttpOnly`, so a script slipped into the page cannot read it, unlike a token kept by
JavaScript. It is `SameSite=Strict`, and online named `__Host-session`, which forces `Secure`, no `Domain`
and `Path=/`. The live vote stream is a plain `EventSource`, which sends the cookie itself.

**Cross-site requests.** A browser sends cookies whoever asks, so `SameOriginGuard` refuses any change
(not GET) whose `Origin` is another address or whose `Sec-Fetch-Site` is not `same-origin`. `SameSite=Strict`
already stops these; the guard is a second lock.

**Limits.** A session cannot be renewed without Google: after 14 days the person signs in again. Signing out
clears the cookie on that device, but a copy taken earlier would work until it expires. Making the cookie needs
the custom role `movieNightSessions` (`firebaseauth.users.createSession`), which `deploy.ps1` creates.

**One name per account.** The library holds `owners`, an email to member id map. `LibraryService.view()`
removes it before anything is sent to a browser, replacing it with `me` and `claimed`. Ratings and votes
are refused for any member but your own. Without sign-in, there are no accounts and the "I am" picker is used.

**Invite link.** `#invite=<code>` is kept by `auth/invite.ts` (after `#`, so it never reaches server logs).
After sign-in the app sends it to `POST /api/join`, the one route open to any verified account
(`@SignedInOnly()`). `AccessStore` saves who joined, with a limit of 10 people in all (`MAX_PEOPLE` in
`sign-in.settings.ts`).

**Group link.** `#group=<code>` (made by `groupLink()` in `auth/invite.ts`) works the same way: after sign-in the app
sends `{ group }` to `POST /api/join`, which lets the account in if a group has that code (`AccessService.admit`, same
limit). The library then joins the group as soon as the account has a name, once. So a group's code is as strong as
the invite code: 12 random hex characters, limited to 10 tries per 10 minutes per account.

A vote stream already open is not checked again until it reconnects.

The `apiKey` in `/api/config` identifies the project. It is not a password.

## Input limits and injection

The API trusts nothing a browser sends; `maxlength` in the pages is only a courtesy.

| Input | Limit |
|---|---|
| Person and group names | 1 to 30 characters, no line breaks, control or text-reordering characters |
| Notes | 300 characters |
| Film sent with a save | title 300, summary 2000, 20 genres of 40, year 1870 to 2200, posters from TMDB only |
| Search | 100 characters, refused above |
| Request body | 100 KB (Express default); the open sign-in route `/__/`, 64 KB |
| Whole library | 700 KB, because it is one Firestore document (1 MiB). Removing always works |

- **Errors are JSON** with a `message`. Node refuses addresses over 16 KB before Nest sees them, so
  `request-errors.ts` writes that answer. Online, Google refuses addresses over about 64 KB with its own HTML page
  before they reach the app.
- **No query language to inject into.** Data is one JSON document; ids from the address are looked up in lists before
  they are used as keys.
- **No HTML injection.** Angular shows every value as text. Do not add `innerHTML` or `bypassSecurityTrust...`.
- **Addresses for other services** are built with `URL.searchParams`, numbers, or fixed hosts.
- **Prompt injection** cannot be ruled out: film titles, summaries and notes reach Gemini. Its answer can only be a
  rating from 1 to 7 and a short line of text, for films that were asked about.
- **Browser headers** come from `security-headers.ts`: no framing by other sites, no type guessing, and a content
  policy that runs only our own scripts and Google's sign-in script (`apis.google.com`). An injected script is
  refused by the browser. Styles allow `'unsafe-inline'`, as Angular writes component styles into the page, so
  `inlineCritical` is off in `angular.json` (it adds an inline `onload`). Google's sign-in pages under `/__/` have
  inline scripts of their own, so they only get the framing rules.
- **Film details come from TMDB**, not from the browser (`FilmsService.verified`). A new film is fetched by its id and a
  saved one is never overwritten; if TMDB is down, a new film cannot be added. Without a TMDB token there is nothing to
  check against, so the browser's copy is used.
- **Rate limits** (`rate-limit.guard.ts`), per signed-in account: 300 requests a minute; suggestions and starting a
  vote 30 a minute and 300 an hour; invite and group codes 10 every 10 minutes. Over that, the API answers 429.
- **Not covered:** the counts live in memory, so a restart resets them, and requests without sign-in are refused but not
  counted. Keep a budget alert.

## How suggestions are scored

The code is in `api/src/recommendations/recommend.ts`. Candidates are the watchlist, plus films no viewer has
rated, from the library and from a catalogue. The catalogue is TMDB's popular films in genres the
viewers rated 5 or more (ratings are out of 7), or the sample films without a token. If TMDB fails, only the library is used.

1. **Guess each viewer's rating.** Their own rating if they gave one. Otherwise average two opinions,
   or use the one that exists:
   - **Genres:** for each of the film's genres, average their ratings in that genre, then average those results.
   - **Story** (only with Gemini): see below.

   With nothing to go on, use 4.
2. **Veto.** If any viewer's guess is 2 or lower, the film goes to "Not tonight".
3. **Score** is the group average, plus 0.7 if on the watchlist, minus the share of viewers who
   already rated it (0 to 1.5 points). Take off 1.5 more points, once, if any viewer averages 2 or lower
   in one of the genres of a film they have not rated.
4. **Sort** by score, then title. Ten are returned, with 3 places kept for films not on the
   watchlist, so a long watchlist cannot hide new ones.

### Comparing stories with Gemini

An **embedding** is a list of numbers describing a text. Films with similar stories get similar lists.

1. `EmbeddingsService` sends each film's title, year, genres and summary to `gemini-embedding-001`
   and saves the answer in `data/embeddings.json`, so a film is only paid for once.
2. `recommend.ts` measures how alike two films are (cosine similarity).
3. For a viewer with at least 3 rated films, it takes the 3 closest to the candidate and averages
   their ratings, giving much more weight to the closest.

The genre penalty still applies. The veto applies to the combined guess, so a story close to films
someone loved can rescue a film from a disliked genre. If Google fails, genres are used alone and the
API logs a warning.

To compare, call the recommendations route with and without `&method=genres`.

### Reading notes with Gemini

`TasteService` (`api/src/taste/`) uses a generative model, not embeddings, because notes are about taste and often
negative ("too gory"), which similar-text matching cannot read.

1. It runs for the viewers who wrote a note (ratings and notes of the people watching, nobody else's), for films
   they have not rated: the watchlist first, then the catalogue, 30 at most.
2. One request to `gemini-3.5-flash` (`GEMINI_MODEL`) on the `global` location returns JSON, shaped by a schema:
   per viewer and film, a rating from 1 to 7 and a reason in English and French. Viewers are sent as A, B, C.
3. Answers are checked (known film, whole number in range) and kept in memory, keyed by a hash of the viewer's notes
   and the film. Changing a note asks again; "nothing useful" is remembered too.
4. In `recommend.ts` the guess counts twice as much as the genre or story opinion (`NOTE_WEIGHT`), and a guess of 2
   or less vetoes the film on the viewer's word. A rating the viewer gave themselves still wins.
5. It never throws: on any failure the notes are ignored and the log says why. `&method=genres` skips it too.

Both reasons are sent (`why: { en, fr }`) so the vote and the list agree, whatever language each person uses.
To add a language, add it to `WHY_LANGUAGES` and the prompt.

What it cannot do: notes are only judged against films in the library and the popular films fetched that night,
Gemini may skip films it cannot tell about, and the answer takes a few seconds the first time.

### Worked example

This example uses genres only.

Sam rated Paddington 2 (Animation, Comedy, Family) 7 and Inception (Action, Science Fiction,
Thriller) 7. Alex rated them 6 and 1.

| Watchlist film | Sam | Alex | Result |
|---|---|---|---|
| Amélie (Comedy, Romance) | 7 | 6 | 7.2 |
| Spirited Away (Animation, Family, Fantasy) | 7 | 6 | 7.2 |
| Knives Out (Comedy, Mystery, Thriller) | 7 | (6 + 1) / 2 = 3.5 | 4.5 (penalty) |
| Interstellar (Adventure, Drama, Science Fiction) | 7 | 1 | Vetoed |

Results include the watchlist bonus. Genres nobody has rated (Romance, Mystery) are ignored, not counted as 4.

### Known weaknesses

- One rating is enough to form an opinion about a genre.
- A reason names only one genre per person.
- Actors, directors and film length are not used.

## Live voting

It uses **server-sent events**: each open Tonight page keeps one request to
`/api/vote/events`, and the API pushes the new state down it after every change.
Votes are sent as ordinary requests. This is simpler than WebSockets, since only the
server needs to push.

`VoteService` keeps the state in an RxJS `BehaviorSubject`, so a new listener gets the
current vote at once.

The API also sends a `ping` event every 5 seconds. A page that hears nothing for 12 seconds
reconnects, because the development proxy keeps the stream open even when the API has stopped.

Limits: choices are visible in the data to everyone, and the state lives in one process.
On Cloud Run, either limit the service to one instance or move the vote to Firestore.
Cloud Run also ends long requests after its timeout, and the browser then reconnects.

## Common changes

**Tune the story comparison.** Edit `MIN_RATED`, `NEIGHBOURS` or `SHARPNESS`. They are first guesses,
not measured values.

**Tune the scoring.** Edit `NEUTRAL`, `VETO`, `WATCHLIST_BONUS`, `DISLIKE_PENALTY`, `SEEN_PENALTY`, `MAX_SUGGESTIONS` or `NEW_PLACES` at the top of `recommend.ts`,
then run `npm test`. Some tests expect exact scores, so update them on purpose.

**Restyle the app.** The colours and corner radius are variables at the top of `web/src/styles.scss`.
The design is dark and made for phones first: the navigation is a bar at the bottom.

**Add a language.** Add its words to `messages.ts` and to `MESSAGES` there, its TMDB code to
`TRANSLATIONS` in `api/src/films/film.ts`, and let `initial()` in `language.service.ts` accept it.

**Add a sample film.** Add a line to `sample-films.ts` with a new negative id.

**Add a field to a film** (as was done for `posterUrl`):

1. Add it to `api/src/films/film.ts` and `web/src/app/films/film.ts`. These two are kept in step by hand.
2. Fill it in `films.service.ts` and `sample-films.ts`.
3. Copy and validate it in `checkFilm()` in `library.service.ts`, or it is silently dropped.
4. Handle films already saved without it, as `file-library.store.ts` does for `genres`.
5. Show it in `film-card.html`, and update the film objects in the tests.

**Add a page.** Create a component, add it to `app.routes.ts`, and link it in `app.html`.

**Add an API route.** Add a method to a controller. A new controller or service must also be
listed in `app.module.ts`.

**Add another storage.** Extend `LibraryStore` and `VectorStore`, then choose it in `storage/`.

## Tests and checks

In `api/`:

```powershell
npm test
```

```powershell
npm run test:e2e
```

```powershell
npm run lint
```

```powershell
npm run build
```

In `web/`:

```powershell
npm test -- --watch=false
```

```powershell
npm run build
```

End-to-end tests use a temporary data file, so they leave your own data alone.
The TMDB, Gemini, Firebase and Firestore code is tested against fakes, not the real services.

### Tester subagent

`.claude/agents/tester.md` defines a Claude Code subagent that runs these checks, writes
missing tests and reports bugs. Open Claude Code in the project folder and ask:
"Use the tester subagent to check my changes". Its rules are instructions, not enforced
limits, so review what it changed.

## Things that may surprise you

- API imports end in `.js` (for example `'./film.js'`) although the files are `.ts`.
  ES modules require it.
- Settings: `PORT` (default 3000), `TMDB_READ_TOKEN`, `GOOGLE_CLOUD_PROJECT`, `FIREBASE_API_KEY`, `ALLOWED_EMAILS`, `INVITE_CODE`, `AUTH_DOMAIN`, `STORAGE`, `ACCESS_FILE`, `LIBRARY_FILE` (default `data/library.json`),
  `EMBEDDINGS_FILE` (default `data/embeddings.json`).
  `.env` is read from the folder the API is started in.
- If you change `PORT`, change `web/proxy.conf.json` too.

## Online

```mermaid
flowchart LR
  P[Phone] --> R[Cloud Run: website and API]
  R --> F[(Firestore)]
  R --> T[TMDB]
  R --> G[Gemini]
  S[Secret Manager: TMDB token] --> R
```

`Dockerfile` builds both apps into one image. With `WEB_DIR` set, the API also serves the website
(`serve-web.ts`), so there is one address. With `AUTH_DOMAIN` set to that address, it also passes
Firebase's sign-in pages through (`auth/auth-pages.ts`): phone browsers that separate storage per site
otherwise lose the sign-in with "missing initial state". `deploy.ps1` has Cloud Build make the image and
publishes it in `europe-west9`, running as its own service account with access to Firestore, Gemini and
the one secret. `.gcloudignore` keeps `.env` and `data/` from being uploaded.

- At most one instance, because the vote is held in memory. A restart cancels a running vote.
- An open Tonight page keeps the instance busy through its live stream.
- The address is public. Sign-in is what keeps strangers out; there is no limit on how often they can try.
