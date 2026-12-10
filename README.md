# Nocturne Studio

The static frontend for Nocturne Studio, a creative studio for fictional AI personas, digital art, and visual storytelling.

## Current repository

- `index.html` — existing public landing page (preserved from the supplied repository).
- `admin/index.html` — Studio Admin dashboard UI prototype.
- `admin/media.html` — Media Library UI prototype with local single/multiple file selection and previews.
- `assets/admin/` — shared Admin CSS and JavaScript.
- `wrangler.jsonc` — Cloudflare Worker static asset deployment configuration.

## Preview locally

Open `index.html` for the public website or `admin/index.html` for the Admin dashboard. Open `admin/media.html` for the Media Library prototype. A local web server (for example, VS Code Live Server) is recommended for consistent relative-path behavior.

## Important prototype limitations

- Admin pages are currently frontend prototypes. They do **not** provide authentication or authorization.
- Media Library supports per-file and batch persona/category assignments, duplicate selection filtering, local detail editing, selection, and bulk actions. Changes stay in browser memory; files are **not** uploaded to Cloudflare R2 and metadata is not persisted.
- Dashboard counts are placeholders until R2 and the metadata database are integrated.
- Persona Management, Collections, Website Content, Settings, and Security are planned modules, not working features yet.
- Supabase and the Cloudflare R2 upload API are not configured by this frontend package. Production DNS is unchanged.
- Do not expose this prototype as a production admin interface before authentication, authorization, backend validation, and storage integration are implemented.
- The Worker serves the static files in this repository; `.assetsignore` keeps repository notes and the SQL setup file out of public asset URLs.

## Existing public page

The original `index.html` has been retained unchanged in this first Admin foundation iteration.

## Media Library v1.2 (prototype)

- Select several sample assets and apply persona, category, or Draft/Published labels in bulk.
- Open an asset detail dialog to edit its title, persona, category, status, and description.
- Remove a single asset or selected assets from the local preview after confirmation.
- Failed remote image previews show a designed fallback.

These are local prototype changes only. They are not saved to a database, and Draft/Published labels do not publish content to the public site.
