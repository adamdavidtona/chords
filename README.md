# Half Step

Church song library with chord transposing. Free to host: GitHub Pages for the site, Firebase (free Spark plan) for songs and logins.

## One-time setup
1. In `config.js`, paste your Firebase web config.
2. Firebase console > Firestore Database > Rules: paste `firestore.rules` and click Publish.
3. Firebase console > Authentication > Settings > Authorized domains: add your GitHub Pages domain (for example `yourname.github.io`).
4. Open the site. The first account you create becomes the admin. Add your team from the account button > Team.

## Roles
- Admin: add, edit and delete songs; make shared setlists; manage the team.
- Member: open songs, transpose, play shared setlists, make their own setlists.

`viewer/` is the PDF / Word / photo transposer.
