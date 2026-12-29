# Volunteer login (deferred)

Not implemented yet, by decision. Today **every `/api/*` volunteer route is open** to anyone with the URL.
What is already in place:

* `worker/index.ts` has a single `requireVolunteer` middleware, currently a pass-through, mounted on every volunteer route.
  `/api/health` and `/api/device/*` are outside it (devices use their own bearer token).
* A same-origin check on state-changing requests (blocks cross-site browser writes).
* The Pi device token (hashed in D1, per-printer scope, rotatable). This is separate from the future event password.

## What to build when you are ready (from the original brief)

1. Event password hash as a Cloudflare secret (`wrangler secret put EVENT_PASSWORD_HASH`), salted (e.g. PBKDF2/scrypt via WebCrypto).
2. `POST /api/login` verifies it, creates a random opaque token, stores **only its hash** in a new `auth_sessions` table
   (new migration `0002_auth.sql`), and sets a `Secure; HttpOnly; SameSite=Lax` cookie with an event-length expiry.
3. `POST /api/logout` revokes the row. Rotating the password = changing the secret + `DELETE FROM auth_sessions`.
4. Rate-limit failed logins (D1 counter by IP, or a Workers rate-limit binding).
5. Fill in `requireVolunteer`: look up the cookie, reject with 401. Add a login screen in `src/` that shows on 401.
6. Never put the password in frontend code.

## Until then

* Don't share the deployed URL.
* For a quick stop-gap with no code, put **Cloudflare Access** (one-time PIN to specific emails) in front of the Worker.
  The Pi's `/api/device/*` calls would then need an Access bypass policy for that path.
