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

## 2. Add your family

1. Type a name in **Add a name** (30 characters at most) and click **Add**.
2. Repeat for each person.
3. Next to **I am:**, click your own name. Your browser remembers it.

Two people cannot have the same name.

## 3. Find and rate films

- On **Search**, type a title and click **Search**.
- Click **Add to watchlist** for films you want to watch. Click again to remove it.
- Click a star to rate a film you have seen, from 1 to 5. Click your current rating to remove it.

Rate films you disliked too. That is how the app learns what to avoid.

**Our films** shows the watchlist, then the films that are rated but not on it.

## 4. Choose tonight's film

1. Open **Tonight**.
2. Click everyone who is watching.

You get up to ten films ranked, best first, with the reasons. Films on your watchlist get an
advantage, and films in a genre someone dislikes rank lower. Films marked **New for you** are not on it: add the ones you like.
Watchlist films someone would probably dislike are listed under **Not tonight**.

Tips for better suggestions:

- Each person should rate around ten films, across different genres.
- Add a TMDB key (section 6). Without one, new films can only come from the 8 samples.
- Turn on Gemini (section 7) so films are compared by story as well as genre.

## 5. Vote together

1. On **Tonight**, choose who is watching, then click **Start a vote** (shown when there are
   at least two suggestions). The top five are on the ballot, including at least
   one new film when there is one.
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

## 8. Sign in with Google (optional on your computer)

With this on, only the people you list can use the app.

1. In the [Firebase console](https://console.firebase.google.com/), add Firebase to your Google Cloud project.
2. Under **Authentication**, enable **Google** sign-in. In its **Settings**, check that `localhost`
   is under **Authorized domains**, and add it if not.
3. Under **Project settings**, register a web app and find the `apiKey` in its `firebaseConfig`.
4. In `api/.env`, set `GOOGLE_CLOUD_PROJECT`, `FIREBASE_API_KEY` and `ALLOWED_EMAILS`
   (the family's Google addresses, separated by commas).
5. Restart the API and reload the page.

To add or remove someone, edit `ALLOWED_EMAILS` and restart the API.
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
| No "Closest film" reasons | Rate at least 3 films each, then look in terminal 1 for a line starting "Gemini is not available". |
| "This account is not on the family list" | Add the address to `ALLOWED_EMAILS` and restart the API. |
| `auth/unauthorized-domain` when signing in | Add `localhost` under **Authorized domains** (section 8). |
| Only sample films appear | Check that the file is `api/.env`, then restart the API. |
| A search with an empty box shows nothing | Normal with real data. Type a title. |
