# procedural-gems-api

Backend for the `procedural-gems` website. It does two things:

- keeps the list of package versions (changelog, bundle sizes, release channel) that the site shows;
- collects privacy-friendly usage stats that the admin can read.

Fastify 5, ESM, and the SQLite that ships with Node (`node:sqlite`). No native dependencies, no user accounts: there is one admin password.

## Setup

Requires Node 22.13 or newer.

```sh
npm install
cp .env.example .env     # optional in development, every value has a default
npm run dev              # http://localhost:6072, restarts on change
```

The server creates `storage/gems.db` and applies pending migrations when it starts. In development the admin password is `gems-dev`.

| Script | What it does |
| --- | --- |
| `npm run dev` | Start with `node --watch`. |
| `npm start` | Start once. |
| `npm run migrate` | Apply pending migrations and exit. |
| `npm test` | Run the tests (`node --test`, in-memory database, no network). |

Node 22 prints an `ExperimentalWarning` for `node:sqlite`. It is harmless; `ecosystem.config.cjs` silences it for pm2.

## Configuration

Read from the environment, and from `.env` in this folder when it exists (real environment variables win).

| Variable | Default | Notes |
| --- | --- | --- |
| `ENV_FILE` | `./.env` | File loaded at start. Production keeps it outside the deployed folder (see `deploy/setup-vps.sh`). |
| `NODE_ENV` | `development` | `production` turns on the checks below. |
| `API_HOST` | `0.0.0.0` | |
| `API_PORT` | `6072` | |
| `LOG_LEVEL` | `info` | `fatal`, `error`, `warn`, `info`, `debug`, `trace` or `silent`. |
| `TRUST_PROXY` | `true` in production | Needed behind a reverse proxy so rate limits and visitor hashes use the real client address. |
| `DB_PATH` | `./storage/gems.db` | Relative paths resolve from this folder. `:memory:` works. |
| `FRONTEND_ORIGINS` | `http://localhost:6071` | Comma-separated exact origins allowed to call the API. |
| `ADMIN_PASSWORD` | `gems-dev` (development only) | |
| `SESSION_SECRET` | development value | Signs the admin cookie. |
| `SESSION_TTL_HOURS` | `12` | |
| `COOKIE_SECURE` | `true` in production | |
| `RELEASE_TOKEN` | empty | Optional bearer token for CI. Empty disables it. |
| `PRIVACY_HASH_SECRET` | development value | Keys the visitor hash. |
| `NPM_PACKAGE` | `procedural-gems` | Package looked up on the npm registry. |
| `EVENT_RETENTION_DAYS` | `400` | Older usage events are deleted daily. |

In production the server refuses to start unless `ADMIN_PASSWORD` has 12+ characters, `SESSION_SECRET` and `PRIVACY_HASH_SECRET` have 32+ characters, `COOKIE_SECURE` is true, `FRONTEND_ORIGINS` is set, and `RELEASE_TOKEN` is either empty or 32+ characters.

Generate secrets with `node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"`.

## Routes

Everything is JSON. Errors always look like `{ "error": { "code": "...", "message": "..." } }`.

### Public

| Route | Response |
| --- | --- |
| `GET /health`, `GET /api/v1/health` | `{ ok, service, version }` |
| `GET /api/v1/versions` | `{ latest, next, versions: [...] }`, published and deprecated versions, newest first. Cached for 60 s. |
| `GET /api/v1/versions/latest` | The newest published version on the `latest` channel, or 404 `VERSION_NOT_FOUND`. |
| `POST /api/v1/events` | Records a pageview or a custom event. Always `202 { ok: true }`. 60 requests a minute per address. |

A version item is `{ version, channel, status, notes, gitSha, sizeBytes, gzipBytes, publishedAt }`. `latest` is the highest published version on the `latest` channel. `next` is the highest published version on the `next` channel while it is still ahead of `latest`, otherwise `null`.

Event body: `{ kind: 'pageview' | 'event', name?, path, referrer?, version? }`, sent as `application/json`. `name` is required for `kind: 'event'` and must match `^[a-z0-9][a-z0-9_.:-]{0,47}$`. `path` starts with `/` and is at most 255 characters.

### Admin

