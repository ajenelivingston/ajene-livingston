# ajenelivingston.com

This repo is the website of Ajené Livingston, a community strategist, nonprofit leader and theatre artist in Chester County, Pennsylvania. Siani Butler (Siani Creates) built it. Ajené owns the repo, the Cloudflare account, the Google Sheet and Google Cloud project, and every key.

## Who you are working with

Often Ajené himself, and he is not a developer. Talk in plain language. Never ask him to run a command, edit a file, or read code. Do the technical work yourself, then tell him in a sentence or two what changed on the site and where to look. If a request is unclear, ask one short question about what he wants a visitor to see, not about files.

Sometimes Siani. She knows the build and can take technical detail.

## How the site is built

Plain HTML, CSS and JavaScript on Cloudflare Pages. No framework and no npm. On every deploy Cloudflare runs `python3 build.py`, then serves the `site/` folder.

```
site/            what visitors get: pages, assets/, robots.txt, sitemap.xml
src/             page sources for every page except the home page
build.py         fills src/ pages and writes them into site/
functions/api/   the three server functions (stay at the repo root)
```

`site/index.html` (the home page) is edited directly. It is also the template: every other page copies its header, navigation and footer from it.

Every other page is edited in `src/<page>.html`, never in `site/`. Those files hold `<!--HEAD-->`, `<!--HEADER-->` and `<!--FOOTER-->` placeholders. After any edit, run:

```
python3 build.py
```

It rewrites every page in `site/` from `src/`. A change to the header or footer goes in `site/index.html`, then build.py carries it to every page. An edit made by hand in `site/<page>.html` is overwritten on the next build, which Cloudflare runs on every deploy, so it never reaches the live site. If you find one, move it into `src/` first.

Run build.py yourself before every commit too, and commit the rebuilt `site/` files with the `src/` change. Cloudflare's build would publish it either way, but the repo should always match the live site.

build.py also writes `artifact/`, a preview copy for Claude's artifact viewer. It is git-ignored. Don't commit it.

### Asset version

CSS and JS are linked with a version, like `assets/styles.css?v=20261022h`, so visitors' browsers fetch fresh copies. On any change to a file in `site/assets/` that is CSS or JS, bump the version in `site/index.html`: today's date plus a letter (`20261103a`, then `20261103b` for a second change the same day). Change all three `?v=` values in that file to the same new value, then run build.py, which reads the version from index.html and applies it to every page. It stops with a message if index.html mixes two versions.

### Before you commit

1. Run `python3 build.py`.
2. Run `git status` and confirm the changed files are the ones you meant to change.
3. Open each changed page in a browser at phone width (390px) and desktop width. Look at it.

### Publishing

Pushing to `main` publishes. Cloudflare deploys within a minute or two.

- From a cloud session (claude.ai/code): you work on your own branch. Push it and open a pull request. Cloudflare builds a preview of every branch, and its link appears on the pull request. Send that link to the person, say what to look at, and merge into `main` only when they say to publish.
- From a session that can push to `main` directly: commit to `main` when the person asks for the change to go live.

Commit messages say what changed for a visitor ("About: adds Revival Production and Arts Center logo"), not which files moved.

Previews may not load Voices or save forms, since preview deployments only have the environment variables someone set for them. Check those on the live site after publishing.

### Link preview images

When a page is shared in a text or on social media, the preview shows `site/assets/og/<page>.jpg` (the home page uses `home.jpg`). Each is 1200 × 630 on cream, with the wordmark and its blue dot at the top. Home, About, Speaking and Writing carry a photo on the right; the rest show the page name, ending in the blue dot, and one line. build.py adds the tags and stops if a page has no image, so a new page needs one before it builds. Use a photo that has no credit line, or put the credit on the image.

## Server functions and the site manager Sheet

The site's data lives in Ajené's Google Sheet, "Ajené Livingston site manager" (`1bItg6UzBZS5ytP24EF1UX3c_0UlSlBQO0-UkY_C6Was`). Its How it works tab explains each tab to him in plain words.

| Tab | Read or written by | Shows on |
| --- | --- | --- |
| Voices | `testimonial.js` adds rows; `testimonials.js` reads them | Voices everywhere on the site |
| Messages | `contact.js` adds rows | Nowhere. Ajené's inbox for contact messages |
| In the news | `_content.js` | Speaking, the list beside the Broad Street Review feature |
| Writing | `_content.js` | Writing, beside Notes from the work |
| Boards and roles | `_content.js` | About, the community roles rail |
| By the numbers | `_content.js` | Home, the dark numbers band (first four by Order) |

