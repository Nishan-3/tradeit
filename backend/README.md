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
