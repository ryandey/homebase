# homebase — Ryan Dey portfolio (2027)

Astro + [EmDash](https://emdashcms.com) on Cloudflare Workers (D1 + R2).  
Rebuild of the prior Next.js portfolio (`v4` archives the last live `main`).

## Stack

- Astro 7 + EmDash CMS (`@emdash-cms/template-portfolio-cloudflare` base)
- Cloudflare Workers, D1, R2
- Tailwind 4 (utilities) + customized EmDash design tokens (Ryan visual DNA)
- TypeScript

## Local development

```bash
npm install
npm run dev
```

Open http://localhost:4321 and complete EmDash setup at `/_emdash/admin` on first run (apply seed).

## Deploy (preview from `develop`)

```bash
npx wrangler login
npm run deploy
```

First deploy provisions D1 (`homebase`) and R2 (`homebase-media`) from `wrangler.jsonc`.  
Do not cut over production until preview is approved.

## Branching

- `develop` — rebuild / preview
- `main` — current production (prior Next site until cutover)
- `v4` — archive of the pre-rebuild live portfolio tip

## Contact / spam protection

Homepage contact posts to `POST /api/contact`. The endpoint validates name, email, and message, stores the submission in D1 (`contact_submissions`), and emails Ryan when a mail path is configured.

Turnstile renders when `PUBLIC_TURNSTILE_SITE_KEY` is set. Server verification runs when `TURNSTILE_SECRET_KEY` is also set as a Worker secret. See `.env.example`.

Mail delivery uses the Cloudflare `EMAIL` `send_email` binding plus `CONTACT_FROM_EMAIL`, or `RESEND_API_KEY` plus `CONTACT_FROM_EMAIL`. Direct email and social links stay beside the form.
