# ARC-LNR IP Management System

The workspace contains two independent projects: `backend/` (Express,
TypeScript, SQL Server) and `frontend/` (Ionic, Angular). They share no source
code; the frontend calls the backend over HTTP.

## Run each project independently

### Backend

1. Install Node.js 20 or newer and SQL Server 2019+.
2. In `backend/`, copy `.env.example` to `.env` and set database and ARC Auth
   values.
3. Run `npm install`, `npm run db:migrate`, `npm run db:seed`, and
   `npm run dev`.
4. Check `GET http://localhost:3011/health`.

### Frontend

1. Install Node.js 22.22.3+ or 24.15+ for Angular 22.
2. In `frontend/`, run `npm install`. Install the Ionic CLI once with
   `npm install -g @ionic/cli` if it is not already available.
3. Development environment targets `http://localhost:3011/api`; production
   uses the relative `/api` path on the IIS site.
4. Run `ionic serve --project arc-lnr --port 8100`; browse to
   `http://localhost:8100`.

### Start both locally on Windows

Open two Command Prompt windows from the workspace:

```cmd
cd backend
npm run dev
```

```cmd
cd frontend
ionic serve --project arc-lnr --port 8100
```

Backend readiness is `http://localhost:3011/health`. The frontend page and
workflow UI can be previewed without signing in. Live sign-in and database-backed
workflows require reachable ARC Central Auth and SQL Server configured in the
ignored `backend\.env`. SQLite is only used for automated tests; it does not
provide local API login or workflow data.

The frontend authenticates only through the backend. The backend proxies
credentials to ARC Centralized Authentication; application roles are stored
locally. Do not store ARC passwords.

## Docker Compose

The root `docker-compose.yml` is an optional convenience deployment for SQL Server,
backend, and nginx frontend. Set `DB_PASSWORD` and, when needed,
`ARC_AUTH_BASE_URL` in the shell or a root `.env` file before running
`docker compose up --build`. SQL Server Developer Edition is for development
only. Compose defaults the backend to development mode. For production, set
`NODE_ENV=production`; ARC Auth must be reachable from the backend container.
The current deployment configuration uses the internal HTTP ARC Auth endpoint.

## Demo walkthrough

1. Sign in with an ARC AD account; the first authenticated account is
   provisioned as an administrator when no admin exists.
2. As administrator, assign `USER`, `MANAGER_IP`, `SENIOR_MANAGER`, or
   `PATENT_ATTORNEY` roles to AD-backed users.
3. As a researcher, create a disclosure, add inventors and signatures, attach
   supporting material, and submit it.
4. As `MANAGER_IP`, assess the disclosure, select a protection mechanism, and
   submit the assessment for sign-off.
5. As `SENIOR_MANAGER`, review per-window comments and record a three-way
   decision. For PBR, complete protectability and strategy, choose countries,
   close the report, and prompt the researcher for the application.
6. For patents, complete prior-art review and strategy, create the provisional
   case before child cases, assign counsel, file, manage office actions, and
   record grant and renewals.
7. Review notifications, documents, and the audit log as the workflow advances.

See each project's README for its local environment and commands.