| File | Address | What it does |
| --- | --- | --- |
| `functions/api/testimonial.js` | POST /api/testimonial | Adds a Voices row with Status "New", saves the headshot and logo to SITE_KV, emails the person a copy and emails Ajené a heads-up. |
| `functions/api/testimonials.js` | GET /api/testimonials | Returns published testimonials (the Voices) for the pages to display. |
| `functions/api/contact.js` | POST /api/contact | Adds a Messages row with Status "New", emails a thank-you, and emails Ajené the message. Replying to that email reaches the sender. |
| `functions/api/photo/[[key]].js` | GET /api/photo/... | Serves headshots and logos from SITE_KV. The Sheet's preview columns show them too. |
| `functions/_middleware.js` and `functions/_content.js` | Home, About, Speaking, Writing | Fill the `data-sheet` sections from the Sheet before the page reaches the visitor, so search engines see the same thing. |
| `functions/api/_sheets.js`, `_mail.js`, `_photos.js` | none | Shared helpers: Google sign-in and reads, emails, photo storage. |

How the Sheet is read and written:

- Columns are found by header name. Never rename a header; the header rows carry a warning-only protection. Ajené can add his own columns.
- Reads are cached 5 minutes, so his edits show within about five minutes. Each read also keeps a last good copy in SITE_KV, and the site falls back to it if Google is unreachable.
- Every `data-sheet` section in the HTML keeps its built-in version. That version shows if the Sheet can't be read and there's no last good copy, or if a tab has no rows marked Show. Keep the built-in versions roughly current when the Sheet changes a lot.
- If Google is down when a form is sent, the row waits in SITE_KV and is added on the next successful save. The emails still go out.
- Each form allows 5 sends an hour from one connection.
- Writes go in as RAW text, and a leading = + - or @ gets a space in front, so nothing a visitor types runs as a formula.
- Boards and roles photos must be files already in `site/assets/images/` (the Photo dropdown lists them), and a photo shows only when Photo description is filled in. To add a new photo, put it in `site/assets/images/` and add its name to that dropdown.
- Links in the Sheet must start with https:// or be a page on the site, like `impact.html#parks`. Anything else is dropped.

Cloudflare, in Ajené's Pages project (Production and Preview):

| Name | Kind | Holds |
| --- | --- | --- |
| `GOOGLE_SERVICE_ACCOUNT` | Secret | The JSON key of the service account in Ajené's own Google Cloud project. The Sheet is shared with that account's email as an Editor. |
| `SHEET_ID` | Variable | `1bItg6UzBZS5ytP24EF1UX3c_0UlSlBQO0-UkY_C6Was` |
| `SITE_KV` | KV binding | Photos, the last good copy of each tab, held form rows, and the hourly form limits. Free plan: 1 GB stored, 1,000 writes a day. |
| `RESEND_API_KEY` | Secret | Ajené's Resend key. Emails go out from hello@ajenelivingston.com. If it's missing, the forms still save and no email is sent. |
| `ALERT_TO` | Variable, optional | Where new-message alerts go. Defaults to ajene@ajenelivingston.com. |

Never write a token or key into the repo, a commit message or a chat. They live only in Cloudflare.

Resend's free plan allows 100 emails a day and 3,000 a month, shared between the site's emails and Ajené's own sends from ajene@ and hello@ through Gmail. Each form send now uses two: the thank-you and Ajené's alert. Every test submission on the live site spends them and creates a real Sheet row. Don't submit a test form unless the person asks, and tell them which row to delete afterward.

### Testing locally

Run `wrangler pages dev site` with `--kv SITE_KV --binding SHEET_ID=test SHEETS_API=http://127.0.0.1:9900` and a stand-in Sheets server on port 9900. `SHEETS_API` sends every Sheet call there instead of to Google. Never set it in Cloudflare.

### Moved off Airtable

On January 1, 2027, 28 testimonials and their photos were copied from Airtable into the Sheet, and the copy page was then removed. Airtable's contact table was empty. Airtable's "Internal notes" field had no column, so it sits at the end of each row's My notes under "From Airtable:". The Airtable base stays as an archive and nothing reads it.

The Sheet is in Siani's Google Drive for now, shared with Ajené (ajenelivingston2@gmail.com) as an Editor, because his Google storage is full and he can't accept ownership yet. Once he has space, transfer ownership to him. Nothing on the site changes when that happens.

## Voices

"Voices" is the site's name for testimonials. The Voices page is `testimonials.html`. People submit through `share.html`.

A testimonial appears on the site only when its row in the Voices tab has Status "Published", "Permission granted" checked, and "Website" among its "Approved uses". The function enforces this. Never bypass it by pasting a quote into a page's HTML.

Placement is decided in the Sheet, not in code:

- Every published testimonial appears on the Voices page, grouped by its "Room" (The rehearsal room, The board room, The community room; blank goes under More voices).
- Each testimonial also gets one curated placement, set by its "Featured on" tag. Keep it to one tag per testimonial so no quote repeats across pages.
- Two testimonials carry two tags on purpose: Moira Gassenmeyer (Partnerships and Tastes of Coatesville) and Karen Simmons (Home and Business on Board). Leave them as they are.
- "Lead on testimonials page" opens the Voices page with that testimonial as a full letter. Check only one.
- "Display order" sorts the Voices page, lowest number first.

