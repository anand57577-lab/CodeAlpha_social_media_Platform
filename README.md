# Aura — Full-Stack Social Media Platform

Aura is a full-stack, Instagram-inspired social media platform featuring a dark glassmorphic UI with violet/lavender gradients and cyan accents. Built with **Node.js, Express, Prisma ORM, PostgreSQL (Neon), Cloudinary, Nodemailer, Google OAuth 2.0**, and a **Vite** multi-page frontend.

---

## Features

- **Authentication & Security**
  - Email/password registration and login with `bcryptjs` password hashing and JWT authentication (`Authorization: Bearer` + HttpOnly cookies)
  - 6-digit OTP & link-based email verification with expiry, attempt limits, and rate-limited resend
  - Forgot password and token-based password reset (with `tokenVersion` invalidation)
  - Google OAuth 2.0 sign-in and registration
  - Helmet security headers, strict CORS allowlist, input validation, and endpoint rate limiting
- **User Profiles & Social Graph**
  - Persistent user & profile records (`fullName`, `username`, `bio`, `headline`, `website`, `location`)
  - Upload/remove profile avatar and cover image via Cloudinary
  - Follow/unfollow users, follower/following lists, suggested creators, and live user search
- **Posts, Media, Comments & Likes**
  - Create posts with single or multiple images/videos (carousel support)
  - Edit captions/locations, delete own posts (with Cloudinary asset cleanup)
  - Like/unlike, save/unsave, add/delete comments, and shareable post links (`post.html?slug=...`)
- **Stories & Highlights**
  - Upload image/video stories with automatic 24-hour expiry
  - Interactive story viewer with progress bars and story view tracking
  - Create profile highlights and attach/view stories
- **Explore, Notifications & Direct Messages**
  - Explore grid with **Recent** / **Trending** sorting and search
  - Real-time unread notification badges and activity feed (likes, comments, follows)
  - Persistent direct messaging between users
- **Admin Dashboard (`admin-login.html` / `admin.html`)**
  - Role-based access (`USER` / `ADMIN`) with no public admin registration
  - Platform statistics and searchable, filterable, paginated tables for Users, Posts (with full engagement inspection), Comments, Follows, Stories & Highlights, and Notifications
  - Account activation/deactivation, verification toggles, and content moderation with Cloudinary cleanup

---

## Tech Stack

- **Frontend:** HTML5, CSS3, Vanilla ES Modules, Vite
- **Backend:** Node.js, Express 5, Prisma ORM 6
- **Database:** PostgreSQL (Neon)
- **Media Storage:** Cloudinary (`multer` + `cloudinary`)
- **Email & OAuth:** Nodemailer (SMTP), Google Auth Library (`google-auth-library`)

---

## Project Structure

```text
Social-Media-Platform/
├── backend/
│   ├── prisma/
│   │   ├── migrations/
│   │   ├── schema.prisma
│   │   └── seed.js
│   ├── src/
│   │   ├── config/          # prisma.js, env.js, cloudinary.js
│   │   ├── controllers/     # auth, user, post, story, notification, message, admin
│   │   ├── middleware/      # auth, rateLimit, upload, error
│   │   ├── routes/          # API route definitions
│   │   ├── services/        # cloudinary, email, googleAuth, notification
│   │   ├── utils/           # validation & helpers
│   │   ├── app.js
│   │   └── server.js
│   ├── tests/
│   │   └── api.test.js
│   ├── .env.example
│   ├── nodemon.json
│   └── package.json
└── frontend/
    ├── assets/
    ├── css/                 # landing.css, auth.css, app.css
    ├── js/                  # api.js, auth.js, app.js, ui-components.js, admin.js, landing.js
    ├── *.html               # index, login, register, verify-email, forgot/reset-password,
    │                        # home, explore, profile, post, notifications, messages,
    │                        # admin-login, admin, terms, privacy
    ├── .env.example
    ├── vite.config.js
    └── package.json
```

---

## Environment Variables

### Backend (`backend/.env`)

Copy `backend/.env.example` to `backend/.env` and fill in your credentials:

```env
NODE_ENV=development
PORT=8001

DATABASE_URL="postgresql://USER:PASSWORD@HOST/DATABASE?sslmode=require"

JWT_SECRET=replace_with_a_long_random_secret_at_least_32_chars
JWT_EXPIRES_IN=7d

FRONTEND_URL=http://localhost:5500
BACKEND_URL=http://localhost:8001
CORS_ORIGINS=http://localhost:5500,http://127.0.0.1:5500

GOOGLE_CLIENT_ID=your_google_oauth_client_id
GOOGLE_CLIENT_SECRET=your_google_oauth_client_secret
GOOGLE_CALLBACK_URL=http://localhost:8001/api/auth/google/callback

EMAIL_HOST=smtp.gmail.com
EMAIL_PORT=587
EMAIL_SECURE=false
EMAIL_TLS_REJECT_UNAUTHORIZED=true
EMAIL_USER=your_smtp_username
EMAIL_PASSWORD=your_smtp_app_password
EMAIL_FROM="Aura <no-reply@example.com>"

CLOUDINARY_CLOUD_NAME=your_cloudinary_cloud_name
CLOUDINARY_API_KEY=your_cloudinary_api_key
CLOUDINARY_API_SECRET=your_cloudinary_api_secret

ADMIN_EMAIL=admin@aura.local
ADMIN_INITIAL_PASSWORD=replace_with_strong_admin_password
```

