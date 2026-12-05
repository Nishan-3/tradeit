# TradeIt frontend

From the repository root, start the configured Express backend in one terminal.

```sh
cd backend
npm run dev
```

In a second terminal, start the frontend.

```sh
cd frontend
npm ci
npm run dev
```

Open the URL printed by Vite. The marketplace loads active listings from
`GET /api/listings`, which Vite proxies to `http://localhost:4000`.
The backend needs a configured PostgreSQL connection.

From `frontend/`, run `npm run typecheck` to check TypeScript and
`npm run build` to create a production build in `dist/`.

## Test authentication

Use a development database and start both servers as described above.

1. Open `/my-listings` while signed out. It should redirect to `/login`.
2. Follow **Create an account** and enter a display name (2–100 characters),
   a unique email address, and a password (8–128 characters). After registration,
   the login form should show a success message and prefill your email.
   Registering a duplicate email should display the server's conflict message.
3. Log in with the new account. You should return to `/my-listings` if you
   started there, or the marketplace otherwise. The Network panel should show
   `POST /api/auth/login` followed by `GET /api/auth/me`. The session cookie
   should be marked HttpOnly in browser devtools.
4. Refresh `/my-listings`. The session check should complete and the page
   should stay accessible.
5. Click **Log out** and confirm the login page shows a signed-out message.
   Revisit `/my-listings` and verify that it redirects to login again.

The current backend login service calls `argon2.verify` with the stored email
and omits `await`. Wrong-password rejection cannot be verified until the
backend awaits verification of the submitted password.
