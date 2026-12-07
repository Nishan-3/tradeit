# TradeIt backend

## Seed the local marketplace

Apply the existing database migrations to your local development database, then
run this command from `backend/`:

```sh
npm run seed:demo
```

The command requires `tradeit_db` on local Postgres.app at `127.0.0.1:5432`.
Set `DB_HOST` to `localhost` or `127.0.0.1`, `DB_NAME` to `tradeit_db`,
and configure your local PostgreSQL credentials in the untracked `.env`.
Leave `NODE_ENV` unset or set it to `development`.

Run the same command again to fill missing demo records and report inserted,
skipped, and updated counts. The seed preserves existing accounts and listings, including demo edits and
listing statuses. Once the current image set is installed, reruns report only skips.
The seed runs in one transaction and serializes concurrent runs.

The seed creates five seller accounts, 33 marketplace listings, and one
image per listing. Seller names start with **Demo ·**, their email
addresses end in `@example.invalid`, and descriptions start with **Demo
listing.** Each account is initialized with its own randomly generated
credential, which is discarded immediately after hashing. No demo sign-in
credentials are distributed.

The seeder uses original generated product-style JPEGs from `demo-assets/`
when available, or the labeled **Demo Illustration** fallback. The image
bytes are stored inline in the existing listing image records, so there is no
external hotlink, asset server, or Cloudinary upload. Rerunning the seeder
upgrades only an exact original demo illustration under its original seed ID.
Existing photos and user uploads are preserved.

## Private beta release runbook

Use two HTTPS hostnames under the same registrable domain, such as
`app.example.com` (Vercel) and `api.example.com` (Railway). Browser requests
use the API origin directly, with credentials and the existing CSRF header.
The API cookie remains host-only, Secure, HttpOnly and SameSite=Lax. Keep
previews off the production API allowlist. The public catalog remains
browsable, and registration in production requires the private beta code.

### Railway

1. Provision Railway PostgreSQL 18 with a persistent volume in the same project
   and environment as the API. Keep the database off the public network during
   normal operation. Enable scheduled volume backups.
2. Initialize the empty database before starting the API. See the next section.
3. Connect the repository to an API service. Set **Root Directory** to
   `/backend`, **Config File Path** to `/backend/railway.json`, and use its
   Dockerfile. The image runs `npm ci --include=dev`, builds TypeScript and
   prunes build-only packages. The service starts `node dist/server.js` and
   checks `GET /health`. There is no migration hook.
4. Add the custom API hostname under Public Networking. Verify the certificate
   before using that hostname. Do not expose the Node listener directly or
   allow untrusted private-network workloads to reach the API.
5. Set the following service variables.

| Variable | Configuration |
|---|---|
| `NODE_ENV` | `production` |
| `PORT` | Railway-injected port |
| `DATABASE_URL` | Use a private Postgres URL for the runtime role. Use the Postgres service reference for the host and port. Keep SSL options out of the URL. |
| `DB_SSLMODE` | `verify-full` |
| `DB_TLS_CA` | Public PEM CA used by that database. Export it through the trusted database service, never from an unverified application connection. |
| `DB_TLS_SERVER_NAME` | Certificate DNS name when different from the private database hostname. Some Railway Postgres templates use `localhost`. Inspect the deployed certificate first. |
| `APP_ORIGINS` | Exact HTTPS frontend origin, e.g. `https://app.example.com`. Comma-separate explicitly trusted origins if needed. |
| `TRUST_PROXY` | `1` when Railway's public HTTP edge is the only ingress hop. Validate spoofed forwarding headers cannot change the client quota bucket. Use explicit trusted proxy addresses for another topology. |
| `BETA_INVITE_CODE` | High-entropy private invitation secret, generated and stored server-side. Rotate if it leaks. |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | Credentials from a Cloudinary environment dedicated to the beta. |

Production quotas are stored in PostgreSQL automatically. Demo photos are
embedded in dev-only seed rows. The Docker image excludes the demo asset
directory, and its seeder rejects production execution.

### Initialize an empty production database

