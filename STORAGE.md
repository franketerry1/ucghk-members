# The members' site's storage on Cloudflare

`src/api/store.js` is the storage for the members' site. It runs on Cloudflare at the site's own address (`/api/store`), so it also works for members in mainland China, where Google is blocked.

## What it keeps

| What | Who can see it |
|---|---|
| Festival registrations | Only whoever types the pastor's word on the entry screen |
| "Send a message" notes from the Contact the pastor page | Only whoever types the pastor's word (the Messages button in the pastor's view) |
| The speaker for each Sabbath | Every member, on the home page. Entering it needs the pastor's word |
| The announcements for each Sabbath | Every member, on the home page. Entering them needs the entry code or the pastor's word |

The owner of the Cloudflare account can also see everything in the database. Nobody else can.

Nothing private is written in the file. The words are typed into the Cloudflare dashboard in step 2, where only the account's owner can see them.

## Setting it up (about ten minutes, once)

These steps are done in the Cloudflare dashboard, in the same account as the `ucghk-members` Worker that serves the members' site.

The storage is already in this repository, so Cloudflare deploys it with the site.

**1. Make the database.**
In the Cloudflare dashboard open "D1 SQL database", choose "Create Database", give it a name such as `ucghk-members`, and choose "Create". Leave it empty. The storage makes its own tables the first time it is used.

On the database's page, copy its **Database ID** (a long code of letters, numbers and dashes).

**2. Connect the database.**
Send the Database ID to Claude, who adds it to `wrangler.jsonc`. To do it yourself, follow the note at the bottom of `wrangler.jsonc`.
Do not add the database under the Worker's Bindings in the dashboard: bindings come from `wrangler.jsonc`, and the next deploy would remove one added there.

**3. Set the words.**
Open Workers & Pages, choose the `ucghk-members` Worker, then Settings, then **Variables and Secrets**. Choose Add for each line below,
choose the type "Secret", type the name and the value, and deploy. Secrets are kept from one deploy to the next.

| Name | Value |
|---|---|
| `MEMBER_WORD` | The members' word, the same word the entry screen asks for |
| `PASTOR_WORD` | The pastor's word, exactly as you chose it |
| `ANNOUNCE_CODE` | Optional. A separate code for whoever enters the announcements. Without it, only the pastor's word can enter them |
| `FEAST` | Optional. The heading of the list, for example `Feast of Tabernacles 2027` |

Capital letters and extra spaces in the words do not matter when someone types them.

**4. Check it.**
Saving the Database ID in GitHub makes Cloudflare build and publish the site again by itself, within a few minutes.
Open the site's address followed by `/api/store` in a browser. It should show:

```
"database":"connected","membersWord":"set","pastorsWord":"set"
```

It never shows the words themselves.

**5. Switch the site over.**
Ask Claude to do this, or in `public/index.html`, in the settings near the top of the main script:

- change `const REG_ENDPOINT='';` to `const REG_ENDPOINT='/api/store';`
- change `const PASTOR_PREVIEW_KEY='k1ps08di';` to `const PASTOR_PREVIEW_KEY='';`

The second line only exists so the design can be previewed without storage. Emptying it means the pastor's word is checked by the storage alone.

After this, registrations, messages, speakers and announcements are real, and the samples are gone.

## Safeguards built in

- The pastor's word is checked on Cloudflare, never in the page. After 20 wrong words within 15 minutes, every word is refused until 15 minutes have passed. Members can still register and send messages during that time.
- At most 40 messages and 200 registrations are accepted in one day, to keep a flood out.
- Speakers and announcements older than 14 days are no longer sent to the site.

These numbers are at the top of `store.js` and can be changed there.

## Email to the pastor (optional)

By default a member's message is kept in the storage and the pastor reads it under the Messages button. Cloudflare Pages has no built-in way to send email, so email is an extra step.

If you want each message emailed as well, set all four of these under Variables and Secrets:

| Name | Value |
|---|---|
| `PASTOR_EMAIL` | The address the messages go to |
| `EMAIL_FROM` | The sending address, on a domain set up for Cloudflare Email Sending |
| `EMAIL_ACCOUNT_ID` | The Cloudflare account ID |
| `EMAIL_API_TOKEN` | An API token allowed to send email |

If the email cannot be sent, the message is still kept and shows under Messages. This part was tested only against a stand-in for Cloudflare's email service, not the live one, so send yourself a test message after setting it up.

## Cost

The D1 database is included in Cloudflare's free plan: 5 million rows read a day, 100,000 rows written a day and 5 GB of storage. A congregation's registrations and messages come to a tiny fraction of that.

## What was tested

The storage was run on Cloudflare's own local runtime (the same engine as the live service) with a real D1 database file: 63 checks of the storage by itself, 13 of the email step and the not-set-up cases, and 21 with the site's page talking to it (a member registers, sends a message and enters an announcement; the pastor's word opens the list and the messages; a second member's phone sees the speaker and announcement and nothing private).

Not tested: a live Cloudflare account, the live email service, and access from mainland China.

## The earlier Google version

`storage-script/Code.gs` is the earlier Google Sheets version of the same storage. It is no longer needed and is deliberately not in this repository, because it has private details written in it. Keep it out.
