# LifeOS Cloud, Authentication & Activity Architecture

## Product decisions
- Authentication methods: Google sign-in and email/password.
- Primary durable data archive: the owner's Google Drive.
- Keep IndexedDB as the offline-first working copy and recovery cache.
- Login activity is audit metadata only; never store passwords, access tokens, refresh tokens, or Firebase ID tokens in Drive.
- No paid services, billing upgrades, Supabase restore, or production secrets committed to Git.

## Proposed zero-cost stack
1. Firebase Authentication on the Spark (no-cost) plan for Google and email/password identity.
2. A Cloudflare Worker on its free allowance as the small authenticated API gateway.
3. Google Drive API using the narrow `drive.file` scope, writing only LifeOS-created files into one dedicated folder in the owner's Drive.
4. GitHub Pages remains the static frontend host.

Firebase Authentication supports both selected sign-in methods on its no-cost plan. Cloud Firestore/Functions are not assumed because they have separate billing/quotas. The Worker verifies Firebase ID tokens before accepting data or activity events.

## Data flow
- User signs in through Firebase Auth.
- Frontend obtains a Firebase ID token and calls the Worker over HTTPS.
- Worker verifies signature, issuer, audience, expiry and user identity against Google's Firebase public signing keys.
- Worker writes versioned JSON snapshots to the owner's Drive folder using an owner-authorized Google OAuth refresh token stored only as a Worker secret.
- The Worker records sign-in/sign-out events in a separate append-only JSONL/dated audit file in that same folder. Passwords and bearer tokens are never logged.
- The Worker enforces user access rules; a client-supplied user ID is never trusted.
- IndexedDB remains active offline. Cloud sync is explicit/queued and must not overwrite newer remote revisions without conflict handling.

## Google Drive permission model
- Request only `https://www.googleapis.com/auth/drive.file`.
- Do not request full Drive access.
- Keep the folder ID and OAuth client credentials in Worker environment/secrets, never in frontend source.
- The Drive refresh token is a server-side secret and must never be sent to the browser.
- Use one owner-controlled Drive folder. Per-user data is partitioned by verified Firebase UID.

## Login activity fields
- Firebase UID, verified email, event type (sign_in/sign_out), server timestamp (UTC), provider, user-agent summary, and opaque session/event ID.
- Do not collect IP address unless explicitly needed and disclosed.
- Login history is an audit trail, not a replacement for Firebase session/revocation controls.

## Setup prerequisites before live wiring
1. Create a Firebase project on Spark; register the web app; enable Google and Email/Password providers; add the GitHub Pages origin to Authorized Domains.
2. Supply the Firebase web app configuration values through GitHub Actions secrets / build-time environment variables (public Firebase config is not a secret, but keep deployment configuration out of source).
3. Create a Google Cloud OAuth client, enable Google Drive API, configure consent screen, and authorize the narrow `drive.file` scope for the owner account.
4. Create the dedicated Drive folder and provide its folder ID.
5. Create a Cloudflare account/Worker and set secrets for Firebase project ID, Google OAuth client ID/secret, Drive refresh token, and Drive folder ID.
6. Test auth, token verification, Drive write/read, offline behavior, multi-device conflict handling, and audit history before switching production users.

## Security and operational constraints
- Never expose Google OAuth client secret, refresh token, Firebase service account credentials, or Worker secrets in the frontend or GitHub repository.
- No password storage or password capture in the app.
- Admin-only activity views must enforce admin authorization server-side, not by hiding UI controls.
- Do not enable public self-registration by default; allowlisted/invited users only until an admin-invite flow exists.
- Do not migrate or delete existing IndexedDB data until a verified Drive backup exists.
- If Drive is unavailable, preserve local changes and retry safely; never silently discard data.
- No live cloud writes are enabled until the owner completes provider setup and credentials are configured.
