# Nocturne Studio

The static frontend for Nocturne Studio, a creative studio for fictional AI personas, digital art, and visual storytelling.

## Current repository

- `index.html` — existing public landing page (preserved from the supplied repository).
- `admin/index.html` — Studio Admin dashboard, gated by Supabase Auth and administrator-role verification.
- `admin/login.html` — sign-in page for authorized administrators.
- `admin/media.html` — gated Media Library for persistent media metadata, upload, editing, and deletion.
- `admin/collections.html` — gated collection management for metadata, publication status, cover selection, and included media.
- `admin/content.html` — gated homepage content editor for the hero and studio note.
- `admin/personas.html` — gated persona profile, visual identity, and active-status management.
- `assets/admin/` — shared Admin CSS and JavaScript.
- `assets/brand/` — the supplied Nocturne moon logo and compact mark used across the site and Admin.
- `assets/admin/js/collections.js` — Supabase-backed collection management.
- `assets/admin/js/content.js` — Supabase-backed homepage content editing and publishing.
- `assets/admin/js/personas.js` — Supabase-backed persona profile management.
- `assets/public-content.js` — loads active personas, published media, collections, and homepage content for the public landing page.
- `worker/index.mjs` — public content and allowlisted landing-page images, authenticated media upload, preview delivery, admin-only original downloads, and deletion API for R2 media.
- `supabase-schema.sql` — legacy pilot-gallery schema; not the source of truth for the current Supabase project.
- `wrangler.jsonc` — Cloudflare Worker, static asset, and R2 bucket configuration.

## Preview locally

Use `wrangler dev` to exercise the Worker API and R2 binding locally. A static server such as VS Code Live Server can preview HTML, but cannot provide the media API. Open `index.html` for the public website and `admin/login.html` for Admin sign-in.

## Authentication tests

Run the auth, dashboard, and media Worker regression tests with `node --test tests/admin-auth.test.js tests/admin-dashboard.test.js tests/media-worker.test.mjs`.

## Admin authentication setup

- The current Supabase project uses `public.admin_users` and `public.is_nocturne_admin()`, which checks `is_active`. Do not run the legacy `supabase-schema.sql` against this project; it would replace that function with a check against a separate pilot-gallery allowlist.
- Manage administrator accounts through the existing `public.admin_users` table and current RLS policies. Do not add production administrators to `public.nocturne_pilot_gallery_admins`.
- Create administrator accounts in Supabase Auth. Keep public sign-up disabled unless it is intentionally needed.
- `assets/admin/js/supabase-client.js` contains the Supabase project URL and browser publishable key. Publishable keys are intended to be public; never put a `service_role` key in frontend code.
- The browser checks the session with Supabase Auth, validates the user with `getUser()`, and verifies the active-admin role through `is_nocturne_admin()`. Dashboard and Media Library remain hidden until all checks pass.
- The Worker independently validates the bearer token and admin RPC before upload/delete/original download. Media metadata reads and edits use the signed-in Supabase client and existing RLS policies; published media is limited by RLS, while static landing-page images are served from a fixed R2 key allowlist.
- `wrangler.jsonc` binds the existing `nocturne-studio-asset` bucket and uses only the browser-safe publishable key. Never put a `service_role` or secret key in frontend code or Worker variables.

## Prototype limitations

- Media Library supports per-file and batch persona/category assignments, duplicate filtering, persisted detail editing, bulk updates, and deletion of metadata and R2 objects. New uploads retain the original in R2 and create a subtle-watermark WebP preview capped at 800 px on the longest side. Public requests receive the preview; full-size original downloads require an active administrator. Existing media without a preview retains its current delivery behavior. Paid customer downloads are not enabled yet.
- Collections supports creating, editing, filtering, publishing, cover selection, and assigning existing media while using the current administrator RLS policies.
- Persona Management edits profile fields and `visual_identity` without deleting personas, preserving media associations. Grant Admin access with `GRANT SELECT, INSERT, UPDATE ON TABLE public.personas TO authenticated;`; RLS continues to restrict writes to administrators. New personas are inactive until explicitly activated.
- Website Content edits the homepage hero and studio note in the `site_content` table using the existing administrator RLS policy. Grant table access with `GRANT SELECT, INSERT, UPDATE ON TABLE public.site_content TO authenticated; GRANT SELECT ON TABLE public.site_content TO anon;`; RLS continues to restrict admin writes and public reads to published rows.
- The Admin dashboard loads total, published, and draft media counts plus the current persona roster from Supabase using the signed-in administrator's RLS-protected access. Recent activity remains a placeholder until activity logging is implemented.
- Settings and Security are planned modules, not working features yet.
- Admin sign-in and the UI role gate do not replace backend authorization. Keep row-level security enabled and enforce authorization for every data or storage operation.
- The public landing page keeps its curated content as a fallback and loads active personas, published media, published collections, and the published `homepage` record from `site_content` through the Worker using Supabase's anonymous role and existing RLS policies. Collections open in a public detail dialog. Production DNS is unchanged.
- `.assetsignore` keeps the Worker source, tests, repository notes, and SQL setup file out of public asset URLs.

## Existing public page

The original landing page design and curated content remain in `index.html` as a fallback when no published database content is available.

## SEO status

- The public homepage includes search and social-sharing descriptions and allows large image previews.
- `robots.txt` allows the public site to be crawled and asks crawlers to skip `/admin/`; this is not an access-control mechanism.
- `nocturnestudio.my.id` is the temporary canonical host in the homepage metadata, social-sharing URLs, `robots.txt`, and `sitemap.xml`.
- When `nocturnestudio.space` is configured as the primary host, update those URLs and redirect the alternate `.my.id` host before submitting the primary sitemap.
