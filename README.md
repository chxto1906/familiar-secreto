# Familiar Secreto 🎁

A Christmas-themed PWA to run a family Secret Santa: nobody draws a member of their own family, kids can receive their result on a guardian's WhatsApp, and every result is delivered through a WhatsApp link.

## How it works

0. **Admin lock**: on first launch the organizer creates a username and password. The app asks for them on every new session (until the tab or installed app is closed). The reveal page never asks for a login.
1. **Evento**: name, budget, date, note and the default country code for phone numbers.
2. **Familias**: add families and their members. A kid's result goes to a responsible adult or to any number the organizer types.
3. **Sorteo**: a random draw (Web Crypto) that never pairs people from the same family.
4. **Envío**: one WhatsApp message per phone number (`wa.me` link). The message carries a "scratch to reveal" link, so the organizer never sees who drew whom.

The receiver's name (and the description, if any) travels inside the URL fragment (`reveal.html#...`), in a compact format; event name, budget and date go only in the WhatsApp text to keep the link short. Links made with the older `v1.` format still open. It is obfuscated and checksummed, **not encrypted**: it keeps the result out of plain sight, but it is not a security boundary.

All data stays in the organizer's browser (`localStorage`). There is no backend. The organizer can keep several independent sorteos and duplicate one to reuse its families (results are never copied).

### Funny presentation for the gift day

Each member can have an optional description ("¿Cómo es?", clues separated by commas). It travels in the reveal link of whoever drew that person. As soon as the name is revealed, the page shows a brief, funny line that always starts with "Mi familiar secreto…" and gives clues without saying the name. The giver sees the clues in an editable box, can add or change them (saved on their phone for that link) and ask for **"Otra opción"** as many times as they want.

- It uses Google **Gemini** (free tier: `gemini-flash-lite-latest`, then `gemini-flash-latest` if the first is overloaded). Only the description is sent, never names.
- If there is no key, or the AI fails, times out or is rate limited, it falls back to local templates, so it always works, even offline.

#### Setting up the Gemini key

The key ends up in the public page (there is no server), so it must never be committed and must be restricted:

1. Create a free key at [Google AI Studio](https://aistudio.google.com/apikey). Do not enable billing for its project: then the worst case of abuse is an exhausted free quota.
2. In [Google Cloud → Credentials](https://console.cloud.google.com/apis/credentials), edit the key: *Application restrictions* → *Websites* → `https://chxto1906.github.io/*`, and *API restrictions* → *Generative Language API*.
3. In the GitHub repo: *Settings → Secrets and variables → Actions → New repository secret*, name `GEMINI_API_KEY`.
4. Re-run the *Deploy to GitHub Pages* workflow. It injects the key into `js/config.js` only in the deployed copy.

### About the admin lock

The password is stored only as a salted PBKDF2-SHA256 hash. Because there is no server, the lock protects the organizer's device from casual access; someone with developer tools on that same device could bypass it. "Olvidé mi contraseña" wipes the admin **and all sorteos**, otherwise it would be a way around the lock.

## Run locally

```bash
npm run dev     # http://localhost:5173
npm test        # node --test, no dependencies
```

## Deploy

Reveal links must point to a public HTTPS URL, so publish the folder as a static site (Netlify Drop, GitHub Pages, Vercel or Cloudflare Pages). Then open it from the organizer's phone and install it ("Add to Home Screen").

This repo deploys with GitHub Actions (`.github/workflows/pages.yml`) on every push to `main`: it runs the tests, injects the Gemini key and publishes the site.

The service worker loads app files network-first (fresh when online, cached when offline). When you add or rename a file, add it to `APP_SHELL` and bump `VERSION` in `sw.js`.
