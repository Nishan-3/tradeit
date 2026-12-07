# TradeIt

TradeIt is a peer-to-peer marketplace for buying, selling, and swapping items. Find something you want, make a purchase offer or propose an item-for-item trade, and coordinate the handoff through private messages.

**[Visit the live marketplace](https://tradeit-web-shkc.onrender.com/)**

## Project status

TradeIt is deployed on Render and undergoing production beta testing. The marketplace can be browsed without an account. **Beta registration currently requires an invitation code.**

## Features

| Area | What you can do |
| --- | --- |
| Marketplace | Search listings by title or description, filter by listing type or price, sort results, and browse listing photos and seller profiles. |
| Listings | Create, edit, and remove your listings. Upload photos and choose whether to sell, trade, or consider both. |
| Purchase offers | Make an offer on a listing. Sellers can accept or reject incoming offers. |
| Direct trades | Offer one of your listings for another user's item. Manage incoming and outgoing offers, including withdrawing a pending offer. |
| Exchanges | View accepted purchases and trades. Listings are reserved while the exchange is in progress. Both participants confirm the handoff using temporary codes. |
| Messaging and profiles | Message sellers privately about a listing. Maintain a public profile with a display name, bio, and avatar. |

## Stack and architecture

- **Frontend · `frontend/`** — React, TypeScript, Vite, Tailwind CSS, and React Router. The browser uses a shared API client. Vite proxies requests under `/api` to Express during local development.
- **Backend · `backend/`** — Node.js 22, Express 5, TypeScript, and Zod. Routes and controllers validate requests and call services that use parameterized SQL through `pg`. Authentication uses HTTP-only session cookies and Argon2 password hashing.
- **Database · `backend/migrations/`** — PostgreSQL stores listings, profiles, sessions, offers, exchanges, messages, and rate-limit counters. Database transactions coordinate reservations and exchange completion.
- **Images and hosting** — Cloudinary stores listing photos and avatars. Render hosts the static frontend, Dockerized API, and PostgreSQL database.

## Local development

Install **Node.js 22**, **npm**, and **PostgreSQL** with its `psql` client. Use a development Cloudinary account for image uploads. Run setup from the repository root.

```sh
git clone https://github.com/Nishan-3/tradeit.git
cd tradeit
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env
npm --prefix backend ci
npm --prefix frontend ci
```

1. Create an empty local PostgreSQL database and set the `DB_*` variables in `backend/.env` for your local role and database. Set the Cloudinary variables there. Keep both local `.env` files out of Git.
2. Initialize the empty database with the checked-in migrations. Replace the two shell arguments with your local PostgreSQL role and database name.

   ```sh
   psql -X -v ON_ERROR_STOP=1 -h localhost -U YOUR_LOCAL_ROLE -d YOUR_LOCAL_DATABASE -f backend/migrations/init-empty.psql
   ```

3. Keep `VITE_API_ORIGIN` and `VITE_REQUIRE_BETA_INVITE` blank for local development. Keep the API on port `4000` for the Vite proxy. Start the API and frontend in separate terminals from the repository root.

   ```sh
   npm --prefix backend run dev
   ```

   ```sh
   npm --prefix frontend run dev
   ```

Open [localhost:5173](http://localhost:5173). Optional demo data and deployment instructions are documented in the [backend runbook](backend/README.md).

### Checks and builds

Run the backend integration tests against a disposable, initialized local database.

```sh
npm --prefix backend run typecheck
npm --prefix backend test
npm --prefix backend run build
npm --prefix frontend run typecheck
npm --prefix frontend run lint
npm --prefix frontend run build
```

## API overview

| Area | Routes |
| --- | --- |
| Readiness | `GET /health` |
| Authentication | `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me` |
| Listings | `GET /api/listings`, `GET /api/listings/:id`, `GET /api/listings/mine`, `POST /api/listings`, `PATCH /api/listings/:id`, `DELETE /api/listings/:id`, `POST /api/listings/:id/images` |
| Profiles | `GET /api/profiles/:userId`, `GET /api/profile/me`, `PATCH /api/profile/me`, `POST /api/profile/me/avatar` |
| Purchase offers | `POST /api/purchase-requests`, `GET /api/purchase-requests/incoming`, `PATCH /api/purchase-requests/:id/accept` or `/reject` |
| Direct trades | `POST /api/trade-offers`, plus `GET` routes for incoming, outgoing, eligible listings, and details and `PATCH` actions to accept, reject, or withdraw |
| Exchanges | `GET /api/purchase-exchanges` or `/api/trade-exchanges`, plus `POST` to either resource's `/:id/challenge` or `/:id/confirm` |
| Messages | `GET` or `POST /api/conversations` and `/api/conversations/:id/messages` |

Protected routes use the session cookie. Requests that change state require the `X-TradeIt-Request: 1` header and are subject to origin checks.
