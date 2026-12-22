<h1 align="center">🍽️ Weeknight Table | Weekly Meal Planner</h1>

<p align="center">
  <img alt="React" src="https://img.shields.io/badge/react-%2320232a.svg?style=for-the-badge&logo=react&logoColor=%2361DAFB">
  <img alt="Vite" src="https://img.shields.io/badge/vite-%23646CFF.svg?style=for-the-badge&logo=vite&logoColor=white">
  <img alt="Supabase" src="https://img.shields.io/badge/supabase-%233FCF8E.svg?style=for-the-badge&logo=supabase&logoColor=white">
  <img alt="Netlify" src="https://img.shields.io/badge/netlify-%23000000.svg?style=for-the-badge&logo=netlify&logoColor=%2300C7B7">
</p>

> A mobile-first Indian meal planner for managing a saved Monday-to-Sunday
> chart, dish and ingredient catalogs, and per-dish recipes.

**Live app:** [Weeknight Table](https://weeklymealplannar.netlify.app/)

[![Netlify Status](https://api.netlify.com/api/v1/badges/d0525ff7-03e3-4fae-b98a-a875c12fc55c/deploy-status)](https://app.netlify.com/projects/weeklymealplannar/deploys)

## Features

### Public view

- View the saved meal chart for the current Monday-start week.
- Use one-card-per-day navigation and swipe gestures on narrow screens.
- Open the **Ingredients** tab to see only ingredients used by recipe-backed
  dishes in the current chart.
- Select checklist items and copy their newline-separated names.
- Browse with automatic light or dark theme support and a manual theme toggle.

### Household view

The app uses a single manually created Supabase household account.

- Edit or replace the saved weekly chart.
- Generate a deterministic chart for the next generation.
- Manage breakfast and lunch/dinner dish catalogs.
- Manage the ingredient master catalog.
- Add or remove up to 10 ingredients for each dish recipe.
- Preserve dish IDs and existing recipes when dish names are edited.
- Receive focused recipe entry after saving newly added dishes.

Visitors see **Chart** and **Ingredients**. The signed-in household account
also sees **Dishes** and **Recipes**.

## Weekly chart behavior

- Each chart has one row per Monday-start week.
- A chart contains seven days and breakfast, lunch, and dinner values.
- Sunday breakfast and Sunday lunch are fixed to Dosa.
- Wednesday, Friday, and Sunday dinners are fixed to the `Chicken / Non-Veg`
  slot.
- Charts are generated deterministically from the week start and generation
  number.
- Generating a chart increments its generation and replaces the saved meals
  after confirmation.
- If no chart exists for the current week, the household account creates and
  saves the first chart.
- Editing an existing dish name updates matching dish names in saved charts
  without changing chart row IDs or recipe associations.

The generator requires at least six non-Dosa breakfast dishes and at least ten
lunch/dinner dishes before creating a chart.

## Technology

- React 19
- Vite 7
- Supabase Auth and PostgreSQL
- Supabase Row Level Security (RLS)
- Netlify static hosting
- Vanilla CSS with responsive and dark-theme styles

No backend server or service-role key is required for the browser app.

## Clone and local development

Requirements:

- Node.js 20.19+ or 22.12+
- A Supabase project

```terminal
git clone https://github.com/prajyotzankar/Weekly-Meal-Planner.git
cd Weekly-Meal-Planner
npm install
```

Copy `.env.example` to `.env`:

```dotenv
VITE_SUPABASE_URL=https://your-project-ref.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=your-supabase-publishable-key
VITE_AUTH_EMAIL=your-private-household-login@example.com
```

Then start the development server:

```terminal
npm run dev
```

The password is entered only in the sign-in dialog. Never put it in `.env`,
source control, or Netlify environment variables. `.env` and `.env.*` are
ignored by Git except for `.env.example`.

## Supabase setup

### Fresh installation

1. Create a project at [Supabase Dashboard](https://supabase.com/dashboard).
2. In **Project Settings → API**, copy the Project URL and publishable key.
3. Under **Authentication → Sign In / Providers → Email**, disable
   **Allow new users to sign up**.
4. Add exactly one household user under **Authentication → Users**.
5. Copy that user's UUID.
6. Open **SQL Editor → New query** and paste
   [`supabase/setup.sql`](./supabase/setup.sql).
7. Replace `HOUSEHOLD_AUTH_USER_ID` with the household UUID, keeping the
   surrounding single quotes, and run the complete script.

The fresh-install script creates the tables, title-case triggers, stable dish
save behavior, recipe constraints, RLS policies, RPC functions, starter dishes,
starter ingredients, and starter recipes.

### Existing installation

For a database created by the original setup, apply
[`supabase/migrations/20261222_ingredients_and_recipes.sql`](./supabase/migrations/20261222_ingredients_and_recipes.sql)
instead of rerunning `setup.sql`.

The migration adds the ingredient and recipe model without resetting existing
weekly charts or dish rows. It adds the non-vegetarian dish flag, starter
ingredients and recipes, the public weekly-ingredient RPC, and the required
catalog and recipe policies.

After database setup, add the three `VITE_*` values to `.env`, restart the dev
server, and sign in once. The household account will create the current week's
chart if it does not already exist.

## Database model

| Table / function | Purpose |
|---|---|
| `weekly_charts` | Stores the meals, week start, and generation for each week. |
| `dishes` | Stores the stable dish ID, title-cased name, meal list, and vegetarian flag. |
| `ingredients` | Stores the household ingredient master catalog. |
| `recipes` | Links dish IDs to ingredient IDs, with at most 10 ingredients per dish. |
| `get_current_week_chart()` | Returns the current week's chart to all app sessions. |
| `get_current_week_ingredients()` | Returns only distinct recipe ingredients for the public current-week chart. |
| `save_dishes()` | Atomically updates the catalog while preserving existing dish IDs and recipes. |
| `save_ingredients()` | Atomically saves the household ingredient catalog. |
| `save_recipe()` | Atomically replaces one dish's ingredient associations. |

Catalog names and dish names are normalized and presented in title case.
Deleting an ingredient that is used by a recipe is prevented until it is
removed from every recipe.

## Security and access

- The browser uses only the Supabase URL and publishable key.
- A service-role key or database password must never be placed in the frontend.
- Public sign-up is disabled.
- RLS restricts dish, ingredient, and recipe administration to the configured
  household UUID.
- Anonymous users can read only the current-week chart and a derived checklist
  of ingredients used by that chart.
- Master catalogs and recipe rows are not exposed to anonymous clients.
- Database RPCs validate household access, dish and ingredient IDs,
  duplicates, malformed input, and the 10-ingredient recipe limit.

## Available commands

| Command | Purpose |
|---|---|
| `npm run dev` | Start the Vite development server. |
| `npm run build` | Create a production build in `dist/`. |
| `npm run preview` | Preview the production build locally. |

## Project structure

```text
src/
├── App.jsx                    # App state, authentication, data loading, RPC actions
├── components/
│   ├── AppHeader.jsx          # Header and theme control
│   └── LoginDialog.jsx        # Household sign-in dialog
├── lib/
│   ├── generator.js           # Deterministic chart generation and week helpers
│   ├── names.js               # Dish name normalization and classification
│   └── supabase.js            # Supabase client and environment configuration
├── pages/
│   ├── DishCatalogPage.jsx    # Household dish catalog editor
│   ├── IngredientsPage.jsx    # Household catalog or public checklist
│   ├── RecipeCatalogPage.jsx  # Household per-dish recipe editor
│   └── WeeklyPlanPage.jsx     # Chart display and chart editing
└── styles.css                 # Responsive app and theme styles

supabase/
├── setup.sql                  # Complete fresh-install setup
└── migrations/
    └── 20261222_ingredients_and_recipes.sql

plans/
├── plan.txt                   # Original product specification
└── ingredients-and-recipes-plan.md
```

## Netlify deployment

1. Import the Git repository into Netlify.
2. Set the build command to `npm run build`.
3. Set the publish directory to `dist`.
4. Add `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, and
   `VITE_AUTH_EMAIL` under **Site configuration → Environment variables**.
5. Deploy.

`public/_redirects` contains the single-page-app fallback used by Netlify.
Because `VITE_*` values are compiled into the frontend bundle, never use secret
Supabase keys in them.

### Install on Android

The site includes a web app manifest and launcher icons. After deploying over
HTTPS, open the site in Chrome on Android, open the browser menu, and select
**Install app** or **Add to Home screen**. The installed icon opens Weeknight
Table in a standalone browser window. An internet connection is still required
to load and sync meal data.

## Verification checklist

- Run `npm run build`.
- Confirm the public view loads the chart and weekly ingredient checklist.
- Confirm an anonymous client cannot read dish, ingredient, or recipe catalogs.
- Confirm only the configured household user can sign in and manage catalogs.
- Verify dish-name edits update saved charts and preserve recipe associations.
- Verify 0 and 10 ingredients can be saved, while 11, duplicates, and invalid
  IDs are rejected.
- Verify deleting a dish removes its recipe and deleting a used ingredient is
  blocked.
- Check chart editing, generation, theme switching, and swipe navigation on
  narrow screens.

## Bugs or comments

[Create a GitHub issue](https://github.com/prajyotzankar/Weekly-Meal-Planner/issues)

Email: zankarprajyotsushil@gmail.com

## Author

[Prajyot Zankar](https://www.linkedin.com/in/prajyotzankar/)