Use a trusted PostgreSQL 18 client with network access to the verified Railway
database. Prefer a private runner. If using a temporary Railway TCP proxy,
restrict access where available and close it immediately afterward. Configure
`PGHOST`, `PGPORT`, `PGDATABASE`, `PGUSER`, `PGSSLMODE=verify-full` and
`PGSSLROOTCERT` on that client. Supply the password via a prompt or secure
passfile. If the certificate uses a different DNS name than the private
endpoint, use that certificate name as `PGHOST` and set `PGHOSTADDR` to a
verified address for the intended private endpoint or TCP proxy.

From `backend/`, verify the connection identity and TLS session first.

```sh
psql -X -v ON_ERROR_STOP=1 -c '\conninfo'
psql -X -v ON_ERROR_STOP=1 -c 'SELECT current_database(), inet_server_addr(), inet_server_port(), ssl FROM pg_stat_ssl WHERE pid = pg_backend_pid();'
psql -X -v ON_ERROR_STOP=1 -f migrations/init-empty.psql
```

The initializer aborts against a populated public schema. Migration 000 is
schema-only and supplies prerequisites for 001–006, which run in order. Each
migration commits independently. On failure, inspect which migration completed
and apply only the confirmed pending files. Existing development databases
already initialized through 006 do not need the baseline. Do not import the
development database or run the demo seeder against the beta database.

Create a dedicated runtime role from the initialized database using the
migration administrator. The password prompt does not echo the password.
Use this role in the private `DATABASE_URL` secret and keep the migration
administrator credentials separate.

```sql
CREATE ROLE tradeit_app LOGIN;
\password tradeit_app
SELECT format('GRANT CONNECT ON DATABASE %I TO tradeit_app', current_database()) \gexec
GRANT USAGE ON SCHEMA public TO tradeit_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO tradeit_app;
```

### Vercel

1. Import the same repository, set **Root Directory** to `frontend`, and
   select Vite and Node 22.x. `frontend/vercel.json` sets install, build and
   output paths and supplies the React Router fallback.
2. Add the custom frontend hostname and set `VITE_API_ORIGIN` to the exact
   HTTPS API origin with no trailing slash. It is a public build-time setting.
3. Connect the target production branch only when ready and use the custom
   frontend hostname. Confirm that the matching origin is in `APP_ORIGINS`.
   Leave production API credentials and invite codes out of Vercel variables.

### Backup and rollback

- Take a Railway volume snapshot before schema changes and enable scheduled
  backups. Keep a separate restricted encrypted logical backup. From a
  TLS-verified admin connection, use
  `pg_dump --format=custom --no-owner --no-privileges --file=tradeit-beta.dump`.
  Exercise `pg_restore --exit-on-error --no-owner --no-privileges --dbname="$RESTORE_DATABASE" tradeit-beta.dump`
  against a separate empty database and verify listing, session and messaging
  queries. Back up Cloudinary separately. A database backup contains image
  references and private messages.
- For an app-only rollback, redeploy the previous compatible Railway image
  and Vercel build. For schema or data incidents, pause writes, preserve a
  snapshot, and restore into a separate database or volume. Verify restored
  data and credentials before switching traffic. Avoid restoring over a live
  database or running ad hoc reverse migrations.

### Launch checks

- Confirm custom-domain HTTPS, the Railway health check, strict DB TLS, and an
  empty catalog before invitations are issued.
- Confirm ordinary requests arrive on the real client IP quota bucket, and a
  spoofed forwarded header does not change it. Test quota sharing on two
  instances if scaling past one.
- From a browser, verify an invalid invite is rejected, valid registration
  succeeds, session refresh works on a protected deep link, and logout revokes
  the session. Verify other origins are denied writes.
- Test actual listing and avatar uploads to the beta Cloudinary account.
  Check search, purchase offers, direct trades, both handoff paths, password
  login, profile editing and messaging with two beta accounts.
- Verify backup restoration before opening invitations. Rotate the invite
  after the initial cohort if needed. For a confidential catalog, add a
  coordinated access gate on both hostnames before opening the site.
