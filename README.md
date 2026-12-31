# Keytime AI Website

Pre-launch website redesign for KEYTIME AI LIMITED.

## Brand system

Use only the four approved brand colours:

- Obsidian Black: `#101318`
- Graphite Ash: `#858B95`
- Pure White: `#FFFFFF`
- Electric Sky Blue: `#19BFFF`

Do not reintroduce superseded red or royal-blue branding. The approved logo artwork is referenced as `keytime-logo-approved.png`; that binary asset must be added from the exact user-supplied artwork before preview or release.

## Waitlist setup

The website uses a Cloudflare Pages Function at `/api/waitlist` and a Cloudflare D1 database binding named `WAITLIST_DB`.

Before enabling the form in a deployment:

1. Create a D1 database named `keytime-ai-waitlist` in the Cloudflare account.
2. Apply `migrations/0001_waitlist.sql` to that database.
3. Add a D1 binding named `WAITLIST_DB` to the Pages project, targeting the new database, for both preview and production environments.
4. Deploy the Pages project with the `functions/` directory included.
5. Submit a test address and verify the database row, duplicate response, validation response and rate limit.
6. Confirm the published Privacy Policy and retention/removal workflow before collecting real visitor data.

The API returns a clear unavailable response until the D1 binding exists. It does not silently pretend a signup succeeded.

## Deployment safety

Changes are being prepared on `website-redesign-waitlist`. Do not merge into `main` or deploy to the live domain until the approved logo asset is present, the D1 binding is configured, and the preview has been reviewed.


## Worker preview deployment

This branch uses `worker.js` with Wrangler's static-assets binding and the `WAITLIST_DB` D1 binding. Preview deployments should be triggered by a branch push through Cloudflare Workers Builds; do not use the manual static-assets uploader. Apply the D1 migration before testing `/api/waitlist`.
