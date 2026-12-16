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

v4 used Cloudflare Turnstile on a **Netlify Forms** POST to `/__forms.html`. That path does not map cleanly to Workers + EmDash, so contact currently uses the portfolio **mailto** block. A Turnstile-backed Workers form (with email delivery) is a follow-up when CF secrets + a mail provider are wired.
