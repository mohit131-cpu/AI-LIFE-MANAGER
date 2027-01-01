# LifeOS Gemini Gateway

This Cloudflare Worker keeps the Gemini API key on the server. Never add the Gemini key to the React app, GitHub repository, or a `VITE_*` variable.

## Deploy

1. Install Node.js and Wrangler: `npm install -g wrangler`.
2. Sign in: `wrangler login`.
3. From this directory, add the secret: `wrangler secret put GEMINI_API_KEY`.
4. Deploy: `wrangler deploy`.
5. Copy the deployed Worker URL into LifeOS → Settings → AI gateway URL.

The default allowed browser origin is `https://mohit131-cpu.github.io`. Change `ALLOWED_ORIGIN` in `wrangler.toml` if the app is hosted elsewhere. The value is an origin, not a full page URL or path.

## Security and cost controls

- The Gemini key is read only from the Worker secret `GEMINI_API_KEY`.
- Requests from other browser origins are rejected; CORS is not authentication and does not prevent direct non-browser requests.
- Keep the Worker URL private where practical and configure Cloudflare rate limiting / usage alerts before sharing the app publicly.
- The gateway limits prompt length and output tokens, does not cache responses, and does not log prompt contents.
- Gemini API usage may incur charges depending on Google's current pricing and account limits. The app itself remains local-first; AI requests require internet access.
