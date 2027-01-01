# Keytime AI Website

Pre-launch website redesign for KEYTIME AI LIMITED.

## Brand system

Use only the four approved brand colours:

- Obsidian Black: `#101318`
- Graphite Ash: `#858B95`
- Pure White: `#FFFFFF`
- Electric Sky Blue: `#19BFFF`

Do not reintroduce superseded red or royal-blue branding. The approved logo artwork is stored as `keytime-logo-approved.webp` and is used with the stacked KEYTIME AI wordmark in the header and footer.

## Waitlist setup

The website runs as a Cloudflare Worker with static assets and a Worker API route at `/api/waitlist`. The D1 binding is named `WAITLIST_DB`.

Before enabling the form in a deployment:

1. Create a D1 database named `keytime-ai-waitlist` in the Cloudflare account.
2. Apply `migrations/0001_waitlist.sql` to that database.
3. The Wrangler configuration defines `WAITLIST_DB` for production and Worker Previews. The Preview currently points to the same D1 database, so use only synthetic test addresses until a separate staging database is configured.
4. Apply the migration with `npx wrangler d1 migrations apply keytime-ai-waitlist --remote` from the repository root, using an authenticated Wrangler session.
5. Submit a test address and verify the database row, duplicate response, validation response and rate limit.
6. Confirm the published Privacy Policy and retention/removal workflow before collecting real visitor data.

The API returns a clear unavailable response until the D1 binding exists. It does not silently pretend a signup succeeded.

## Deployment safety

The reviewed changes are promoted through the `website-redesign-waitlist` branch and its pull request into `main`. Production deployment must be checked after merge; do not treat a successful Preview build as production acceptance.


## Worker preview deployment

This branch uses `worker.js` with Wrangler's static-assets binding and the `WAITLIST_DB` D1 binding. Preview deployments should be triggered by a branch push through Cloudflare Workers Builds; do not use the manual static-assets uploader. Apply the D1 migration before testing `/api/waitlist`.