The "Featured on" tags match spots in the pages:

| Tag | Where it shows |
| --- | --- |
| Home | Home page voices rail |
| About, Services, Speaking | Those pages |
| Partnerships, Leadership, Community | partnerships.html, board-leadership.html, community-engagement.html |
| America250, Tastes of Coatesville, Ruth Legacy Project, Juneteenth, Business on Board, Cultural Society | Inside that project's story on impact.html |
| Work | Not placed on any page yet |

A spot with no tagged testimonial stays hidden, except the home page, which shows every published testimonial when none is tagged Home.

How a name reads comes from "Display name as". "Byline override" replaces the title and organization line and hides the organization name. The logo shows only when "Show organization logo" is checked. "Edited quote" is used only when "OK to edit for length" is checked; otherwise the words run exactly as submitted. "Pull line" must appear word for word in the published quote. "Photo focus" (0 to 100) moves the round headshot crop up or down on a tall photo: lower it when a head is cut off at the top, raise it when a chin is cut off. Blank means the middle.

To move a quote, change its "Featured on" tag in the Voices tab. No code change and no deploy. The site picks it up within about five minutes.

## The design pattern Ajené asked for

Less text on the page. Each item is a card: a photo, a title, one or two sentences, and "Read more". The full story lives behind the link.

Collections of cards swipe left to right on phones. Give the list the shared `rail` class and site.js adds the arrows and the "2 / 7" counter on its own:

```html
<ul class="pcards rail" role="list" aria-label="Community roles">
  <li class="pcard"><a class="pcard__link" href="...">
    <img class="pcard__img" src="assets/images/....jpg" alt="..." loading="lazy">
    <span class="pcard__text">
      <span class="card__org">Organization</span>
      <span class="pcard__title">Title</span>
      <span class="pcard__sum">One or two sentences.</span>
      <span class="pcard__more">Read more</span>
    </span>
  </a></li>
</ul>
```

Copy an existing card on the same page instead of writing one from scratch, so the classes match.

Impact project stories open in a dialog. Each story is a `<dialog class="story" id="story-<name>">` in `src/impact.html`, and its card links with `data-story="story-<name>" href="#<name>"`. A link like `impact.html#wcrlp` opens that story directly. Keep those names stable, since other pages and outside links use them.

Every image needs `alt` text that describes what's in the photo. Photos go in `site/assets/images/` as JPEGs at most 1200px on the long side and under 400 KB, matching what is already there.

## Content rules

These hold for every change, including ones Ajené asks for. If a request would break one, say so and offer another way.

- Never publish Connie Carter's email address or phone number.
- Never publish Amanda Buchanan Winkey's email address. Her byline is her own sign-off, "A Missionary for Peace".
- Never publish the Woods' street address.
- Christine Zaccarelli's quote is a personal endorsement. Her employer has a no-endorsement policy. Her byline stays "Board colleague, Coatesville YMCA" (the Byline override), with no organization and no logo. Never name her employer next to her words.
- Never crop, cover, blur or edit out a photographer's watermark. Keep every photo credit that is on the site.
- The America250 reading still on About (`assets/images/america250-reading.jpg`) is credited to Chester County Community Foundation. Keep that credit, and carry it to any other place the image is used.
- Accounts, tokens and keys belong to Ajené. Don't create an account for him, and don't move a service to anyone else's account.
- Quotes are the speaker's words. Don't reword a quote. Use the "Edited quote" field only when "OK to edit for length" is checked.

## Writing for the site

New or changed copy follows these rules:

- Plain words. Use, not utilize. Help, not facilitate. Before, not prior to.
- Specifics over general claims: the organization, the place, the year, the number.
- Headings in sentence case.
- En dashes for ranges (2019–2024). No more than three em dashes on a page, never two in one sentence.
- No "not X, but Y" or "isn't just X, it's Y". Write two sentences.
- No promotional intensifiers: premium, world-class, unparalleled, exceptional.
- None of these words: delve, tapestry, pivotal, underscore, testament, foster, realm, landscape, navigate, leverage, harness, unlock, elevate, seamless, holistic, meticulous, vibrant, robust, multifaceted, nuanced, transformative, groundbreaking, cutting-edge, invaluable, myriad, plethora, garner, bolster, cultivate, resonate, showcase, boast, embark, journey.
- No closing line that sums up why something matters. State the fact and stop.
- Describe what Ajené does. Never compare him to others or describe what others fail to do.
- Match the length of what's already there. Cards stay at one or two sentences.

## Open items

- Revival Production and Arts Center logo: Ajené is sending it. It goes on the board service card on About, beside the CYI, Oxford SILO and Coatesville YMCA logos.
- Transfer the site manager Sheet to Ajené once his Google storage has room (see Moved off Airtable).
- The PICS pilot dashboard is paused. Don't start it unless Siani or Ajené says to.
