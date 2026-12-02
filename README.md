# Momentum (group_project_CEN)

Team **Zebitans**, CEN3031 Fall 2026, Section 10701.

Momentum is a social productivity app: plan missions as tasks on a Kanban board,
share missions with collaborators, and keep each other accountable through friends
and a private feed.

| Part | Folder | Built with |
|---|---|---|
| Frontend | `frontend/` | React, React Router (Create React App) |
| Backend API | `backend/` | Next.js route handlers (TypeScript), Zod, JWT |
| Database | `backend/db/` | PostgreSQL 16, Drizzle ORM, SQL migrations |

Work is tracked as tickets, see [TICKETS.md](TICKETS.md).

## Requirements

- Git
- Node.js 22 and npm
- Docker Desktop, or your own PostgreSQL 16 server

## Backend setup

```bash
git clone https://github.com/Leorf567/group_project_CEN.git
cd group_project_CEN/backend

docker compose up -d          # PostgreSQL 16 on localhost:5432 (also creates zebitans_test)
cp .env.example .env.local    # then set JWT_SECRET, see below
npm install
npm run db:migrate            # creates the tables
npm run db:seed               # adds the demo accounts
npm run dev                   # API on http://localhost:4000
```

Check it works: http://localhost:4000/api/health should return
`{"status":"ok","database":"connected"}`.

## Frontend setup

In a second terminal:

```bash
cd frontend
npm install
npm start                     # http://localhost:3000
```

## Tests

```bash
cd backend
npm test                      # needs the Docker database running
npm run typecheck
```

The tests only use the `zebitans_test` database (`TEST_DATABASE_URL`) and empty it
before each test, so your development data is safe. GitHub Actions runs the type
check, the tests and a build on every pull request that touches `backend/`.

## Environment variables

Set these in `backend/.env.local`. Never commit that file; only `.env.example` is
in git.

| Variable | What it's for | Local value |
|---|---|---|
| `DATABASE_URL` | Main database | `postgres://zebitans:zebitans@localhost:5432/zebitans` |
| `TEST_DATABASE_URL` | Database the tests use | `postgres://zebitans:zebitans@localhost:5432/zebitans_test` |
| `JWT_SECRET` | Signs login tokens, at least 32 characters | output of `openssl rand -hex 32` |
| `JWT_EXPIRES_IN` | How long a login lasts | `1h` |
| `FRONTEND_ORIGIN` | Frontend address allowed by CORS | `http://localhost:3000` |
| `SEED_PASSWORD` | Password for the demo accounts | `zebitans123` |

The app doesn't use any third-party services, so there are no API keys to get.

## Demo accounts

Created by `npm run db:seed`, all with the `SEED_PASSWORD` password. For local
development only.

| Username | Role |
|---|---|
| `admin_reda` | admin |
| `admin_leo` | admin |
| `nick` | member |

Anyone who signs up through the app is a member.

To get the one-click demo-account buttons on the login page, copy
`frontend/.env.example` to `frontend/.env.local` and set `REACT_APP_DEMO_PASSWORD`
to the same value as `SEED_PASSWORD`.

## Using one central database

To run Momentum on several machines against the same database, set `DATABASE_URL`
on each machine to the shared PostgreSQL server instead of `localhost`, run
`npm run db:migrate` once against it, then start the API on each machine.

## API

Every route under `/api` needs an `Authorization: Bearer <token>` header, except:

| Route | What it does |
|---|---|
| `GET /api/health` | Checks the API can reach the database |
| `POST /api/auth/register` | Creates a member account |
| `POST /api/auth/login` | Returns a token, its expiry time and the user |

With a token: `POST /api/auth/logout` ends the session and `GET /api/me` returns the
current user.

The other routes are documented next to the code:
[missions and tasks](docs/missions-and-tasks-api.md),
[progress, reports and milestones](docs/progress-reports-and-feedapi.md),
[friends, posts and feed](docs/friends-and-feed-api.md) and
[admin analytics](docs/admin-analytics-api.md).

## Team

| Name | Area |
|---|---|
| Leonardo Rodrigues Fabbro | Database and authentication |
| Reda Tibel | Frontend |
| Nicholas Devito | Backend API and client-server networking |
