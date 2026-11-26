# Ripple

One upload. Every feed.

Ripple is a single-page video uploader that posts once and fans out to YouTube, Facebook Feed, Facebook/Instagram Reels (when the Graph API allows), and TikTok.

## Modes

- **Demo mode** (default when OAuth secrets are missing): connect buttons create demo connections; uploads simulate per-platform success/failure with a realistic queue.
- **Live mode**: when platform secrets are set, Connect starts real OAuth and uploads use official APIs.

## Secrets

Set these in Cursor app secrets (never in client code):

| Name | Purpose |
| --- | --- |
| `YOUTUBE_CLIENT_ID` | Google OAuth client ID |
| `YOUTUBE_CLIENT_SECRET` | Google OAuth client secret |
| `FACEBOOK_APP_ID` | Meta app ID |
| `FACEBOOK_APP_SECRET` | Meta app secret |
| `TIKTOK_CLIENT_KEY` | TikTok Login Kit client key |
| `TIKTOK_CLIENT_SECRET` | TikTok client secret |
| `OAUTH_STATE_SECRET` | HMAC secret for OAuth `state` |

Optional: `APP_BASE_URL` for OAuth redirect base if forwarded host headers are unavailable.

## Local

```bash
npm install
env -u DATABASE_URL npm run dev
```

Open http://127.0.0.1:3000

## Notes / blockers for live APIs

- YouTube: Google Cloud OAuth client; redirect `…/api/oauth/youtube/callback`; scopes `youtube.upload`, `youtube.readonly`.
- Facebook: Meta app with Page permissions; Reels need `video_reels` / related review. Instagram Reels via Graph needs a public video URL (CDN) — the app uses Facebook Page Reels when IG is not linked that way.
- TikTok: Content Posting API + app review; private `SELF_ONLY` posts until audit approval.
