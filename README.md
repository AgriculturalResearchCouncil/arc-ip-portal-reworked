# ARC Intellectual Property Management Portal (Reworked)

[![Node.js](https://img.shields.io/badge/Node.js-20%2B-339933?logo=node.js&logoColor=white)](https://nodejs.org/)
[![Angular](https://img.shields.io/badge/Angular-22-DD0031?logo=angular&logoColor=white)](https://angular.dev/)
[![Ionic](https://img.shields.io/badge/Ionic-8-3880FF?logo=ionic&logoColor=white)](https://ionicframework.com/)
[![Express](https://img.shields.io/badge/Express-4-000000?logo=express&logoColor=white)](https://expressjs.com/)
[![SQL Server](https://img.shields.io/badge/SQL%20Server-2019%2B-CC2927?logo=microsoftsqlserver&logoColor=white)](https://www.microsoft.com/sql-server)

A web portal for managing ARC intellectual-property disclosures, assessments, patent and Plant Breeders' Rights (PBR) workflows, documents, notifications, and role-based access.

The application is split into an Ionic/Angular single-page frontend and a TypeScript/Express API. The API integrates with ARC Centralized Authentication and Microsoft SQL Server.

---

## Table of Contents

- [Overview](#overview)
- [Solution Summary](#solution-summary)
- [Solution Architecture](#solution-architecture)
- [Key Features](#key-features)
- [Workflows and BPMN-style diagrams](#workflows-and-bpmn-style-diagrams)
- [Technology Stack](#technology-stack)
- [Project Structure](#project-structure)
- [Prerequisites](#prerequisites)
- [Installation](#installation)
- [Environment Configuration](#environment-configuration)
- [Backend Setup](#backend-setup)
- [Frontend Setup](#frontend-setup)
- [API Documentation](#api-documentation)
- [Development Workflow](#development-workflow)
- [Testing](#testing)
- [Deployment](#deployment)
- [Docker Compose](#docker-compose)
- [Security](#security)
- [Troubleshooting](#troubleshooting)
- [Contributing](#contributing)
- [Contact](#contact)
- [License](#license)
- [Quick Start](#quick-start)
- [Maintainers](#maintainers)
- [Support](#support)

---

## Overview

The portal supports the review and protection of research-generated intellectual property. Researchers can submit disclosures and supporting material; authorized staff can assess submissions, record recommendations, and progress patent and PBR workflows.

The application authenticates users through ARC Centralized Authentication. Application roles and workflow data are managed by the portal backend.

### User Roles

- `USER`
- `MANAGER_IP`
- `SENIOR_MANAGER`
- `PATENT_ATTORNEY`
- `ADMIN`

## Solution Summary

| Component | Technology |
|---|---|
| Frontend | Angular 22, Ionic 8, TypeScript |
| Backend | Node.js 20+, Express 4, TypeScript |
| Database | Microsoft SQL Server |
| Authentication | ARC Centralized Authentication Service |
| Development/test tooling | Angular CLI, Vitest, Node.js test runner, SQLite test fixture |
| IIS deployment | IIS static hosting with URL Rewrite and ARR reverse proxy |

## Solution Architecture

```text
Browser
  │
  ├── Production: same-origin /api ── IIS URL Rewrite / ARR
  │                                      │
  └── Local development: :8100 ─────────┤
                                         ▼
                              Node.js / Express API (:3011)
                                  │               │
                                  ▼               ▼
                        ARC Central Auth     SQL Server
                         (:3010 / HTTPS)    (application data)
```

The browser communicates with the portal API, not directly with ARC Auth. The backend validates and proxies authentication requests, applies local role authorization, and accesses SQL Server.

---

## Key Features

- Create, review, sign, and submit invention disclosures; draft updates are limited.
- Record inventors, contribution percentages, and signatures.
- Assess disclosures and record comments and senior-management decisions.
- Manage PBR assessment, strategy, selected countries, and applications.
- Manage patent cases, related cases, attorney assignments, office actions, grants, and renewals.
- Upload and retrieve documents associated with disclosures, assessments, and patent cases.
- Manage users and roles, notifications, dashboard summaries, and audit records.
- Store documents in SQL Server or use the configured filesystem storage option.
- Navigate between portal pages and related records using breadcrumbs.

### Legacy asset import

On 21 November 2026, 922 IP records from the supplied staging backup were copied into `dbo.legacy_ip_assets` in `arc_ip_portal_reworked`, preserving their original fields and IDs. The two existing native asset-register rows were removed and retained in `dbo.legacy_asset_replacement_archive`; portal accounts and roles were not changed.

The **Legacy IP assets** sidebar page lets IP managers, senior managers and administrators search, page through and view these records. It is read-only and separate from the native asset register. Source owner and institute IDs are not verified portal links. Access is enforced by both the page and the API.

**These are legacy records, not native filing records.** They are not linked to the portal's disclosure, patent or PBR workflows or included in global search. Related legacy tables remain in the isolated import database; full support for their record types and relationships is still outstanding. The legacy page requires an environment containing the imported table. See the [database import notes](backend/README.md#legacy-ip-asset-import).

---

## Workflows and BPMN-style diagrams

The diagrams below are **Mermaid flowcharts using BPMN-style concepts**, not executable BPMN 2.0 models. Rounded nodes represent the beginning or end of a path, rectangles are activities and diamonds are decisions. They summarise important paths rather than every endpoint, role or exception. Mermaid rendering requires a compatible Markdown viewer.

The current workflows are **partially implemented**. The first three diagrams illustrate existing capabilities and selected checks; their arrows do not mean every business approval is enforced or that every action must follow the illustrated order. The target diagrams are proposed processes, not implemented guarantees. The current system should not be treated as a complete production approval workflow.

### Assessment and correction implementation status

**Done in the source code:**

- Both assessment creation routes require a submitted or under-review disclosure and prevent a new duplicate assessment for the same protection type.
- The assessment page shows the disclosure and available signatures, Patent prior-art review or PBR assessment and prior-variety review, comments, and submission. Written prior reviews are required for submission and final sign-off; PBR also requires four explicit protectability answers. A negative recommendation is allowed.
- A senior decision requiring additional information returns the assessment to the IP manager. New senior decisions and comments are retained in audit history and displayed to assessment managers.

**Still to do:**

- Add and enforce a Yes/No decision and comment for every disclosure section, including correction requests and re-review before advancing.
- Implement populated disclosure editing, signature invalidation and re-signing, and preserve signed versions with attachments. Existing signatures need **unverified legacy snapshots**, not claims about what was originally signed.
- Implement senior reopening with decision history, cross-assessment invalidation and the agreed downstream-record restrictions. Close bypasses through alternate disclosure, document, assessment and filing endpoints, including concurrent requests.
- Unify and enforce the later PBR and Patent strategy, application and filing stages in role-scoped forms. Verify that requested additional information was actually supplied before resubmission.

**Database and validation:** The shared database was checked on 21 November 2026: the two section-review tables exist but are not wired into the workflow. No new correction-workflow migration was applied. No full backup appeared in SQL Server backup history at that check; an external backup was not verified. Targeted isolated SQL tests and frontend workflow tests and builds passed; the full backend suite has a pre-existing schema-contract test failure. These changes must be deployed and the services restarted before they affect a running environment.

### Shared disclosure and assessment — current capabilities

The shared disclosure is the intake for all protection types. The creator indicates a primary protection type; this does not automatically create an assessment. A workflow-specific create link preselects that type. A submitted disclosure can have multiple assessments, each with its own protection mechanism and sign-off.

```mermaid
flowchart TD
  Start([Start]) --> Draft[Creator: prepare disclosure and identify inventors]
  Draft --> Sign[Inventors: sign disclosure]
  Sign --> Check{At least one inventor, all signed and contributions total 100%?}
  Check -- No --> Draft
  Check -- Yes --> Submit[Creator, inventor or administrator: submit disclosure]
  Submit --> Notify[Portal: notify IP managers]
  Notify --> Assess[IP manager: create assessment for a protection mechanism]
  Assess --> Work[Assessors: record assessment information and comments]
  Work --> Send[Submit assessment]
  Send --> Decision{Senior manager or administrator: decision}
  Decision -- Additional information --> Work
  Decision -- Suitable or not recommended --> Review{Final sign-off requirements met?}
  Review -- No --> Work
  Review -- Yes --> End([Assessment signed off])
  Submit -.-> More[Create additional assessments for the same disclosure]
```

Submission checks signatures and contribution totals. Both assessment creation routes require a submitted or under-review disclosure and prevent a second assessment for the same protection type; existing duplicate assessments are not changed. Patent assessment submission and final sign-off require a written prior-art review; PBR requires a written prior-variety review and a saved assessment with a conclusion and four answered protectability questions. Assessments without a protection type cannot be submitted or finally signed off; create a new assessment with the appropriate type. Final sign-off also checks required comment sections. The decision can be suitable, additional information required, or not recommended; recording it does not implement a full correction or filing gateway.

An additional-information decision returns a submitted assessment to the IP manager for revision and resubmission; it is not a final sign-off. The senior decision and comments are kept in the audit history and displayed to assessment managers. Older audit events may not contain the original comments. The system does not yet verify that the requested revision was made before resubmission.

The assessment details page includes the linked disclosure, available signature images, an inline patent prior-art review or PBR assessment and prior-variety review, their comment sections, and assessment submission. Supporting prior-review documents are optional. Later filing actions still use separate pages; the agreed section-review and correction gateways are not yet implemented.

**Known gaps:** populated disclosure editing, section-by-section correction and re-review, renewed signatures after corrections, complete pre-submission checks, and comprehensive backend locking of signed-off assessments are not yet implemented. Some actions remain available through alternative endpoints and some forms still use JSON input.

**Agreed correction rules are not implemented.** Signed disclosures should not be edited until the safeguards are in place: existing changes can leave signatures attached without preserving the signed version. The intended process includes creator or administrator edits, section-specific IP-manager correction requests and re-review, fresh inventor and enabler signatures, and senior-manager reopening of affected sign-offs subject to downstream-record restrictions. See the [complete correction and evidence rules](backend/README.md#planned-disclosure-correction-rules-not-implemented), including the limits on legacy signature evidence.

### Patent — current capabilities

```mermaid
flowchart TD
  Start([Patent assessment]) --> Prior[Save prior-art assessment and supporting document]
  Prior -.-> Strategy[Create patent filing strategy]
  Strategy --> Case[Create provisional case and assign attorney]
  Case --> Filing[Record filing]
  Filing --> Action[Record office action and document]
  Action --> Response[Record response or close action]
  Response -.-> Action
  Response --> Grant{Filed national-phase case with no open office actions?}
  Filing -.-> Grant
  Grant -- Yes --> Granted[Record grant]
  Granted --> Renew[Record renewal; instruct attorney and record payment]
  Renew --> End([Maintenance])
  Case -.-> Child[Create related PCT or national-phase case when eligible]
  Child -.-> Filing
```

This is a capability overview, not an enforced end-to-end sequence. Patent strategy creation and filing do not enforce all intended review and senior-approval gates. Related-case transitions have their own phase and country checks. A grant requires a filed national-phase case without open office actions; renewal creation requires a granted case. Recording a filing or grant in the portal does not itself file an application with an external authority.

### Plant Breeder's Rights — current capabilities

```mermaid
flowchart TD
  Start([PBR assessment]) --> Assessment[Save PBR assessment]
  Assessment --> Strategy[Create PBR strategy]
  Strategy --> Countries[Select protection countries]
  Countries --> Ready{Assessment selection and countries recorded?}
  Ready -- No --> Assessment
  Ready -- Yes --> Close[Close strategy and create requested application]
  Close --> Notify[Notify senior managers and disclosure creator]
  Notify --> Form[Disclosure creator: submit application data]
  Form --> End([Application recorded])
```

The illustrated strategy-close route requires an assessment selection and countries and creates a requested application. Other PBR routes also exist and do not enforce the complete intended approval process. Submitting application data records it in the portal; it does not establish an external filing.

### Intended business processes — not yet enforced

These are high-level targets based on the work discussed so far, not approved executable specifications. Detailed authorities, missing transitions, deadlines and integrations still require business confirmation. See the [backend workflow notes](backend/README.md#intended-workflows--not-yet-enforced) for additional detail.

**Shared review and PBR target**

```mermaid
flowchart TD
  Start([Disclosure submitted]) --> Review[IP manager: review sections and assess]
  Review --> Sections{Sections acceptable?}
  Sections -- Corrections needed --> Correct[Creator: correct sections and collect fresh signatures]
  Correct --> Review
  Sections -- Yes --> Recommend[Complete PBR assessment and recommendation]
  Recommend --> Senior{Senior manager decision}
  Senior -- More information --> Review
  Senior -- Not recommended --> Close([Close case])
  Senior -- Suitable --> Application[Request researcher application]
  Application --> End([Continue application process])
```

**Patent target**

```mermaid
flowchart TD
  Start([Disclosure submitted]) --> Assess[IP manager: assess patentability]
  Assess --> Recommendation{Proceed?}
  Recommendation -- No --> Close([Close case])
  Recommendation -- Yes --> Strategy[Prepare filing strategy]
  Strategy --> Draft[Attorney drafts specification; researcher and IP manager review]
  Draft --> Approval{Senior manager approves filing?}
  Approval -- Revision --> Draft
  Approval -- Approved --> File[Attorney files application]
  File --> Examination{Office action?}
  Examination -- Yes --> Decide{Senior manager decision on response}
  Decide -- Respond --> Respond[Attorney prepares response]
  Respond --> Examination
  Decide -- Abandon --> Close
  Examination -- Granted --> Maintain([Grant and maintenance])
```

### Other workflows and operational services

| Area | Current status |
|---|---|
| Registered Design, Trademark and Copyright | Visible but disabled in the sidebar pending business processes; direct routes and protection-type selections are not comprehensively disabled. |
| Documents | Users can upload and view documents linked to permitted records; access and storage are handled by the backend. |
| Notifications | Portal notifications exist for selected actions, not every gateway. When enabled, submission emails to active IP managers include the disclosure creator's current portal name, email and stored phone number, plus a direct link when configured. A missing phone is shown as “Not available”. Emails are queued; relay authorization and end-to-end delivery require deployment verification. |
| Audit | The log shows recorded events and available details, but does not capture every action, guarantee transactional audit writes, or preserve historical record names. |
| Assignment and acceptance | The disclosure assignments page lets IP managers, senior managers and administrators assign an active IP manager. Only the assigned IP manager can accept; reassignment requires new acceptance. The creator receives a portal notification and, when email is enabled, an email with the manager's recorded name, email and phone if available. Assessment creation is not blocked by this process. |
| Reminders and escalation | New submissions are tracked; older submissions are not backfilled. Unassigned disclosures trigger reminders to IP managers; assigned but unaccepted disclosures trigger reminders to the assigned manager every two business days, with escalation to senior managers after five. Business days are Monday–Friday in South African time, excluding weekends only. Reminders continue until acceptance. Email-delivery retries are separate from acceptance tracking. |
| Inventor invitations | ARC email verification through an invitation and external-inventor approval per assessment are not implemented. ARC inventors can draw their own signatures after login; manual contributors can sign in person during creation. Manual re-signing after correction is not implemented. |

Portal accounts are bound to their validated ARC subject. A login whose email is already associated with a different subject is rejected for administrator investigation rather than automatically taking over the existing account. Confirm the deployed ARC Auth validation response and its subject stability before relying on identity-based invitation matching.

Assignment tracking requires the new `disclosure_assignments` table from the SQL Server schema, a running backend worker and, for emails, an enabled and operational SMTP relay. Existing queued emails may still arrive after an assignment is changed or accepted. See [backend setup and limitations](backend/README.md) before deploying schema changes.

---

## Technology Stack

### Frontend

- Angular 22 and Ionic 8
- TypeScript and RxJS
- Vitest for frontend tests

### Backend

- Node.js 20 or later
- Express 4 and TypeScript
- Zod request and environment validation
- Microsoft SQL Server using `mssql`
- ARC Centralized Authentication Service integration

### Database and document storage

- SQL Server is the application database.
- SQL schema, seed data, and views are under `backend/db/`.
- The default document-storage mode is SQL Server; filesystem storage is configurable.
- SQLite is used only by selected automated tests, not as the application database.

---

## Project Structure

```text
.
├── backend/
│   ├── db/                 # SQL schema, seed data, views, database setup
│   ├── src/
│   │   ├── auth/           # ARC Auth client, token validation, user provisioning
│   │   ├── db/             # SQL Server connection and deployment
│   │   ├── routes/         # API route groups
│   │   └── workflow/       # Workflow state rules
│   └── tests/              # API and SQLite fixture tests
├── frontend/
│   └── src/
│       ├── app/core/       # API, authentication, and feature services
│       ├── app/pages/      # Portal pages
│       ├── app/shared/     # Shared UI components and validators
│       └── environments/   # Development and production API URLs
├── docker-compose.yml      # Optional development deployment
└── README.md
```

---

## Prerequisites

- Node.js 20+ for the backend.
- Node.js 22.22.3+ or 24.15+ for the Angular 22 frontend.
- Microsoft SQL Server 2019+ for the application database.
- Network access from the backend host to SQL Server and ARC Central Auth.
- For IIS hosting: IIS with URL Rewrite and Application Request Routing (ARR).

## Installation

Clone the repository and install dependencies for each project independently:

```powershell
git clone https://github.com/AgriculturalResearchCouncil/arc-ip-portal-reworked.git
Set-Location arc-ip-portal-reworked
Set-Location backend
npm ci
Set-Location ..\frontend
npm ci
```

## Environment Configuration

Backend configuration is read from `backend/.env`. Copy `backend/.env.example` to `.env` and set the environment-specific values. `.env` files are ignored by Git and must not be committed.

```powershell
Set-Location backend
Copy-Item .env.example .env
```

Edit `backend/.env` to provide SQL Server credentials and other environment-specific values. The sample ARC Auth host is `http://ARCGeoServer01.arc.local:3010`; configure the service URL reachable from the backend machine.

| Variable | Purpose |
|---|---|
| `PORT` | Backend listen port; use `3011` for the IIS deployment described here. |
| `API_BASE_PATH` | API prefix, normally `/api`. |
| `CORS_ORIGINS` | Allowed browser origins when requests are cross-origin. |
| `ARC_AUTH_BASE_URL` | ARC Auth service base URL, e.g. `http://ARCGeoServer01.arc.local:3010`. |
| `DB_SERVER`, `DB_PORT` | SQL Server host and port. |
| `DB_NAME`, `DB_USER`, `DB_PASSWORD` | Application database and credentials. |
| `DB_ENCRYPT`, `DB_TRUST_SERVER_CERTIFICATE` | SQL Server TLS connection settings. |
| `DOCUMENT_STORAGE` | `database` or `filesystem`. |
| `DOCUMENT_STORAGE_PATH` | Storage path when filesystem storage is enabled. |

ARC Auth endpoint paths, request timeouts, database pool settings, and upload restrictions are also configurable; see `backend/.env.example` and `backend/src/config.ts`.

The Angular application uses compile-time environment files:

- `frontend/src/environments/environment.ts` is for local development.
- `frontend/src/environments/environment.prod.ts` uses the relative `/api` path for IIS same-origin hosting.

Angular does not load `.env` files into the browser bundle.

## Backend Setup

Run the API from the `backend/` directory. After configuring `backend/.env`, deploy the database schema and seed data, then start the development server:

```powershell
Set-Location backend
npm run db:deploy
npm run dev
```

The development server uses port `3011` when configured with the supplied example environment. `GET http://localhost:3011/health` checks process readiness. For a compiled start, run `npm run build` followed by `npm start`.

The disclosure directory search, ARC inventor signing and per-signer date/place fields require the current schema. Before upgrading an existing database, back it up and review the deployment scripts: `npm run db:migrate` reapplies `schema.sql`, `seed.sql`, and `views.sql` and is not a versioned migration. Deploy it before starting the updated backend. ARC Auth must provide the authenticated `/api/users/search` endpoint. The signed-in user's validated ARC campus is prefilled when available and remains editable. See the backend README for signing behavior and limitations.

## Frontend Setup

Run the frontend from the `frontend/` directory:

```powershell
Set-Location frontend
npm start
```

The app is served at `http://localhost:8100` and uses `http://localhost:3011/api` in the development environment. The frontend authenticates through the backend; the browser does not call ARC Auth directly.

## API Documentation

All API routes use the `/api` prefix. Major route groups are:

| Route group | Purpose |
|---|---|
| `/auth` | Login, token validation/refresh, current user, health |
| `/users` | User lookup, provisioning, profile and role management |
| `/disclosures` | Disclosure records, inventors, signatures, and submission |
| `/assessments` | Assessments, comments, sign-off, PBR and patent review |
| `/pbr` | PBR applications, strategies, and country selection |
| `/patent` | Patent cases, office actions, grants, and renewals |
| `/documents` | Document upload, view, download, and deletion |
| `/notifications` | Recipient notifications and read status |
| `/audit` | Authorized audit-record queries |
| `/countries`, `/protection-mechanisms`, `/dashboard` | Reference data and summaries |

Process readiness is checked with `GET /health`; ARC Auth and database status are checked with `GET /api/auth/health`.

For endpoint details, request/response fields, role requirements, and workflow rules, see [backend/README.md](./backend/README.md).

## Development Workflow

The backend and frontend are independent projects with separate dependencies, builds, and tests. Make changes in the relevant project, run its tests, and build both projects before deployment when both are affected.

```powershell
# Backend checks
Set-Location backend
npm test
npm run test:sqlite
npm run build

# Frontend checks
Set-Location ..\frontend
npm test
npm run build
```

## Testing

Run each command from its project directory:

| Project | Command | Purpose |
|---|---|---|
| Backend | `npm test` | Builds the API and runs Node.js contract and workflow tests |
| Backend | `npm run test:sqlite` | Runs selected relational and disclosure-submission tests using an in-memory SQLite fixture |
| Backend | `npm run build` | TypeScript compile |
| Frontend | `npm test` | Runs Vitest frontend unit tests |
| Frontend | `npm run build` | Creates the production Angular build |

SQLite is only a test fixture; the application uses SQL Server.

## Deployment

### IIS

The frontend is a static Angular application hosted by IIS. The backend is a separate Node.js process or Windows service; IIS reverse-proxies API requests and does not run Express itself.

1. Run `npm run build` in `frontend/`.
2. Deploy the generated files from `frontend/dist/arc-lnr/browser/` to the IIS site directory.
3. Configure IIS URL Rewrite and ARR to proxy `/api` requests to `http://localhost:3011`.
4. Run the backend on port `3011` as a managed Node.js process or Windows service.
5. Configure the backend environment with the deployment's SQL Server and ARC Auth settings.
6. Enable HTTPS for the public portal and use HTTPS for production service endpoints where available.

The production Angular environment uses `/api`, so browsers call the IIS origin and do not need direct access to the backend port. This repository does not include an IIS `web.config` or ARR provisioning script; configure the rewrite/proxy rule in the target IIS environment.

## Docker Compose

`docker-compose.yml` is an optional development convenience that starts SQL Server, the backend, and an nginx-hosted frontend. It is not required for the IIS deployment.

From the repository root:

```powershell
docker compose up --build
```

Set deployment-specific database credentials and `ARC_AUTH_BASE_URL` before using Compose. The bundled SQL Server Developer Edition configuration is for development only.

## Security

- Never commit `.env` files, AD passwords, tokens, or production secrets.
- The frontend sends authentication requests only to the portal backend; the backend communicates with ARC Auth.
- Use HTTPS for production portal traffic and protect the backend's network access.
- Use least-privilege SQL Server credentials and secure filesystem permissions if filesystem document storage is enabled.
- The backend validates request data, authorizes role-protected operations, and audits mutations.

## Troubleshooting

### Common Issues

**Port 3011 is already in use**

```powershell
# Find the process listening on port 3011
netstat -ano | findstr :3011

# Identify the process by PID
Get-Process -Id <PID>
```

Stop or reconfigure the identified process using the appropriate service/process manager; do not terminate an unknown process.

**Database connection failed**

- Confirm SQL Server is running and reachable from the backend host.
- Check `DB_SERVER`, `DB_PORT`, `DB_NAME`, `DB_USER`, and `DB_PASSWORD` in `backend/.env`.
- Verify that the configured database schema has been deployed with `npm run db:deploy`.
- If `sqlcmd` is installed, test a connection using the configured server and credentials:

```powershell
sqlcmd -S <DB_SERVER>,<DB_PORT> -U <DB_USER> -Q "SELECT 1"
```

**ARC Auth connection failed**

- Confirm `ARC_AUTH_BASE_URL` is reachable from the backend server, not just from the user's browser.
- Check DNS, firewall access, and the ARC Auth health endpoint:

```powershell
Invoke-WebRequest http://ARCGeoServer01.arc.local:3010/health
```

Replace the URL with the configured `ARC_AUTH_BASE_URL` when it differs.

**Frontend cannot reach the API**

- For local development, confirm the backend listens on port `3011` and `environment.ts` targets `http://localhost:3011/api`.
- For IIS, confirm the `/api` URL Rewrite/ARR rule targets `http://localhost:3011` and that the backend service is running.
- Inspect the browser's network panel and backend logs for the failing request.

**Backend will not start**

- Check that required values exist in `backend/.env`; invalid configuration is reported at startup.
- Confirm Node.js 20 or later is installed and backend dependencies are installed with `npm ci`.
- If the process specifically fails due to Node.js heap limits, run the compiled server with a larger heap:

```powershell
node --max-old-space-size=4096 dist/server.js
```

### Health Checks

Run these checks from a machine that can reach the relevant service:

```powershell
# Backend process readiness
Invoke-WebRequest http://localhost:3011/health

# ARC Auth and database checks, through the backend
Invoke-WebRequest http://localhost:3011/api/auth/health

# SQL Server connectivity (sqlcmd prompts for the password)
sqlcmd -S <DB_SERVER>,<DB_PORT> -U <DB_USER> -Q "SELECT 1"
```

## Contributing

### Getting Started

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Write and run tests
5. Update documentation
6. Submit a Pull Request

### Code Review Checklist

- [ ] Code follows project style guidelines
- [ ] Tests are passing
- [ ] Documentation is updated
- [ ] Security considerations reviewed
- [ ] Performance impact considered

---

## Contact

### Primary Contacts

| Role | Name | Email |
|------|------|-------|
| Project Manager | Dr Keoagile William Modisakeng | [modisakengkw@arc.agric.za](mailto:modisakengkw@arc.agric.za) |
| Lead Developer | Zibusiso Ncube | [ncubez@arc.agric.za](mailto:ncubez@arc.agric.za) |
| ICT Manager | Matodzi Phaswana | [phaswanam@arc.agric.za](mailto:phaswanam@arc.agric.za) |

### Support

- **Email:** [enquiry@arc.agric.za](mailto:enquiry@arc.agric.za)
- **Phone:** +27 (0)12 427 9700
- **Address:** 1134 Park Street, Hatfield, Pretoria
- **PO Box:** PO Box 8783, Pretoria, 0001

---

## License

**ARC Internal Proprietary Software**

This project is proprietary software owned by the Agricultural Research Council (ARC).

All rights reserved.

For internal ARC use only. Unauthorized distribution, modification, or use outside the ARC organization is strictly prohibited.

---

## Quick Start

```bash
# Clone the reworked repository
git clone https://github.com/AgriculturalResearchCouncil/arc-ip-portal-reworked.git
cd arc-ip-portal-reworked

# Install backend dependencies and configure its environment
cd backend
npm ci
cp .env.example .env
# Edit .env with reachable SQL Server and ARC Auth settings

# Deploy the database schema and start the API
npm run db:deploy
npm run dev
```

In a new terminal, from the repository root:

```bash
cd frontend
npm ci
npm start
```

Open `http://localhost:8100`. The development frontend expects the backend at `http://localhost:3011/api`. Configure the backend `.env` with the database and ARC Auth settings before starting the API.

## Maintainers

| Role | Name |
|------|------|
| Project Owner | Dr Keoagile William Modisakeng |
| Solution Architect & Lead Developer | Zibusiso Ncube |
| Technology Transfer Office | ARC TTO |
| ICT Support | ARC ICT Division |

---

**ARC Intellectual Property Management Portal**

*Protecting, managing, commercialising, and preserving ARC innovations through a secure enterprise platform.*

© Agricultural Research Council (ARC). All Rights Reserved.
