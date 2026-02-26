# Spotify Compare (Playlist-Pick v1)

A Next.js app where friends connect Spotify, pick playlists, and compare similarity.

## Stack

- Next.js (App Router, TypeScript)
- Auth.js / NextAuth (Spotify OAuth)
- Postgres (`pg`)

## 1) Create Spotify App

In the Spotify Developer Dashboard:

- Create an app
- Add redirect URI (at least one):
  - `http://127.0.0.1:3000/api/auth/callback/spotify`
  - `http://localhost:3000/api/auth/callback/spotify`
- Copy the client ID and client secret

## 2) Configure Environment

```bash
cp .env.example .env.local
```

Set required values in `.env.local`:

- `SPOTIFY_CLIENT_ID`
- `SPOTIFY_CLIENT_SECRET`
- `DATABASE_URL`
- `AUTH_SECRET` (or `NEXTAUTH_SECRET`)
- `NEXTAUTH_URL` (for local dev: `http://127.0.0.1:3000`)

Optional:

- `TOKEN_ENCRYPTION_KEY` (base64 32-byte key for refresh-token encryption)

Generate a random auth secret:

```bash
openssl rand -base64 32
```

Generate a token encryption key (optional):

```bash
openssl rand -base64 32
```

## 3) Initialize Database

```bash
npm run db:init
```

This executes [`db/schema.sql`](./db/schema.sql) and creates core tables:

- `users`
- `spotify_tokens`
- `rooms`
- `room_members`
- `room_playlist_snapshots`
- `track_snapshots`
- `comparisons`

## 4) Run App

```bash
npm run dev
```

Open [http://127.0.0.1:3000](http://127.0.0.1:3000).

## Current Status

Implemented:

- Spotify sign-in/sign-out works
- Auth callback route is wired (`/api/auth/[...nextauth]`)
- Access token refresh logic is implemented
- User + token data is persisted in Postgres
- Room flow is implemented:
  - create room
  - join room by code
  - pick and sync one owned playlist per member
  - run pairwise Jaccard similarity comparison
