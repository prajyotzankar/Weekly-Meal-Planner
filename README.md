# Weeknight Table

A mobile-first weekly Indian meal planner built with React, Vite, and Supabase. Anonymous visitors can read the current week's saved chart; the single household account can create or regenerate charts and add dishes.

## Local development

1. Install Node.js 20.19+ or 22.12+.
2. Install project dependencies with `npm install`.
3. Copy `.env.example` to `.env` and fill in the Supabase project URL, publishable key, and the private household account email.
4. Start the app using `npm run dev`.

The password is entered only on the sign-in form. Do not put it in `.env`, source control, or Netlify environment variables. `.env` is ignored by Git.

## Supabase setup

1. Sign in at [Supabase Dashboard](https://supabase.com/dashboard). Create a project if you do not already have one. Keep the database password private; the browser app does not need it.
2. In **Project Settings → API**, copy the **Project URL** and the **publishable key** (or legacy anon/public key). Put them in `.env`:

   ```dotenv
   VITE_SUPABASE_URL=https://your-project-ref.supabase.co
   VITE_SUPABASE_PUBLISHABLE_KEY=your-publishable-key
   VITE_AUTH_EMAIL=your-private-household-login@example.com
   ```

3. In **Authentication → Sign In / Providers → Email**, disable **Allow new users to sign up**. Under **Authentication → Users**, add exactly one household user with the private email and a strong password. Do not share or commit the password.
4. Copy that user's **UID** from the Users list. Open **SQL Editor → New query**, paste the contents of [`supabase/setup.sql`](./supabase/setup.sql), replace `HOUSEHOLD_AUTH_USER_ID` in the `is_household_user` function with the user's UID (keep the single quotes), then run the query. It creates and seeds both tables, enables RLS, and installs the anonymous current-week read and household-only write policies.
5. In **Project Settings → API**, verify the browser key is the publishable/anon key, never a secret or service-role key. Restart `npm run dev` after saving `.env`.
6. Open the app and sign in once. If this week has no chart yet, that first household sign-in generates and saves it; after that, visitors can view it without logging in.

The application stores one row per Monday-start week. The `meals` JSONB column contains all 21 meal slots. The `dishes` table stores breakfast and lunch/dinner choices with a case-insensitive, trimmed uniqueness constraint. The SQL policies—not the UI—enforce read and write access.

The schedule fixes Sunday breakfast and lunch to Dosa and Wednesday, Friday, and Sunday dinners to chicken/non-veg. That leaves 10 vegetarian lunch/dinner slots (six lunches and four dinners), despite the plan's separate reference to 11; generation follows the explicit 21-slot schedule.

The app's chart and dish database operations use Supabase RPC calls over `POST`, so filters and meal data are sent in the request body rather than query strings. Email/password sign-in also uses Supabase's `POST` endpoint over HTTPS. The password is not stored by the app; Supabase hashes it server-side. The Auth response includes session tokens required for persistent sign-in and RLS-protected requests, so it cannot be reduced to only `ok`/`fail` in this browser-only architecture. A server-side proxy would be needed to keep that response out of the browser.

## Git and Netlify

This folder is a local Git repository. To publish it, create an empty repository in your Git hosting account, then add its remote and push the branch.

To deploy on Netlify:

1. Import the Git repository into Netlify.
2. Use build command `npm run build` and publish directory `dist`.
3. Add the same three `VITE_...` environment variables from `.env` in **Site configuration → Environment variables**. Do not add any password or service-role key.
4. Deploy. `public/_redirects` provides the single-page-app fallback.

Build the static site with `npm run build`; output is written to `dist`.
