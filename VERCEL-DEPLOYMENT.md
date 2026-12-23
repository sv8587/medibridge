# MEDIBRIDGE — Vercel + Supabase deployment

## Architecture
- Vercel serves the Vite-built React frontend from `dist/`.
- Vercel Node.js Functions run the existing Express API through `api/[...path].ts`.
- Supabase PostgreSQL stores application data.

## Vercel project settings
- Root Directory: repository root (`./`).
- Framework Preset: Vite.
- Build Command: `npm run build` (or Vercel's detected default).
- Output Directory: `dist`.
- Install Command: `npm install` (or Vercel's detected default).

## Environment variables
Set these in Project Settings → Environment Variables for Production and Preview as needed:
- `DATABASE_URL`: Supabase PostgreSQL Session Pooler URI.
- `SESSION_SECRET`: stable random secret, at least 32 characters.
- `GEMINI_API_KEY`: Google Gemini API key.
- `APP_URL`: deployed Vercel URL (currently informational).
- `VITE_GOOGLE_MAPS_API_KEY`: optional browser key, restricted to deployed domains.

Do not commit `.env` or real credentials. Vercel sets `VERCEL` and `NODE_ENV` automatically.

## API routing
Vercel discovers `api/[...path].ts` as a catch-all Node.js Function. It imports the Express app from `server.ts`. The Express app's existing `/api/*` routes are retained. `server.ts` does not call `app.listen()` in the Vercel runtime; local development still uses `npm run dev`.

## Local checks
```bash
npm install
npm run build
npm run lint
```

## Important prescription-upload limitation
Vercel Functions have a default 4.5 MB request-body limit. The upload limit is set to 3 MB to leave room for multipart form overhead. The current app stores uploaded prescription files as base64 in PostgreSQL and includes that data in prescription API responses. This can cause response-size limits when multiple large prescriptions are returned. Before production use with real patient records, move prescription binaries into a **private Supabase Storage bucket**, return signed/authorized file URLs, and avoid returning base64 in list responses. Do not make prescription files publicly accessible.

## Database schema
The repository uses Drizzle ORM. Confirm the Supabase schema exists before testing registration and login. Do not run schema push against a database containing important data without reviewing the generated changes first.