Sign in with the admin password; the session lives in the `gems_admin` cookie (httpOnly, SameSite=Lax). Without a valid session these routes answer `401 UNAUTHENTICATED`.

| Route | Response |
| --- | --- |
| `POST /api/v1/admin/login` `{ password }` | `{ ok, expiresAt }` and the cookie, or 401 `INVALID_CREDENTIALS`. 5 attempts a minute per address. |
| `POST /api/v1/admin/logout` | `{ ok }`, clears the cookie. |
| `GET /api/v1/admin/session` | `{ authenticated, expiresAt? }`, always 200. |
| `GET /api/v1/admin/stats?days=30` | Usage report for the last 7 to 365 days (see below). |
| `GET /api/v1/admin/versions` | `{ versions: [...] }`, every status, with `createdAt` and `updatedAt`. |
| `POST /api/v1/admin/versions` | Creates (201) or updates (200) a version; returns the item. Also accepts the release token. |
| `PATCH /api/v1/admin/versions/:version` | Updates `channel`, `status`, `notes`, `sizeBytes`, `gzipBytes`, `gitSha`; returns the item. |
| `DELETE /api/v1/admin/versions/:version` | `{ ok }`. Drafts only, otherwise 409 `VERSION_NOT_DRAFT`. |
| `POST /api/v1/admin/versions/sync` | Imports versions from the npm registry: `{ added, updated, unreachable }`. |

Stats response:

```
{ days, since, totals: { views, visitors, events }, previous: { views, visitors, events },
  series: [{ day, views, visitors, events }], topPaths: [{ path, views }], topReferrers: [{ host, views }],
  events: [{ name, count }], siteVersions: [{ version, views }],
  npm: { package, lastDay, lastWeek, lastMonth, series: [{ day, downloads }] } | null }
```

`series` has one entry for every day in the range, oldest first, zero-filled. `previous` covers the equally long window just before it. `npm` is `null` when the registry cannot be reached or the package is not published.

Every write to a version (create, update, delete, sync) adds a row to `audit_log`.

### Registering a release from CI

Set `RELEASE_TOKEN` on the server and call the one route that accepts it:

```sh
curl -X POST https://example.com/api/v1/admin/versions \
  -H "Authorization: Bearer $RELEASE_TOKEN" -H "Content-Type: application/json" \
  -d '{"version":"1.4.0","notes":"## 1.4.0\n- ...","gitSha":"'"$GITHUB_SHA"'","sizeBytes":61000,"gzipBytes":17000}'
```

With the token, a new version defaults to `status: "published"`; from the admin UI it defaults to `"draft"`. Running it again for the same version updates it.

## Privacy

- No cookies are set for visitors, and no IP address or user agent is stored or logged.
- A visitor is counted through an HMAC of address and user agent whose scope contains the UTC day. The same browser gets an unrelated hash the next day, so visits cannot be linked across days.
- Only the hostname of a referrer is kept, and nothing for visits that come from the site itself. Query strings and fragments are removed from paths.
- Requests with `DNT: 1` or `Sec-GPC: 1`, and obvious bots, are acknowledged but not recorded.
- Events older than `EVENT_RETENTION_DAYS` are deleted by a daily sweep.

## Database

`migrations/*.sql` run in name order, each once, inside a transaction. Applied files are checksummed in `schema_migrations`; editing one afterwards stops the server from starting, so add a new numbered file instead.

## Deploy

```sh
npm ci --omit=dev
npm run migrate                                   # optional, the server also migrates on start
pm2 start ecosystem.config.cjs --env production   # app name: procedural-gems-api
```

- Put the production values in `.env` next to `package.json` (it is git-ignored).
- Run a single process. SQLite has one writer, and rate limits and the npm cache live in memory.
- Serve the API from the same site as the frontend (for example `/api` behind the same domain, or a subdomain of it). Writes that the browser marks `Sec-Fetch-Site: cross-site` are refused and the session cookie is SameSite=Lax.
- Terminate TLS at the reverse proxy and keep `TRUST_PROXY=true`, so the proxy's `X-Forwarded-For` is used. Do not expose the Node port directly in that case.
- Back up `storage/`. With WAL the database is `gems.db` plus `gems.db-wal` and `gems.db-shm`; copy all three, or use `sqlite3 storage/gems.db ".backup backup.db"`.
