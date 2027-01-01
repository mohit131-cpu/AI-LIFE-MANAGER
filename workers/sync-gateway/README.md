# LifeOS Cross-device Sync Gateway

This optional Cloudflare Worker stores one encrypted-in-transit LifeOS snapshot in a Durable Object and uses revision checks to prevent silent overwrites.

## Deploy
1. Install Wrangler and sign in: `npm install -g wrangler` then `wrangler login`.
2. From this folder set a long random token: `wrangler secret put SYNC_ACCESS_TOKEN`.
3. Deploy: `wrangler deploy`.
4. Use the deployed Worker URL in LifeOS Settings → Cross-device sync.
5. Use the exact same token on each device. Keep it private.

The default allowed origin is `https://mohit131-cpu.github.io`. Change it in `wrangler.toml` if needed. The service has one shared snapshot per token; do not share the token with other people. CORS is not authentication. The token is a bearer credential and is stored in the browser's local storage on each configured device. Anyone who obtains it can access the sync snapshot. Use a unique strong token and rotate it if exposed.

The Worker stores a single snapshot in Cloudflare Durable Object storage. Requests use revision checks; if two devices have diverged, the app reports a conflict instead of silently overwriting either copy. No automatic merge is attempted. The snapshot is sent over HTTPS, but is not end-to-end encrypted by this app. Configure Cloudflare account access and review its data retention/privacy terms before syncing sensitive data.
