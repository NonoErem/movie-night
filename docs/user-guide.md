# User guide

Movie Night helps you choose a film that suits the people watching.

## 1. Install and start

You need [Node.js](https://nodejs.org/) 22.15 or newer. Open two terminals in the project folder.

Terminal 1, the API:

```powershell
cd api
npm install
npm run start:dev
```

Terminal 2, the website:

```powershell
cd web
npm install
npm start
```

Open http://localhost:4200. Keep both terminals running. Press `Ctrl+C` in each to stop.

You only need `npm install` the first time, or after the dependencies change.

### Choose a language

Click **EN** or **FR** at the top. The whole app changes, including film titles, descriptions and
posters. Each device remembers its own choice, so people can use different languages in the same
vote. A new device starts in French if its browser is set to French, otherwise in English.

A film with no French text on TMDB stays in English, as do the sample films. This guide uses the
English button names.

## 2. Add your family

1. Type a name in **Add a name** (30 characters at most) and click **Add**.
2. Repeat for each person.
3. Next to **I am:**, click your own name. Your browser remembers it.

Two people cannot have the same name.

### Groups: see only the people you know

When the list of people gets long, make a group.

1. Click **New group**, type a name, tick who belongs to it (you are ticked already) and click **Save**.
2. Next to **Group:**, click a group to see only its people, or **Everyone** to see all of them.
   **Edit group** changes the name or the people. Online, only the person who made a group can delete it, and nobody
   can take them out of it. Everyone else can **Leave group**; a group nobody is left in disappears. The starting **Family** group can only be deleted by the people listed in `ALLOWED_EMAILS`.

The group you pick sets who appears next to **I am:**, under each film's ratings, and in **Who is watching tonight?**.
You always see yourself. Your browser remembers the group, so each person can look at a different one.
A person you add while a group is open joins that group.

On your computer without sign-in, a group is only a filter: everybody's films and ratings stay in the same library.

**With sign-in on (online), groups decide who you can see.** You only see yourself and the people in your groups, and
only their ratings. Nobody else's name is sent to your browser. To get to know someone:

1. Open your group with **Edit group** and click **Share link**. On a phone this opens the share menu (Messages,
   WhatsApp...); elsewhere it copies the link. They open it, sign in with Google and choose a name: they are then in
   the app and in your group. The link works even for someone who has never used the app, so send it only to people
   you want in. The app has room for 10 people in all.
2. Or click **Copy code** and send the code. Someone already using the app clicks **Join a group**, **Paste** (or
   types the code) and **Join**.

The first time the app starts after this was added, the people who were already here (and everyone you listed in
`ALLOWED_EMAILS`) are put in a group called **Family**. People who joined through the invite link start with only
themselves. Films already on the old shared watchlist went to the **Family** group's people. While a vote runs, its voters' names show to everyone.

## 3. Find and rate films

- On **Search**, type a title. Results appear when you stop typing; Enter or **Search** runs it at once.
- Click **Add to watchlist** for films you want to watch. Click again to remove it. Each person has their own list;
  a film also shows who else in your group wants it.
- Click a star to rate a film you have seen, from 1 to 7. Your score appears beside the stars, for example 5/7.
  Click your current rating to remove it.
- After rating, click **Say why** to write a sentence or two on why you liked or disliked it. With Gemini on
  (section 7), the app uses your notes to guess what you would think of other films. Only you can read your notes.

Rate films you disliked too. That is how the app learns what to avoid.

**Our films** shows the films that you and the people of the open group want to watch (with **Everyone**, everybody you
can see). The group bar is not on **Search**. Films you rated but took off your list are still used for suggestions,
and suggestions only count the watchlists of the people watching.

### Build your taste profile

New here? Open **Taste**. It shows films one at a time: mostly the most watched, mixed with less famous ones, world
cinema and well-known films of one genre after another (comedy, animation, horror, romance…). If you skip a few
blockbusters, it moves on to less famous and little-known films, such as Still Walking or Burning; if you skip
little-known films, it keeps to famous ones. To learn your taste quickly it
looks for variety: genres you have seen little of come first, and it never shows more than two films of one saga, such
as Harry Potter. Click a star to rate one, or **Haven't seen it / Don't remember** to skip it (this device remembers, so it will
not come back). Skip a kind of film a few times, such as superhero films or a genre, and it comes up less; rate some
again and it comes back. A bar shows how many you have
rated; at 10, your profile is ready and suggestions know your taste. You can keep going with **Rate more films**.
Films you rated anywhere else count too. Below the film to rate, **Films you rated** lists them, the latest first:
click a star there to change a rating.

To start again, click **Reset my tastes**, just under the **Your taste** title. It first says what will go (your ratings,
your notes and the films you skipped there) and only resets once you click **Yes, reset my tastes**. Your watchlist
stays. This cannot be undone.

## 4. Choose tonight's film

1. Open **Tonight**.
2. Click everyone who is watching.

You get up to ten films ranked, best first, with the reasons. Films on your watchlist get an
advantage, and films in a genre someone dislikes rank lower. Films marked **New for you** are not on it: add the ones you like.
Watchlist films someone would probably dislike are listed under **Not tonight**.

**Where can you watch?** Before the films, choose your country (France at first) and tick the platforms you
use, such as Netflix or Canal VOD (**Show all platforms** lists the less known ones). Only films on those
platforms are then suggested and put to the vote, from your watchlist or new. Tick none to see films from
anywhere. Rental shops rent almost everything, so ticking one leaves many films in. Each film shows the logos
of the subscriptions it is in and of your rental shops, with a link to all the other sites. Your choice is
remembered on that device. The data comes from JustWatch through TMDB, needs a TMDB key, and can be a few days
behind when a film leaves a platform.

**Not in the mood for…** You can like animation and still not want a cartoon tonight. Open this panel and tap
the genres nobody feels like, such as Animation or Horror: films of those genres are left out of tonight's
suggestions and vote. It changes nobody's tastes, and it is forgotten when you leave the page.

Tips for better suggestions:

- Each person should rate around ten films, across different genres.
- Add a TMDB key (section 6). Without one, new films can only come from the 8 samples.
- Turn on Gemini (section 7) so films are compared by story as well as genre.

## 5. Vote together

1. On **Tonight**, choose who is watching, then click **Start a vote** (shown when there are
   at least two suggestions). The top five are on the ballot, including at least
   one new film when there is one. With platforms ticked, only films on them
   are on the ballot.
2. Each voter opens **Tonight**, chooses their name next to **I am:** and picks a film.
   You can change your pick until the last person has voted.
3. The winner appears on every screen. A tie goes to the film suggested higher.

One vote runs at a time. Restarting the API ends it.

You can share one device by switching the name between picks.

### Voting from phones (optional)

On a home network you trust, start the website with:

```powershell
npm start -- --host 0.0.0.0
```

Then open `http://YOUR-COMPUTER-IP:4200` on each phone, on the same Wi-Fi. `ipconfig` shows
the IPv4 address. Windows may ask to allow Node.js through the firewall.

There is no sign-in, so anyone on that network can use the app while it runs.
Never do this on public Wi-Fi.

## 6. Use real film data (optional)

Without a key, the app only knows 8 sample films.

1. Create an account on [TMDB](https://www.themoviedb.org/signup).
2. In your account settings, open **API**, request a key and copy the **API Read Access Token**.
3. Copy `api/.env.example` to `api/.env` and paste the token after `TMDB_READ_TOKEN=`.
4. Stop the API with `Ctrl+C` and start it again.

Keep the token private. Git already ignores `.env`.

Real films come with posters. For films you saved before, run this once from the `api` folder:

```powershell
npm run posters
```

## 7. Better suggestions with Gemini (optional)

Gemini compares what films are about, so two thrillers are no longer treated as the same thing.
It needs a Google Cloud project with billing set up, and each person needs at least 3 ratings.

1. [Enable the Vertex AI API](https://console.cloud.google.com/apis/library/aiplatform.googleapis.com)
   for your project (Google may show it as "Agent Platform API").
2. Install the [Google Cloud CLI](https://cloud.google.com/sdk/docs/install), open a new terminal and sign in:

```powershell
gcloud auth application-default login
```

```powershell
gcloud auth application-default set-quota-project YOUR_PROJECT_ID
```

3. In `api/.env`, set `GOOGLE_CLOUD_PROJECT=` to your project ID.
4. Restart the API.

When it works, reasons include "Closest film Sam rated: ...". Each film is sent to Google once.
Only its title, year, genres and summary are sent, never names or ratings. Google charges a small
amount for this, so keep a budget alert.

### Notes about films

Notes (section 3) go to Gemini too, but only when Gemini is on. When you pick who is watching tonight, the app
sends those people's notes and star ratings, plus the films to judge, to Google Cloud. People appear as the
letters A, B and C, not by name, and nobody's notes are sent unless they are watching. Don't write anything
you wouldn't want Google Cloud to process.

Gemini then guesses what each person would give each film from their own words, and the guess counts more than a
genre or a story match. If it thinks someone would dislike a film (2 out of 7 or less), the film moves to
**Not tonight**. Reasons read "From their notes, Sam would give about 2/7: ...", in English or French. Gemini
only comments when the notes tell it something, so most films are unaffected.

- The first Tonight list after a note changes takes about 5 to 10 seconds. After that the answers are kept
  until the API restarts.
- If Gemini cannot answer, the notes are simply left out and everything else works.
- The model is `gemini-3.5-flash`. Google retires models after a while: when it stops answering, set `GEMINI_MODEL=`
  in `api/.env` (and in `deploy.ps1` online) to a current one.
- Some Google accounts get "Access requires an eligible paid billing account" for these newer models.
  Upgrading a free-trial billing account to a paid one fixes it; your free credit stays.

## 8. Sign in with Google (optional on your computer)

With this on, only the people you list, or who got your invite link, can use the app.

1. In the [Firebase console](https://console.firebase.google.com/), add Firebase to your Google Cloud project.
2. Under **Authentication**, enable **Google** sign-in. In its **Settings**, check that `localhost`
   is under **Authorized domains**, and add it if not.
3. Under **Project settings**, register a web app and find the `apiKey` in its `firebaseConfig`.
4. In `api/.env`, set `GOOGLE_CLOUD_PROJECT`, `FIREBASE_API_KEY` and `ALLOWED_EMAILS`
   (the family's Google addresses, separated by commas).
5. Restart the API and reload the page.

### One name per person

With sign-in on, each Google account chooses a name the first time, and keeps it. Only that account can
rate and vote with it. Names created before can be claimed by whoever they belong to, with their ratings.
A name nobody claimed can still be picked as watching on **Tonight**, but cannot rate or vote, so a child
without a Google account cannot do either.

If someone took the wrong name, open the document `family/library` in the Firestore console and delete
their line under `owners`. They choose again on their next visit.

### Invite people with a link

Set `INVITE_CODE` in `api/.env` to a long random text (16 characters or more). Anyone who opens
`<the app's address>/#invite=<the code>` and signs in with Google gets in, until **10 people** use the
app, counting those in `ALLOWED_EMAILS`.

- **Share the link only with people you trust.** Whoever has it can take a free place, and then sees
  and changes everything. Never put it on your portfolio or GitHub.
- **Stop new joins:** change or empty `INVITE_CODE`, then restart (online: deploy again).
- **Remove someone who joined:** delete their address from the document `family/access` in the
  Firestore console (on your computer without Firestore: `api/data/access.json`), and change the code,
  or the old link lets them back in. It takes effect within a minute.
With sign-in on, voting from a phone over Wi-Fi (section 5) also needs your computer's address
under **Authorized domains**.

## 9. Keep your data in Firestore (needed to put the app online)

1. In the [Firebase console](https://console.firebase.google.com/), create a **Firestore Database** in
   **production mode**, with the name `(default)`. Choose a location near you: it cannot be changed.
2. Sign in with the Google Cloud CLI as in section 7.
3. In `api/.env`, set `GOOGLE_CLOUD_PROJECT`.
4. Copy what you already have, from the `api` folder:

```powershell
npm run migrate
```

5. In `api/.env`, set `STORAGE=firestore` and restart the API.

The copy happens only into an empty database, and your local files stay where they are.

## 10. Put it online

Your family can then use it from any phone, with your computer off. You need sections 6, 8 and 9 done,
and the Google Cloud CLI signed in with `gcloud auth login`.

From the project folder:

```powershell
powershell -ExecutionPolicy Bypass -File .\deploy.ps1
```

It takes a few minutes and ends with the app's address. The first time, register that address twice:

1. [Firebase console](https://console.firebase.google.com/), **Authentication > Settings > Authorized domains**:
   add the address without `https://`.
2. [Google Cloud credentials](https://console.cloud.google.com/apis/credentials): open the **Web client** under
   OAuth 2.0 Client IDs and add `https://<address>/__/auth/handler` to **Authorized redirect URIs**.

Then run the command **a second time**, so sign-in uses the app's own address. Without this, sign-in
fails on some phones with "missing initial state".

Tell your family to open the link in Chrome or Safari: Google refuses to sign in inside the browsers
built into messaging apps.

- **Publish a change to the app or its settings:** run the same command again. New people only need the invite link.
- **Take it offline:** delete the `movie-night` service in the [Cloud Run console](https://console.cloud.google.com/run).
- **Cost:** a family's use should stay small, but Google can charge, so keep your budget alert.

## Your data

Everything is saved in `api/data/library.json` on this computer, unless you chose Firestore (section 9).
With Firestore, it is in the document `family/library`, which you can see and edit in the console.

- **Back up:** copy that file.
- **Start over:** delete it.
- **Rename or remove a person:** there is no button yet. Stop the API and edit the file.

Without sign-in (section 8), anyone who reaches the app can read and change everything. Even with it,
family members can rate as one another.

## Problems

| What you see | What to do |
|---|---|
| "Could not reach the API" or "Search failed" | Check that terminal 1 is running without errors. |
| `Cannot read properties of null (reading 'edgesOut')` | Run `npx -y npm@11 install` instead of `npm install`. |
| "The film database is not responding" | Check your internet connection and the TMDB token. |
| Port 3000 or 4200 already in use | Stop the other program, or the earlier copy of the app. |
| Notes have no effect, and terminal 1 says "Gemini could not read the notes" | See the end of section 7: the model name or the billing account. |
| No "Closest film" reasons | Rate at least 3 films each, then look in terminal 1 for a line starting "Gemini is not available". |
| "This account does not have access" | Open the invite link, or add the address to `ALLOWED_EMAILS` and restart. |
| "Movie Night is full" | Remove someone (section 8).  |
| `auth/unauthorized-domain` when signing in | Add `localhost` under **Authorized domains** (section 8). |
| Only sample films appear | Check that the file is `api/.env`, then restart the API. |
| A search with an empty box shows nothing | Normal with real data. Type a title. |
