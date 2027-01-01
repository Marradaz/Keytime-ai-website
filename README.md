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
3. The Wrangler configuration defines `WAITLIST_DB` for production and points Worker Previews to the isolated `keytime-ai-referrals-preview` D1 database. Keep production and preview data separate.
4. Apply the migration with `npx wrangler d1 migrations apply keytime-ai-waitlist --remote` from the repository root, using an authenticated Wrangler session.
5. Submit a test address and verify the database row, duplicate response, validation response and rate limit.
6. Confirm the published Privacy Policy and retention/removal workflow before collecting real visitor data.

The API returns a clear unavailable response until the D1 binding exists. It does not silently pretend a signup succeeded.

## Deployment safety

The reviewed changes are promoted through the `website-redesign-waitlist` branch and its pull request into `main`. Production deployment must be checked after merge; do not treat a successful Preview build as production acceptance.


## Worker preview deployment

This branch uses `worker.js` with Wrangler's static-assets binding and the `WAITLIST_DB` D1 binding. Preview deployments should be triggered by a branch push through Cloudflare Workers Builds; do not use the manual static-assets uploader. Apply the D1 migration before testing `/api/waitlist`.


## Referral programme (implementation in progress)

- Each new waitlist signup receives a unique `KT-XXXXXXXXXX` referral code and a shareable `https://keytimeai.com/?ref=CODE` link.
- A referral code is captured when a visitor submits the waitlist form. A successful, new signup is stored in `waitlist_signups.referred_by`; duplicate email addresses do not receive referral credit.
- Referral landing visits are recorded separately in `waitlist_referral_visits`. Visit totals are indicative traffic metrics, not proof of a qualified referral or a reward.
- `migrations/0002_referrals.sql` must be applied after migration 0001, and `migrations/0003_referral_dashboard.sql` must be applied after 0002. Apply both to the isolated referral preview database before testing dashboard access. Never apply preview migrations to production as part of preview testing.
- Referral emails are sent through the existing Brevo account using the Worker runtime secret `BREVO_API_KEY` and text variable `BREVO_SENDER_EMAIL` (default sender: `hello@keytimeai.com`). Never commit the API key or place it in `wrangler.jsonc`.
- Each new successful signup triggers one Brevo send attempt. A failed send is reported honestly to the signup page; there is no automatic retry, to avoid duplicate messages and protect the 300-email daily quota. Dashboard verification emails, when implemented, must share this quota and be rate-limited.
- The immediate signup confirmation supports WhatsApp, Facebook, X, email and the device-native share sheet (which may expose Instagram on supported devices). There is no general Instagram web URL for prefilled sharing.
- Referral totals can be audited with:
  ```sql
  SELECT s.referral_code, COUNT(r.id) AS successful_referrals
  FROM waitlist_signups s
  LEFT JOIN waitlist_signups r
    ON r.referred_by = s.referral_code AND r.status = 'active'
  GROUP BY s.id, s.referral_code
  ORDER BY successful_referrals DESC;
  ```
- The passwordless dashboard is available at `/referrals.html`. Members verify their waitlist email through a one-time Brevo code, then receive a short-lived, HttpOnly session for their own visit, successful-referral and conversion statistics. It does not expose email addresses, referral codes, or referral links and cannot recover or reissue a link. The original confirmation email remains the only referral-link delivery channel.
- The dashboard schema is stored in `migrations/0003_referral_dashboard.sql`. Verification requests and emails count against the shared Brevo daily quota. Restrict any future admin reporting to authenticated administrators; do not add public aggregate or signup-data endpoints. No rewards or priority tiers should be promised until their rules are formally approved.
