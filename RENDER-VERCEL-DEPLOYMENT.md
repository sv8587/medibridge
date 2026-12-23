# MEDIBRIDGE deployment (Vercel + Render + Supabase)

This repository is configured for the following deployment split:

- **Vercel:** serves the Vite/React frontend.
- **Render:** runs the Express API (`server.ts`).
- **Supabase:** hosts PostgreSQL.

The existing `/api/...` calls in the frontend remain unchanged. Vercel forwards those requests to Render through `vercel.json`.

## 1. Configure Supabase

1. Open your Supabase project dashboard.
2. Open **Project Settings → Database → Connection string**.
3. Select the **Session pooler** connection mode for the long-running Render Node service (or use the direct connection if your network supports it).
4. Copy the PostgreSQL URI. Do not commit it to Git or share it publicly.
5. If the database contains important data, back it up before applying schema changes.

## 2. Deploy the API to Render

Create a **Web Service** connected to this repository.

- Runtime: Node
- Root Directory: leave blank if `package.json` is at the repository root; otherwise set it to the directory containing `package.json`.
- Build Command: `npm install --include=dev && npm run build`
- Start Command: `npm start`
- Health Check Path: `/api/health`

Add these environment variables in Render:

| Key | Value |
|---|---|
| `NODE_ENV` | `production` |
| `DATABASE_URL` | Supabase PostgreSQL connection URI |
| `SESSION_SECRET` | A stable random secret of at least 32 characters |
| `GEMINI_API_KEY` | Your Gemini API key |
| `APP_URL` | Your Vercel frontend URL, e.g. `https://your-project.vercel.app` |

Generate a session secret locally with:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Do not use the example placeholders as real credentials. Do not put `GEMINI_API_KEY`, `DATABASE_URL`, or `SESSION_SECRET` in frontend `VITE_` variables.

After the first successful deployment, copy the Render service URL, for example `https://medibridge-api.onrender.com`.

## 3. Set the Vercel rewrite destination

Open `vercel.json` and replace `https://YOUR-RENDER-SERVICE.onrender.com` with the exact Render service URL. Keep `/api/$1` at the end. Commit and push the file, then redeploy Vercel.

The rewrite is intentionally a placeholder in this archive because the final Render URL is not known yet. It must be replaced before the Vercel API routes will work.

## 4. Apply the database schema

Run this from the project directory in an environment where `DATABASE_URL` is set to the intended Supabase database:

```bash
npx drizzle-kit push --config=src/db/drizzle.config.ts
```

Review the proposed changes carefully before confirming. Run this against a new/empty project database unless you have reviewed the impact on existing tables and data. Never run a destructive schema change against production data without a backup.

## 5. Verify

1. Open `https://YOUR-RENDER-SERVICE.onrender.com/api/health`. Expected JSON: `{"status":"ok","service":"MediBridge API"}`.
2. Open `https://YOUR-VERCEL-PROJECT.vercel.app/api/health`. It should return the same JSON through the rewrite.
3. Test registration, login, refresh/reopen the app, and each role dashboard.
4. Check Render logs and Supabase Table Editor if a database operation fails.

## Notes

- Render free services may spin down when idle, so the first request can be slow.
- The app uses a signed session token. Keep `SESSION_SECRET` stable across deployments; changing it invalidates existing sessions.
- The app's Express process also serves its built frontend on Render. In this split deployment, Vercel remains the public frontend and the Render copy is used as the API origin.
- Supabase credentials are not automatically shared from Vercel to Render. Add the values separately in Render's environment settings.
