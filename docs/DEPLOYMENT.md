# Skillora Deployment Guide

## Recommended Production Stack
- **Database:** Supabase PostgreSQL (persistent, backed up, free tier available)
- **Backend Server:** Fly.io (Docker container from `backend/Dockerfile`)
- **Frontend Hosting:** Cloudflare Pages (static Vite build from `frontend/dist`)
- **Analytics:** Google Analytics 4 (`VITE_GA_MEASUREMENT_ID`)

> **Important SQLite Note:** Ephemeral container filesystems lose SQLite files on redeploy/restart. Use **Supabase PostgreSQL** (`DATABASE_URL`) in production. If you choose SQLite on Fly.io instead, attach a Fly persistent volume (`fly volumes create skillora_data --region bom --size 1`), uncomment `[mounts]` in `backend/fly.toml`, and set `DATABASE_URL=sqlite:////data/skillora.db` with scheduled backups.

## 1. Supabase Setup
1. Create a new Supabase project.
2. Copy the PostgreSQL connection string (Session Pooler or Direct URI) and prefix it with `postgresql+psycopg2://`.
3. FastAPI automatically creates all tables and seeds required roles, the 4 subscription plans, platform settings, and the env-configured admin account on startup.

## 2. Deploy Backend to Fly.io
```bash
cd backend
fly launch --no-deploy
fly secrets set \
  APP_ENV=production \
  DATABASE_URL="postgresql+psycopg2://..." \
  JWT_SECRET_KEY="$(python -c 'import secrets; print(secrets.token_urlsafe(48))')" \
  GEMINI_API_KEY="YOUR_GEMINI_KEY" \
  GEMINI_MODEL="gemini-3.5-flash-lite" \
  ADMIN_BOOTSTRAP_EMAIL="your-admin@example.com" \
  ADMIN_BOOTSTRAP_PASSWORD="YOUR_STRONG_PASSWORD" \
  RESEND_API_KEY="YOUR_RESEND_API_KEY" \
  RESEND_FROM_EMAIL="onboarding@resend.dev" \
  RESEND_TEST_EMAIL="prudhvimareedu89@gmail.com" \
  EMAIL_FROM_NAME="Skillora" \
  GOOGLE_CLIENT_ID="YOUR_GOOGLE_CLIENT_ID" \
  GOOGLE_CLIENT_SECRET="YOUR_GOOGLE_CLIENT_SECRET" \
  GOOGLE_REDIRECT_URI="https://your-app.pages.dev/auth/google/callback" \
  FRONTEND_URL="https://your-app.pages.dev" \
  CORS_ORIGINS="https://your-app.pages.dev"
fly deploy
```

## 3. Deploy Frontend to Cloudflare Pages
1. Connect your GitHub repo (`prudhvimareedu/skillora-ai-powered-learning-platform`) in Cloudflare Pages.
2. Set build settings:
   - **Root directory:** `frontend`
   - **Build command:** `npm run build`
   - **Build output directory:** `dist`
3. Add environment variables:
   - `VITE_API_BASE_URL=https://skillora-backend.fly.dev`
   - `VITE_GOOGLE_CLIENT_ID=YOUR_GOOGLE_CLIENT_ID`
   - `VITE_GA_MEASUREMENT_ID=G-XXXXXXXXXX`
4. `frontend/public/_redirects` handles SPA client-side routing automatically.
