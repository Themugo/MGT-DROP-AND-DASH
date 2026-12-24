# First administrator: one-time setup (this computer)

Needs Node.js and Docker Desktop. The API only accepts its own local PostgreSQL (127.0.0.1:55432).

1. `npm ci`
2. `npm run setup:env` — writes `.env` and prints your one-time setup code. Keep `.env` private; never commit it.
3. `docker compose up -d` — starts PostgreSQL 17.
4. `npm run db:migrate`
5. Window 1: `npm run start:local`
6. Window 2: `npm run dev`
7. Open http://127.0.0.1:4173/admin-setup, enter the code and your details.
8. Sign in at http://127.0.0.1:4173/sign-in
9. Delete the `MGT_SETUP_TOKEN` line from `.env` and restart the API.

The setup page closes by itself once an administrator exists.
