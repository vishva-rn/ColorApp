# ColorApp backend

A small Node.js HTTP service for ColorApp's public Supabase catalog, ads, events, and stories. It exposes fixed app queries, not a general PostgREST proxy. It does not replace the Supabase schema or policies.

## Run locally

Requires Node.js 22+ (use the latest patch of your release line). There are no dependencies to install.

```sh
cd /Users/mac/Desktop/E2E/ColorApp/backend
cp .env.example .env
# Set SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY for your project.
npm start
# From another terminal:
curl -fsS http://127.0.0.1:3100/health
npm test
```

`npm start` loads `.env` if present; inherited environment variables take precedence. `SUPABASE_URL` is an HTTPS project origin, without credentials or a path (loopback HTTP is allowed for local tests). `SUPABASE_PUBLISHABLE_KEY` must be an `sb_publishable_` key; service-role, secret, and legacy JWT keys are not accepted. Set these on the **server**, not in client requests. `HOST` defaults to `127.0.0.1`, `PORT` to `3100`. Health returns `{"ok":true}` without talking to Supabase. It is a liveness check, not a database readiness check.

## Static ad configuration

`ad-config.json` is the runtime source for both ad endpoints. It was initialized from the app-facing fields in Supabase `ad_settings` and `ad_placements`. Node re-reads the snapshot whenever the file changes (no restart needed); neither ad endpoint queries Supabase. The tables are kept as-is, but editing them does not update the API. Edit or regenerate the snapshot to change the served values. `/sync/version` uses a hash of the snapshot for `ads`; the other scopes still use Supabase.

For `event_drawing_reward`, `mystery_drawing_reward`, and `new_drawing_reward`, configure `rewarded` and `interstitial` per platform. `enabled: false` overrides both. If both formats are true, rewarded wins. If neither is true, the app opens the drawing without an ad and hides the play badge. The keys retain their original names for compatibility.

## HTTP contract

All paths below are under `/api/v1`. Send JSON objects with `Content-Type: application/json` for POSTs. Query names are case-sensitive; unknown or repeated parameters are rejected. IDs and placement names accept 1–200 ASCII letters, digits, underscores, and hyphens. Offsets default to zero.

| Method | Path | Input and response |
| --- | --- | --- |
| GET | `/sync/version` | No query parameters. Returns `{ "catalog": "…", "events": "…", "stories": "…", "ads": "…" }` with `Cache-Control: no-store`. Compare each opaque string for equality only; a change means to recheck that scope through its existing API. |
| POST | `/catalog/sync` | `{ "p_since": null }` for a full sync, or an ISO timestamp with timezone for a delta. Returns the RPC result. An upstream `404` is returned as `404` so clients can fall back to `/catalog/full`. |
| POST | `/catalog/full` | `{}`; returns the legacy catalog RPC result. |
| POST | `/catalog/drawing` | `{ "p_id": "drawing-id" }`; returns the drawing object or `null`. |
| POST | `/catalog/completions` | `{ "p_installation_id": "<uuid>", "p_drawing_ids": ["drawing-id"] }`; sends 1–100 IDs and returns accepted IDs. This is the existing anonymous popularity write, **not** authenticated user progress or state. |
| GET | `/catalog/page` | Optional `offset` and `category`. Up to 20 published rows with the exact total and vector thumbnails where needed. Without `known`, returns the existing `{ rows, total }`. With `known=` (empty for first load, or up to 20 comma-separated tokens), returns `{ rows, order, total }`: `order` contains the current page’s row tokens in display order; `rows` contains only data for unknown tokens, in that same order. Drop saved rows whose tokens are no longer in `order`. |
| GET | `/ads/settings` | `platform=ios` or `platform=android`; returns an array. |
| GET | `/ads/placement` | `platform` and `placement`; returns an array with at most one row. |
| GET | `/events` | Optional `id`; returns an array. |
| GET | `/events/drawings` | `id` for one drawing, or `eventId` with optional `offset` for batches of 100; returns an array. |
| GET | `/stories` | `id` for one story, or optional `offset` for batches of 100; returns an array. |
| GET | `/stories/pages` | `storyId` and optional `offset` for batches of 100 chapters; returns an array. |
| GET | `/catalog/assets/<encoded segments>` | Streams PNG, JPEG, WebP, GIF, or AVIF from the public `color-catalog` bucket only. Encode each path segment separately. No query string or redirects. Existing absolute CDN URLs remain direct and are not rewritten. |

The API supports uncredentialed browser requests (CORS). It does not forward client credentials or arbitrary headers. The backend rejects invalid input, limits JSON requests to 32 KiB and upstream calls to 10 seconds per request, and returns generic errors instead of upstream details. A stream that fails after headers are sent is terminated. Keep Supabase grants and row-level security in place; if exposing this service publicly, put it behind HTTPS and configure rate limiting at the edge, including for the anonymous completion route.

The automated tests use real HTTP sockets on ephemeral loopback ports for both the backend and a fixture upstream. They do not contact production or perform live completion writes.

`/sync/version` requires `20261211070000_colorapp_data_version.sql` before use; existing routes do not depend on it. Revisions are conservative: write statements may invalidate a scope even if public content is unchanged. The catalog token also changes with the date used by the daily catalog window, and the events token changes when events become active or expire, even without writes.
