# United Church of God, Hong Kong: members' website

This repository holds the members' website exactly as it is served. Cloudflare Pages publishes whatever is on the
`main` branch; there is no build step.

The public website is a separate repository, `ucghk-website`, published as its own Cloudflare Pages project.

**Search engines are kept out** in three ways: a `noindex` tag in the page, `robots.txt`, and the `X-Robots-Tag`
header in `_headers`. Unlike the public site, these stay in place after launch.

**The members' word is not a lock.** It only hides the page from a casual visitor; anyone who opens the page's
source can read everything on it. To keep the site truly private, put Cloudflare Access in front of this Pages
project (Settings, Access policy), so members sign in with a code sent to their email.

## What is here

| Path | What it is |
|---|---|
| `index.html` | The whole site, in English |
| `img/` | The night-sky banner photographs and the app icons |
| `fonts/` | The site's two typefaces (Hanken Grotesk and Literata, SIL Open Font License), served from the site itself so the lettering also loads where Google is blocked |
| `holy-days.ics` | The Holy Days as a calendar file, for members to add to their phones |
| `manifest.json` | Lets members add the site to a phone's home screen |
| `updates.csv` | Sermons and upcoming services, read by the page each time it opens |
| `_headers`, `robots.txt` | The search-engine settings described above |
| `functions/api/sermons.js` | `/api/sermons`: lists the recordings in the R2 bucket `sermons` for the Sermons page |
| `functions/audio/[[path]].js` | `/audio/…`: plays one recording from the bucket, with jumping and resuming |
| `functions/api/store.js` | `/api/store`: the site's storage (Festival registrations, emailed to the Festival coordinator and kept only if that is turned on; messages to the pastor; speakers; announcements) in a Cloudflare D1 database. Setup steps: [STORAGE.md](STORAGE.md) |

## Sermons from R2

The Sermons page lists every audio file in the Cloudflare R2 bucket `sermons`. Upload a recording to the bucket and it
appears on the site the next time the page is opened; nothing in this repository needs to change.

- **Connecting the bucket:** in this Pages project, Settings > Bindings > Add > R2 bucket, variable name `SERMONS`,
  bucket `sermons`, for Production (and Preview if wanted). Then redeploy once. Until then the page uses the sheet alone.
- **Naming a file:** `2026-12-19 Walking in the Light - Mr. Chan.mp3` gives the date, the title and the speaker. Put
  "Sermonette" in the name for a sermonette. A name with no date takes the day it was uploaded.
- **With the weekly updates sheet:** a recording is matched to the sheet's Sermon row with the same date (or the same
  title, when one day has two). The sheet's title, speaker and minutes are kept, and the bucket supplies the audio.
  While the sheet still holds the example rows, the bucket's recordings replace them.
- **Custom metadata** on a file in R2 overrides the name: `title`, `title_zh`, `speaker`, `date` (YYYY-MM-DD), `kind`, `minutes`.
- Do not add a `wrangler.toml` to this repository: it would replace the bindings set in the dashboard.

## Cloudflare Pages settings

- Production branch: `main`
- Framework preset: none
- Build command: none (leave empty)
- Build output directory: `/`

## Settings to fill in before launch

These are near the top of the main script in `index.html`: `MAIN` (the public site's address), `CAL_URL`,
`WHATSAPP_GROUP`, and the pastor's WeChat ID in `PASTOR`. `PREVIEW_TOOLS` is already `false`. The members' word is set
in the small script just above `</head>`, and beside it the Feast word `FEAST_WORD`: whoever types that word sees only the
Festival Registration page, with no menu. Set it to `''` to switch it off.

**Storage:** `REG_ENDPOINT` stays empty until the D1 database and the words are set up in Cloudflare (see
[STORAGE.md](STORAGE.md)). Then set it to `'/api/store'` and empty `PASTOR_PREVIEW_KEY`. Until then registrations,
messages and the pastor's list show as a design preview and nothing is saved.

The pastor's word and the members' word for the storage are set as encrypted secrets in the Cloudflare dashboard,
never in this repository.

**Giving:** the Giving page shows the church's FPS and bank details from `GIVING`, just under `SERVICE` in the main
script. Fill in `fpsId`, `bankName`, `accountName`, `accountNumber` and, for wires from abroad, `swift` and
`bankAddress`. Save the FPS QR code picture from the bank as `img/fps-qr.png`. Until a value is filled in, the page
says it will be here soon, and the QR code shows only once the file is there.
