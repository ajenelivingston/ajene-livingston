# ajenelivingston.com

Website of Ajené Livingston, on Cloudflare Pages. Built by Siani Creates.

- `site/`: the published site. Cloudflare serves this folder as is.
- `src/` and `build.py`: page sources. Edit a page in `src/`, then run `python3 build.py`. The home page, `site/index.html`, is edited directly and supplies every page's header and footer.
- `functions/api/`: Pages Functions for the testimonial form, the published Voices and the contact form, all in Airtable base appS94tDjvBK7LKPT.

Cloudflare Pages settings: no framework, build command `python3 build.py`, build output directory `site`. Environment variables: `AIRTABLE_TOKEN`, `AIRTABLE_BASE`, `AIRTABLE_TABLE`, `RESEND_API_KEY`.

Email: hello@ and ajene@ajenelivingston.com forward through Cloudflare Email Routing. Thank-you emails send through Resend.

Working on the site with Claude: start with [CLAUDE.md](CLAUDE.md). It has the build steps, the Voices rules and the content rules.
