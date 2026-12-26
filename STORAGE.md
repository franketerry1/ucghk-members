# The members' site's storage on Cloudflare

`functions/api/store.js` is the storage for the members' site. It runs on Cloudflare at the site's own address (`/api/store`), so it also works for members in mainland China, where Google is blocked.

## What it keeps

| What | Who can see it |
|---|---|
| Festival registrations | Not kept. Each one is emailed to the Festival coordinator as it comes in, and only a tally of how many are coming (numbers, no names) stays here. With `KEEP_REGISTRATIONS` set to `yes` they are saved too, and only whoever types the pastor's word on the entry screen sees them |
| "Send a message" notes from the Contact the pastor page | Only whoever types the pastor's word (the Messages button in the pastor's view) |
| The speaker for each Sabbath | Every member, on the home page. Entering it needs the pastor's word |
| The announcements for each Sabbath | Every member, on the home page. Entering them needs the entry code or the pastor's word |

The owner of the Cloudflare account can also see everything in the database. Nobody else can.

Nothing private is written in the file. The words are typed into the Cloudflare dashboard in step 2, where only the account's owner can see them.

## Setting it up (about ten minutes, once)

These steps are done in the Cloudflare dashboard, in the same account and Pages project that serves the members' site.

The file is already in this repository, so Cloudflare deploys it with the site.

**1. Make the database.**
In the Cloudflare dashboard open "D1 SQL database", choose "Create Database", give it a name such as `ucghk-members`, and choose "Create". Leave it empty. The storage makes its own tables the first time it is used.

**2. Connect the database and set the words.**
Open Workers & Pages, choose the members' site's Pages project, then Settings.

- Under **Bindings**, choose Add, then "D1 database". Variable name: `DB` (capital letters). Database: the one made in step 1. Save.
- Under **Variables and Secrets**, choose Add for each line below, type the name and the value, choose "Encrypt", and save.

| Name | Value |
|---|---|
| `MEMBER_WORD` | The members' word, the same word the entry screen asks for |
| `PASTOR_WORD` | The pastor's word, exactly as you chose it |
| `ANNOUNCE_CODE` | Optional. A separate code for whoever enters the announcements. Without it, only the pastor's word can enter them |
| `FEAST` | Optional. The heading of the list, for example `Feast of Tabernacles 2027` |

Capital letters and extra spaces in the words do not matter when someone types them.

**3. Deploy again.**
Settings only take effect on the next deployment. In the Pages project open Deployments and choose "Retry deployment" on the latest one, or simply push any change to GitHub.

**4. Check it.**
Open the site's address followed by `/api/store` in a browser. It should show:

```
"database":"connected","membersWord":"set","pastorsWord":"set"
```

It never shows the words themselves.

**5. Switch the site over.**
Ask Claude to do this, or in `index.html`, in the settings near the top of the main script:

- change `const REG_ENDPOINT='';` to `const REG_ENDPOINT='/api/store';`
- change `const PASTOR_PREVIEW_KEY='k1ps08di';` to `const PASTOR_PREVIEW_KEY='';`

The second line only exists so the design can be previewed without storage. Emptying it means the pastor's word is checked by the storage alone.

After this, registrations, messages, speakers and announcements are real, and the samples are gone. Registrations are emailed to the Festival coordinator and not kept, so the email settings below must be in place first.

## Safeguards built in

- Members see only how many people have registered for the Feast (a number on the Feast page), never any names or details.

- The pastor's word is checked on Cloudflare, never in the page. After 20 wrong words within 15 minutes, every word is refused until 15 minutes have passed. Members can still register and send messages during that time.
- At most 40 messages and 200 registrations are accepted in one day, to keep a flood out.
- Speakers and announcements older than 14 days are no longer sent to the site.

These numbers are at the top of `store.js` and can be changed there.

## Emails: registration confirmations and messages

Three kinds of email can go out from the storage, both through Cloudflare's Email Service:

- Everyone who registers for the Feast gets an email confirming their registration, with a summary of what they entered and their reference number. The registration form asks for an email address and does not send without one.
- Each registration is emailed, as it comes in, to the Festival coordinator: the address in `REG_EMAIL`, or `PASTOR_EMAIL` when only that one is set. Replying to it reaches the household. Unless `KEEP_REGISTRATIONS` is `yes`, this email is the only record, so until email is set up the Festival Registration page tells members that registrations cannot be sent yet.
- If you choose, each member's message is emailed to the pastor too. Without this, messages are kept and the pastor reads them under the Messages button.

Set these under Variables and Secrets:

| Name | Value |
|---|---|
| `EMAIL_FROM` | The sending address, on a domain set up for Cloudflare Email Sending |
| `EMAIL_ACCOUNT_ID` | The Cloudflare account ID |
| `EMAIL_API_TOKEN` | An API token allowed to send email |
| `REG_EMAIL` | The Festival coordinator's address, where each registration is emailed as it comes in. Left out, registrations go to `PASTOR_EMAIL` |
| `KEEP_REGISTRATIONS` | Optional. `yes` saves registrations in the database as well, so the pastor sees the list on the site. Left out, they are only emailed and nothing but the tally is kept |
| `PASTOR_EMAIL` | Optional. The address members' messages are also emailed to |

The first three turn email on. `REG_EMAIL` (or `PASTOR_EMAIL`) is where registrations go, and without one of them registrations cannot be sent. `PASTOR_EMAIL` also has messages emailed.

Before any email can go out:

1. Set up the sending domain in the Cloudflare dashboard: Compute, then Email Service, then Email Sending, then Onboard Domain. When the domain's DNS is on Cloudflare, it adds the records it needs (on `cf-bounce.` of the domain, plus DKIM and DMARC).
2. Check the plan. On the Workers Free plan, Cloudflare sends only to verified destination addresses, which suits emails to the pastor but not confirmations to every member. Confirmations to members are likely to need the Workers Paid plan.

Until the first three are set, registrations are still saved, and the thank-you screen gives the person their reference number instead of saying an email is on its way. If an email cannot be sent, the registration or message is still kept.

This part was tested only against a stand-in for Cloudflare's email service, not the live one, so register yourself once and send yourself a test message after setting it up.

Sources: [Send emails](https://developers.cloudflare.com/email-service/get-started/send-emails/) and [REST API](https://developers.cloudflare.com/email-service/api/send-emails/rest-api/) in Cloudflare's documentation.

## Cost

The D1 database is included in Cloudflare's free plan: 5 million rows read a day, 100,000 rows written a day and 5 GB of storage. A congregation's registrations and messages come to a tiny fraction of that.

## What was tested

The storage was run on Cloudflare's own local runtime (the same engine as the live service) with a real D1 database file: 67 checks of the storage by itself, 13 of the email to the pastor and the not-set-up cases, 15 of the registration confirmation email, and 22 with the site's page talking to it (a member registers and is told their reference, sends a message and enters an announcement; the pastor's word opens the list and the messages; a second member's phone sees the speaker and announcement and nothing private).

Not tested: a live Cloudflare account, the live email service, and access from mainland China.

## The earlier Google version

`storage-script/Code.gs` is the earlier Google Sheets version of the same storage. It is no longer needed and is deliberately not in this repository, because it has private details written in it. Keep it out.
