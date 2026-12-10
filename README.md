# Nocturne Studio

The static frontend for Nocturne Studio, a creative studio for fictional AI personas, digital art, and visual storytelling.

## Current repository

- `index.html` — existing public landing page (preserved from the supplied repository).
- `admin/index.html` — Studio Admin dashboard UI prototype.
- `admin/media.html` — Media Library UI prototype with local single/multiple file selection and previews.
- `assets/admin/` — shared Admin CSS and JavaScript.

## Preview locally

Open `index.html` for the public website or `admin/index.html` for the Admin dashboard. Open `admin/media.html` for the Media Library prototype. A local web server (for example, VS Code Live Server) is recommended for consistent relative-path behavior.

## Important prototype limitations

- Admin pages are currently frontend prototypes. They do **not** provide authentication or authorization.
- Media selection and previews use browser-local object URLs. Files are **not** uploaded to Cloudflare R2 and are not persisted.
- Dashboard counts are placeholders until R2 and the metadata database are integrated.
- Persona Management, Collections, Website Content, Settings, and Security are planned modules, not working features yet.
- Supabase, Cloudflare R2 upload API, Worker routes, and production DNS are not configured by this frontend package.
- Do not expose this prototype as a production admin interface before authentication, authorization, backend validation, and storage integration are implemented.

## Existing public page

The original `index.html` has been retained unchanged in this first Admin foundation iteration.
