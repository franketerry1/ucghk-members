# United Church of God, Hong Kong: members' website

This repository holds the members' website. Cloudflare publishes whatever is on the `main` branch: the Worker
`ucghk-members` is connected to this repository (Workers Builds) and deploys it with the settings in `wrangler.jsonc`.
There is no build step.

The public website is a separate repository, `ucghk-website`, published as its own Cloudflare Pages project.

**Search engines are kept out** in three ways: a `noindex` tag in the page, `robots.txt`, and the `X-Robots-Tag`
header in `_headers`. Unlike the public site, these stay in place after launch.

**The members' word is not a lock.** It only hides the page from a casual visitor; anyone who opens the page's
source can read everything on it. To keep the site truly private, put Cloudflare Access in front of this Pages
project (Settings, Access policy), so members sign in with a code sent to their email.

## What is here

| Path | What it is |
|---|---|
| `public/` | The website itself, served as it is: everything below until `src/` |
| `public/index.html` | The whole site, in English |
| `public/img/` | The night-sky banner photographs and the app icons |
| `public/fonts/` | The site's two typefaces (Hanken Grotesk and Literata, SIL Open Font License), served from the site itself so the lettering also loads where Google is blocked |
| `public/holy-days.ics` | The Holy Days as a calendar file, for members to add to their phones |
| `public/manifest.json` | Lets members add the site to a phone's home screen |
| `public/updates.csv` | Sermons and upcoming services, read by the page each time it opens |
| `public/_headers`, `public/robots.txt` | The search-engine settings described above |
| `wrangler.jsonc` | Cloudflare's settings for the site: the Worker's name, the `public/` folder, the R2 bucket and the D1 database |
| `src/worker.js` | Sends `/api/sermons`, `/audio/…` and `/api/store` to the three files below; everything else is answered from `public/` |
| `src/api/sermons.js` | `/api/sermons`: lists the recordings in the R2 bucket `sermons` for the Sermons page |
| `src/audio.js` | `/audio/…`: plays one recording from the bucket, with jumping and resuming |
| `src/api/store.js` | `/api/store`: the site's storage (Festival registrations, the pastor's list, messages to the pastor, speakers, announcements) in a Cloudflare D1 database. Setup steps: [STORAGE.md](STORAGE.md) |

## Sermons from R2

The Sermons page lists every audio file in the Cloudflare R2 bucket `sermons`. Upload a recording to the bucket and it
appears on the site the next time the page is opened; nothing in this repository needs to change.

- **Connecting the bucket:** done in `wrangler.jsonc` (binding `SERMONS`, bucket `sermons`). If the bucket ever has
  another name, change `bucket_name` there. Without recordings, the page uses the sheet alone.
- **Naming a file:** `2026-12-19 Walking in the Light - Mr. Chan.mp3` gives the date, the title and the speaker. Put
  "Sermonette" in the name for a sermonette. A name with no date takes the day it was uploaded.
- **With the weekly updates sheet:** a recording is matched to the sheet's Sermon row with the same date (or the same
  title, when one day has two). The sheet's title, speaker and minutes are kept, and the bucket supplies the audio.
  While the sheet still holds the example rows, the bucket's recordings replace them.
- **Custom metadata** on a file in R2 overrides the name: `title`, `title_zh`, `speaker`, `date` (YYYY-MM-DD), `kind`, `minutes`.
- Bindings (the bucket, the database) live in `wrangler.jsonc`. One added in the dashboard is removed by the next deploy.
  Secrets set in the dashboard (the words) are kept.

## Cloudflare build settings

In Workers & Pages, the `ucghk-members` Worker, Settings > Build:

- Git repository: `ucghk-members`, production branch `main`
- Build command: none (leave empty)
- Deploy command: `npx wrangler deploy` (the default)
- The Worker's name must stay `ucghk-members`, the same as `name` in `wrangler.jsonc`

## Settings to fill in before launch

These are near the top of the main script in `public/index.html`: `MAIN` (the public site's address), `CAL_URL`,
`WHATSAPP_GROUP`, and the pastor's WeChat ID in `PASTOR`. `PREVIEW_TOOLS` is already `false`. The members' word is set
in the small script just above `</head>`.

**Storage:** `REG_ENDPOINT` stays empty until the D1 database and the words are set up in Cloudflare (see
[STORAGE.md](STORAGE.md)). Then set it to `'/api/store'` and empty `PASTOR_PREVIEW_KEY`. Until then registrations,
messages and the pastor's list show as a design preview and nothing is saved.

The pastor's word and the members' word for the storage are set as encrypted secrets in the Cloudflare dashboard,
never in this repository.
