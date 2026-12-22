# SKILLORA — Learn. Improve. Achieve.

Complete AI-powered learning and career development platform built with **React + Vite** on the frontend and **Python + FastAPI + SQLAlchemy** on the backend, powered by **Google Gemini API**, **Supabase PostgreSQL** (with local **SQLite** dev support), **Gmail SMTP**, **Google OAuth**, **Google Analytics 4**, **Cloudflare Pages**, and **Fly.io**.

> **Architecture note:** Because the backend uses Python/FastAPI as requested in the core specification, authentication uses hardened **JWT access tokens + revocable HTTP-only refresh sessions + Google OAuth** (Better Auth is JS/TS-only and therefore not used in the Python backend).

---

## Key Features

### Public & Authentication
- Modern landing page (Hero, Features, 4 AI Tools, Subscription Plans, About, FAQ, Contact Us, Footer with Help Centre, Privacy, Terms)
- Registration (instant Free plan activation, bcrypt password hashing, duplicate check)
- Login with **Remember Me**, **Google OAuth**, **Forgot Password** (single-use expiring reset token via Gmail SMTP, no email enumeration), and brute-force lockout protection
- Separate protected **Administrator Login** (`/admin/login`) with environment-bootstrapped admin account (no public admin registration)

### User Dashboard (`/dashboard`)
- Live stats, active learning time tracking (excludes idle & logged-out periods), remaining quotas, Recharts daily/weekly/tool visualizations, and recent activity
- **AI Chat Assistant** (`/dashboard/tools/chat`): multi-turn streaming Gemini SSE chat, conversation history/rename/delete, copy, regenerate, file & image attachments (up to 10 MB)
- **AI Resume Analyzer** (`/dashboard/tools/resume`): PDF/DOCX extraction, optional job description, Overall & ATS scores, strengths/weaknesses/grammar/formatting/missing keywords/rewrites, advisory disclaimer
- **AI Text Summarizer** (`/dashboard/tools/summarizer`): live char/word counts, faithful source-grounded summaries, copy button, saved history
- **AI Interview Preparation** (`/dashboard/tools/interview`): role & difficulty configuration, one-question-at-a-time simulation, optional file/image attachments, per-answer evaluation, final interview report, quota charged once per session
- **Subscription Plans & Simulated Checkout** (Free ₹0, Starter ₹9, Pro ₹19 Recommended, Premium ₹39; 30-day cycle, auto-revert to Free preserving history, UPI/Card/Net Banking demo checkout, downloadable receipts)
- **Payment History**, **Settings** (Dark/Light theme, English/Telugu UI, Notifications, Accessibility), **Help & Support**, and **Account** (profile, email verification change, mobile number, password change, data export, deletion request)

### Administrator Dashboard (`/admin`)
- Completely separate SaaS admin console
- Live Overview KPIs & charts (Total/Active/Free/Paid users, Simulated Revenue, AI Requests)
- User Management (search, filter, sort, create, edit, block/unblock, soft delete, send password reset, CSV export) + Individual User Details (**strictly hides private AI chats, resumes, and interview transcripts**)
- Subscription Plan Management (create/edit/toggle plans with purchase-time snapshot protection, manual assignment without inflating revenue)
- Transactions (search, filter, CSV export, simulated revenue calculation)
- Analytics (Today / 7d / 30d / 90d) & Admin Settings (platform config, maintenance mode, system health, audit logs, logout all devices)

---

## Project Structure

```text
skillora/
├── backend/
│   ├── app/
│   │   ├── api/            # FastAPI routers (auth, profile, dashboard, ai, billing, admin)
│   │   ├── core/           # Config, SQLAlchemy engine, JWT/bcrypt security, DB seed
│   │   ├── middleware/     # Sliding-window rate limiting
│   │   ├── models/         # Normalized SQLAlchemy ORM models
│   │   └── services/       # Gemini API, Gmail SMTP, subscriptions, secure file uploads
│   ├── tests/              # Pytest test suite
│   ├── Dockerfile          # Fly.io container build
│   ├── fly.toml            # Fly.io deployment config
│   ├── requirements.txt
│   └── .env.example
├── frontend/
│   ├── public/             # Favicon & Cloudflare Pages _redirects
│   ├── src/
│   │   ├── components/     # Logo, route guards
│   │   ├── contexts/       # App/Auth/Theme/i18n context
│   │   ├── hooks/          # Active time tracker hook
│   │   ├── i18n/           # English & Telugu dictionaries
│   │   ├── layouts/        # Separate UserLayout & AdminLayout
│   │   ├── pages/          # Landing, Auth, User Dashboard, 4 AI Tools, Admin Console
│   │   ├── services/       # Axios client, SSE streamer, GA4 helper
│   │   ├── styles/         # Dual-theme design system CSS
│   │   └── test/           # Vitest unit tests
│   ├── package.json
│   └── .env.example
├── docs/
│   └── DEPLOYMENT.md       # Supabase + Fly.io + Cloudflare Pages guide
└── .env.example
```

---

## Local Development Setup

### 1. Backend (FastAPI)

```bash
cd backend
python -m venv .venv
# Windows PowerShell:
.\.venv\Scripts\Activate.ps1
# macOS/Linux:
# source .venv/bin/activate

pip install -r requirements.txt
cp .env.example .env
# Edit backend/.env and add GEMINI_API_KEY, JWT_SECRET_KEY, ADMIN_BOOTSTRAP_* etc.

uvicorn app.main:app --reload --port 8000
```

API docs available at `http://localhost:8000/docs`. Health check at `http://localhost:8000/api/health`.

### 2. Frontend (React + Vite)

```bash
cd frontend
npm install
cp .env.example .env
npm run dev
```

Frontend runs at `http://localhost:5173`.

---

## Running Tests & Production Build

### Backend Tests
```bash
cd backend
pytest -v
```

### Frontend Tests & Build
```bash
cd frontend
npm test
npm run build
```

---

## External Credentials Required (Set via Environment Variables — Never Commit `.env`)

1. **Google Gemini API**: `GEMINI_API_KEY`, `GEMINI_MODEL` (default `gemini-3.5-flash-lite`).
2. **Supabase PostgreSQL** (recommended for production): `DATABASE_URL=postgresql+psycopg2://...`
3. **Gmail SMTP**: `SMTP_SENDER_EMAIL=prudhvimareedu89@gmail.com` and a 16-char Google **App Password** in `SMTP_APP_PASSWORD`.
4. **Google OAuth 2.0**: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`.
5. **Google Analytics 4**: `VITE_GA_MEASUREMENT_ID`.
6. **Initial Admin Account**: `ADMIN_BOOTSTRAP_EMAIL`, `ADMIN_BOOTSTRAP_PASSWORD`.

See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) for step-by-step deployment to **Supabase**, **Fly.io**, and **Cloudflare Pages**.
