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
| `index.html` | The whole site: English and Chinese (the switch is in the header) |
| `img/` | The night-sky banner photographs and the app icons |
| `manifest.json` | Lets members add the site to a phone's home screen |
| `updates.csv` | Sermons and upcoming services, read by the page each time it opens |
| `_headers`, `robots.txt` | The search-engine settings described above |
| `functions/api/sermons.js` | `/api/sermons`: lists the recordings in the R2 bucket `sermons` for the Sermons page |
| `functions/audio/[[path]].js` | `/audio/…`: plays one recording from the bucket, with jumping and resuming |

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

These are near the top of the main script in `index.html`: `MAIN` (the public site's address), `PREVIEW_TOOLS`
(set to `false`), `REG_ENDPOINT` and `ANN_ENDPOINT` (the Google Sheet storage script), `CAL_URL`, and
`WHATSAPP_GROUP`. The members' word is set just above `</head>`.