### Frontend (`frontend/.env`)

Copy `frontend/.env.example` to `frontend/.env`:

```env
VITE_API_BASE_URL=http://localhost:8001/api
```

> **Note for Google OAuth:** In Google Cloud Console, add `http://localhost:5500` and `http://localhost:8001` to **Authorized JavaScript origins**, and `http://localhost:8001/api/auth/google/callback` to **Authorized redirect URIs**.

---

## Local Setup & Running

### 1. Backend Setup

```bash
cd backend
npm install
npx prisma generate
npx prisma migrate deploy
npm run dev
```

The API server runs on `http://localhost:8001` (health check: `GET /api/health`).

### 2. Frontend Setup

```bash
cd frontend
npm install
npm run dev
```

The frontend runs on `http://localhost:5500`.

---

## Seeding Demo Data & Admin Account

Run the idempotent seed script to populate 12 fictional demo users, profiles, posts, comments, likes, follows, active stories, highlights, notifications, and the initial admin account (when `ADMIN_EMAIL` and `ADMIN_INITIAL_PASSWORD` are set):

```bash
cd backend
npm run prisma:seed
```

To completely reset the database and re-apply migrations (destructive):

```bash
cd backend
npx prisma migrate reset
```

---

## Running Tests

Run the backend integration test suite against PostgreSQL:

```bash
cd backend
npm test
```

Build the frontend production bundle:

```bash
cd frontend
npm run build
```

---

## Deployment

### Backend (Render Web Service)

- **Root Directory:** `backend`
- **Build Command:** `npm install && npx prisma generate && npx prisma migrate deploy`
- **Start Command:** `npm start`
- **Health Check Path:** `/api/health`
- Set all production environment variables (`NODE_ENV=production`, `DATABASE_URL`, `JWT_SECRET`, `FRONTEND_URL`, `BACKEND_URL`, `CORS_ORIGINS`, `GOOGLE_*`, `EMAIL_*`, `CLOUDINARY_*`, `ADMIN_*`).

### Frontend (Render Static Site / Vercel / Netlify)

- **Root Directory:** `frontend`
- **Build Command:** `npm install && npm run build`
- **Publish Directory:** `dist`
- **Environment Variable:** `VITE_API_BASE_URL=https://<your-backend-domain>/api`

---

## API Overview

| Group | Endpoints |
| :--- | :--- |
| **Health** | `GET /api/health` |
| **Auth** | `POST /api/auth/register`, `POST /api/auth/verify-email`, `POST /api/auth/resend-verification`, `POST /api/auth/login`, `POST /api/auth/admin/login`, `POST /api/auth/logout`, `GET /api/auth/me`, `POST /api/auth/forgot-password`, `POST /api/auth/reset-password`, `POST /api/auth/change-password`, `GET /api/auth/google`, `GET /api/auth/google/callback`, `POST /api/auth/google/exchange`, `POST /api/auth/google` |
| **Users** | `GET /api/users/search`, `GET /api/users/suggestions`, `GET /api/users/:username`, `PATCH /api/users/me/profile`, `POST/DELETE /api/users/me/avatar`, `POST/DELETE /api/users/me/cover`, `POST/DELETE /api/users/:userId/follow`, `GET /api/users/:userId/followers`, `GET /api/users/:userId/following` |
| **Posts** | `POST /api/posts`, `GET /api/posts/feed`, `GET /api/posts/explore`, `GET /api/posts/saved`, `GET /api/posts/user/:userId`, `GET/PATCH/DELETE /api/posts/:idOrSlug`, `POST/DELETE /api/posts/:id/like`, `POST/DELETE /api/posts/:id/save`, `GET/POST /api/posts/:id/comments`, `DELETE /api/posts/:postId/comments/:commentId` |
| **Stories & Highlights** | `POST /api/stories`, `GET /api/stories/feed`, `GET /api/stories/mine`, `POST /api/stories/:id/view`, `GET /api/stories/:id/views`, `DELETE /api/stories/:id`, `GET /api/stories/highlights/user/:userId`, `POST/PATCH/DELETE /api/stories/highlights/:id`, `POST/DELETE /api/stories/highlights/:id/stories` |
| **Notifications** | `GET /api/notifications`, `GET /api/notifications/unread-count`, `PATCH /api/notifications/read-all`, `PATCH /api/notifications/:id/read` |
| **Messages** | `GET /api/messages/conversations`, `GET /api/messages/:userId`, `POST /api/messages/:userId` |
| **Admin** | `GET /api/admin/stats`, `GET /api/admin/users`, `GET /api/admin/users/:id`, `PATCH /api/admin/users/:id/status`, `PATCH /api/admin/users/:id/verify`, `GET /api/admin/posts`, `GET/DELETE /api/admin/posts/:id`, `GET/DELETE /api/admin/comments/:id`, `GET /api/admin/follows`, `GET/DELETE /api/admin/stories`, `DELETE /api/admin/highlights/:id`, `GET /api/admin/notifications` |
