# Movie Night

Helps a family pick a film based on who is watching tonight. Built with Angular 21 and NestJS 12.

- **[User guide](docs/user-guide.md):** install it and use it
- **[Developer guide](docs/developer-guide.md):** how it works and how to change it

<p>
  <img src="docs/images/tonight.jpg" width="250" alt="Suggestions for the people watching tonight">
  <img src="docs/images/our-films.jpg" width="250" alt="The shared watchlist, with star ratings">
  <img src="docs/images/vote.jpg" width="250" alt="A live vote between suggested films">
</p>

Screenshots use made-up family members.

## Quick start

You need Node 22.15 or newer. Use two terminals.

```powershell
cd api
npm install
npm run start:dev
```

```powershell
cd web
npm install
npm start
```

Then open http://localhost:4200.

## Roadmap

1. [x] Film search
2. [x] Ratings and a shared watchlist (stored locally for now)
3. [x] Pick who is watching and get suggestions
4. [x] Live voting
5. [x] Better suggestions with Gemini embeddings
6. [x] Google sign-in and Firestore, deployed on Cloud Run
7. [x] English and French, including film titles and descriptions
8. [x] Notes on why you liked a film, read by Gemini
9. [x] Groups, to see only the people you know

This product uses the TMDB API but is not endorsed or certified by TMDB.
