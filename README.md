# Nocturne Studio

The static frontend for Nocturne Studio, a creative studio for fictional AI personas, digital art, and visual storytelling.

## Current repository

- `index.html` — existing public landing page (preserved from the supplied repository).
- `admin/index.html` — Studio Admin dashboard, gated by Supabase Auth and administrator-role verification.
- `admin/login.html` — sign-in page for authorized administrators.
- `admin/media.html` — gated Media Library UI prototype with local single/multiple file selection and previews.
- `assets/admin/` — shared Admin CSS and JavaScript.
- `supabase-schema.sql` — legacy pilot-gallery schema; not the source of truth for the current Supabase project.
- `wrangler.jsonc` — Cloudflare Worker static asset deployment configuration.

## Preview locally

Use a local web server (for example, VS Code Live Server) for consistent relative-path behavior. Open `index.html` for the public website. Admin pages require the Supabase setup below and are available at `admin/login.html`.

## Authentication tests

Run the local auth guard and login regression tests with `node --test tests/admin-auth.test.js`.

## Admin authentication setup

- The current Supabase project uses `public.admin_users` and `public.is_nocturne_admin()`, which checks `is_active`. Do not run the legacy `supabase-schema.sql` against this project; it would replace that function with a check against a separate pilot-gallery allowlist.
- Manage administrator accounts through the existing `public.admin_users` table and current RLS policies. Do not add production administrators to `public.nocturne_pilot_gallery_admins`.
- Create administrator accounts in Supabase Auth. Keep public sign-up disabled unless it is intentionally needed.
- `assets/admin/js/supabase-client.js` contains the Supabase project URL and browser publishable key. Publishable keys are intended to be public; never put a `service_role` key in frontend code.
- The browser checks the session with Supabase Auth, validates the user with `getUser()`, and verifies the allowlist through `is_nocturne_admin()`. Dashboard and Media Library remain hidden until all checks pass.

## Prototype limitations

- Media Library supports per-file and batch persona/category assignments, duplicate selection filtering, local detail editing, selection, and bulk actions. Changes stay in browser memory; files are **not** uploaded to Cloudflare R2 and metadata is not persisted.
- Dashboard counts are placeholders until R2 and the metadata database are integrated.
- Persona Management, Collections, Website Content, Settings, and Security are planned modules, not working features yet.
- Admin sign-in and the UI role gate do not replace backend authorization. Keep row-level security enabled and enforce authorization for every future data or storage operation.
- The Cloudflare R2 upload API is not configured by this frontend package. Production DNS is unchanged.
- The Worker serves the static files in this repository; `.assetsignore` keeps repository notes and the SQL setup file out of public asset URLs.

## Existing public page

The original `index.html` has been retained unchanged in this first Admin foundation iteration.

## Media Library v1.2 (prototype)

- Select several sample assets and apply persona, category, or Draft/Published labels in bulk.
- Open an asset detail dialog to edit its title, persona, category, status, and description.
- Remove a single asset or selected assets from the local preview after confirmation.
- Failed remote image previews show a designed fallback.

These are local prototype changes only. They are not saved to a database, and Draft/Published labels do not publish content to the public site.
