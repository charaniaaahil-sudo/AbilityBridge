# AbilityBridge

Inclusive marketplace: HTML/CSS/JS front end, Node.js + Express back end, Supabase (database + login).
The only thing you must add is your Supabase keys.

## Setup (about 10 minutes)

1. **Create a Supabase project** at https://supabase.com/dashboard.
2. **Create the tables:** SQL Editor, New query, paste all of `supabase/schema.sql`, click Run.
3. **Copy your keys:** Project Settings, API. You need the Project URL, the `anon` key and the `service_role` key.
4. **Server keys:** copy `.env.example` to `.env` and fill in the three Supabase values.
5. **Browser keys:** open `public/config.js` and paste the Project URL and the `anon` key only.
   Never put the `service_role` key in `public/`.
6. **Run it:**
   ```bash
   npm install
   npm run dev
   ```
   Open http://localhost:3000
7. In Supabase, Authentication, URL Configuration: set Site URL to `http://localhost:3000`
   (for quick testing you can also turn off "Confirm email").

## Folders
```
public/             pages, CSS, browser JS and config.js
public/assets/      style.css (design) and app.js (all page logic)
server/index.js     the API
supabase/schema.sql database tables, security rules and the service price list
```

## Deploy
Easiest: one Render Web Service (Build `npm install`, Start `npm start`), add the `.env` values in
Render's Environment settings, then add your Render URL in Supabase Authentication, URL Configuration.

## Change service prices
Edit the `insert into public.service_catalog` rows in `schema.sql`, or edit the table in Supabase Table Editor.

## Before a public launch
Payments and image uploads are not included. Add moderation, terms/privacy pages and rate limiting.
To make someone an admin, change `account_type` in the Supabase Table Editor (users cannot do it themselves).

## Deploy on Vercel
1. Upload this project to GitHub (keep the folder structure; `.env` is never uploaded).
2. In Vercel: Add New, Project, import the GitHub repository. Leave all build settings as they are.
3. Before deploying, open Environment Variables and add `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`.
4. Deploy. Then copy your Vercel URL into Supabase, Authentication, URL Configuration (Site URL).
Keys in `public/config.js` (URL and anon key only) must be filled in before you upload.
