# ARC-LNR backend

Independent TypeScript/Express API for the ARC-LNR portal. Requires Node.js 20+ and Microsoft SQL Server.

## Run

1. Copy `.env.example` to `.env`; configure ARC Auth and SQL Server.
2. `npm ci`
3. `npm run db:migrate` (fresh database/schema and seed data), then `npm run dev`, or `npm run build && npm start`. `npm run db:seed` reapplies the idempotent country seed.
   For a process-only startup check, `npm run dev` starts the API without making a database connection until a database-backed route is called.
4. `npm test`

The default API prefix is exactly `/api`. `GET /health` checks process readiness; `GET /api/auth/health` checks ARC Auth and SQL Server. The schema is a fresh SQL Server schema using `INT IDENTITY` keys; it is not an in-place migration from the earlier UUID schema.

## ARC Auth integration

ARC Auth URLs are `/auth/login`, `/auth/validate`, `/auth/refresh`, `/auth/me`, and `/health` relative to `ARC_AUTH_BASE_URL`; those paths are defaults and fixed to the stated contract. The sample `.env.example` uses the ARC Auth host from the Postman environment; set it to the service URL reachable from the backend host in other environments. For the IIS deployment, the backend connects to `http://ARCGeoServer01.arc.local:3010`; the browser does not connect directly to ARC Auth. Production deployments must use HTTPS. The backend preserves ARC's `token` and `expiresIn` fields and returns the local authorized user plus `roles` on login and `/me`. The login request JSON is proxied to ARC Auth and never persisted. Protected API requests carry the ARC-issued bearer token; validation requests go to `/auth/validate`. ARC 401 validation errors return HTTP 401 with `AUTH_EXPIRED`; an unreachable/unavailable ARC service returns HTTP 503 with `AUTH_UNAVAILABLE`. Validation cache TTL is bounded by the token's JWT `exp` and `ARC_AUTH_VALIDATE_CACHE_TTL_MS` (maximum 60 seconds). No AD password or bearer token is stored or logged.

Local authorization uses `dbo.Roles` and `dbo.UserRoles` for `USER`, `MANAGER_IP`, `SENIOR_MANAGER`, `PATENT_ATTORNEY`, and `ADMIN`. Validated ARC identities are provisioned with `USER`; under a serializable transaction and application lock, the first authenticated account receives `ADMIN` when no active admin exists. Admins can replace or add/remove a user's roles through `/api/users/:id/roles`; each user/auth response includes the local `roles` array and authorization checks use that array. External attorney login still goes through ARC Auth; local password login is not supported.

Administrators can use **Administration** in the sidebar to search for a user, select their roles and save changes. At least one role per user and one active administrator must remain. Role changes are audited; users may need to refresh their session to see updated navigation.

## Database and files

The isolated reworked database name is `arc_ip_portal_reworked` (do not use the redundant `_db` suffix). For environment separation, use `arc_ip_portal_dev`, `arc_ip_portal_test`, or `arc_ip_portal_prod` instead of overloading one database. `npm run db:deploy` creates the configured database if it does not exist, then reapplies `db/schema.sql`, `db/seed.sql`, and `db/views.sql`. SQL deployment is rerunnable; it is not yet a versioned migration framework. Use a new database name or environment-specific database when separating development, staging, and production.

Automated tests also use an in-memory SQLite fixture (`npm run test:sqlite`). This exercises selected relational constraints and disclosure submission rules only; it is not the application database provider and does not execute the API's SQL Server queries. SQLite test data is temporary and is never migrated to SQL Server. Production and live API integration remain SQL Server-only.

`db/schema.sql`, `db/seed.sql`, and `db/views.sql` create the domain schema including `Roles`, `UserRoles`, `Campuses`, `ProtectionMechanisms`, `Jurisdictions`, `countries`, `asset_register`, and the disclosure, assessment, PBR, patent, document, notification, and audit tables. Patent cases record filing date, priority date, application number, and jurisdiction. `patent_specification_versions` tracks attorney drafts, internal review, researcher review, revisions, approval, and filing; `patent_office_action_decisions` stores each proceed/abandon/acceptance decision and response instructions. Assessments retain their selected protection mechanism. The seed includes Patent, Plant Breeders Rights, Trademark, Copyright, and Registered Design. The `asset_register` links assets to a PBR application or patent case, plus the disclosure, jurisdiction, and protection mechanism. `vw_DisclosureSummary`, `vw_AssetRegister`, and `vw_patent_case_tree` present summary and linked records. All entity keys and foreign keys use SQL Server `INT`; entity primary keys use `IDENTITY`.

Optional synthetic workflow records are clearly tagged `DEMO ONLY` and can be created and removed with `npm run db:seed:demo` and `npm run db:cleanup:demo` after `npm run db:deploy`. For a separate local SQLite database, `npm run db:seed:demo:sqlite` creates the SQLite workflow schema and seeds the sample; `npm run db:cleanup:demo:sqlite` removes those records. The SQLite database path defaults to `db/arc-ip-portal-demo.sqlite` and can be overridden with `SQLITE_DB_PATH`. These scripts do not run during normal deployment.

To add a separate draft sample workflow owned by an existing active SQL Server user, first run `db:seed:demo`, then run `npm run db:seed:demo:user -- user@example.com`. The sample is idempotent per user and uses the synthetic demo account for simulated assessment actions; it does not sign the disclosure for the real user. The standard demo cleanup does not remove this user-owned workflow; remove it separately through an appropriate database cleanup after accounting for any linked records.

`DOCUMENT_STORAGE=database` stores document bytes in SQL Server. `DOCUMENT_STORAGE=filesystem` stores opaque bytes under `DOCUMENT_STORAGE_PATH` and stores a server-generated path in SQL. Uploads are size-limited and checked against MIME signatures. Document-parent foreign keys do not cascade deletes, preventing parent removal from silently deleting document records; delete documents through the API explicitly. Filesystem storage requires a persistent, access-controlled volume and backup/retention policy. Malware scanning is a deployment responsibility.

The general Documents page requires a disclosure, assessment, or patent case before uploading. `GET /api/documents/parents` lists available parents, and `POST /api/documents` requires exactly one of `disclosureId`, `assessmentId`, or `patentCaseId` (the legacy disclosure and assessment field aliases are also accepted). Disclosure creators and linked inventors can select their disclosures; managers and administrators can also select assessments and patent cases, and patent attorneys can select disclosures and patent cases. The server verifies the selected parent on upload. PBR applications are not direct document parents; attach their supporting documents to the associated disclosure or assessment.

The document library uses `GET /api/documents?scope=mine` to list documents linked to disclosures the signed-in user created or is linked to as an inventor, including documents attached to associated assessments and patent cases. This filter applies even to privileged users and does not include unrelated records merely because the user uploaded their documents. The unfiltered endpoint continues to list all documents the user is authorized to access.

One submitted disclosure can have multiple assessments, each with a selected protection mechanism. Managers can view the assessments from the disclosure and start another without duplicating the disclosure. Separate assessments currently require separate sign-off; selecting a type does not imply that its detailed filing workflow has been implemented.

Uploads can include an optional `documentDescription` multipart field (up to 2,000 characters), displayed in the document library and searchable. Existing documents may have no description. Run `npm run db:migrate` before using this feature on an existing SQL Server database; it adds the nullable column if needed.

## API route groups

All routes below are under `/api`; authenticated routes accept `Authorization: Bearer <ARC token>`.

- `/auth`: `POST /login`, `POST /refresh`, `GET /me`, `POST /validate`, `POST /logout`, `GET /health`. Login returns `{token,expiresIn,user,roles}`; `/me` returns `{user,roles}`.
- `/users`: `GET /me`, `GET /` (admin; optional `search`), `GET /:id`, `GET /:id/roles`, `PUT /:id/roles` (`{roles:[...]}` replacement), `POST /:id/roles` (`{role:"..."}` assignment), `DELETE /:id/roles/:role`, `POST /` (admin provisioning), `POST /external-attorney`, `PATCH /:id`.
- `/disclosures`: list/read/create/update; `POST /:id/assessments`; add/remove inventor and external party; `POST /:id/sign`, `POST /:id/attach-description`, `POST /:id/submit`, `POST /:id/status`.
- `/assessments`: list/read/update/submit; `GET /:id/comments` (`windowKey` query optional), `POST /:id/comments` (`windowKey`, `comment`), `PUT /:id/comments/:window`, `POST /:id/senior-signoff`.
- `/assessments`: `PUT /:id/pbr`, `POST /:id/pbr/strategy`, `PUT /:id/patent`, `POST /:id/patent/priorart-doc`, `POST /:id/patent/strategy`.
- `/pbr`: `GET /`, `POST /`, `GET /applications`, `PUT /strategy/:strategyId/countries`, `POST /strategy/:strategyId/close`, `POST /applications/:id/submit-form`.
- `/patent`: `GET /cases`, `GET /cases/:id`, `POST /cases`, `POST /strategy/:strategyId/cases`, child-case creation, update, attorney assignment, review, document and office-action upload/response/close, grant, and `POST /cases/:id/renewals`. Renewals are listed at `GET /renewals`, instructed at `POST /renewals/:id/instruct-attorney`, and marked paid at `POST /renewals/:id/mark-paid`.
- `/countries`, `/protection-mechanisms`, `/dashboard`: country list, active protection mechanism list, and dashboard summaries.
- `/search?q=...&limit=10`: searches accessible disclosures, assessments, patent cases, PBR applications, documents, and people linked to disclosures. Searches include names, account names and email addresses, record titles and numbers, statuses, project details, relevant dates (YYYY-MM-DD), jurisdictions and selected workflow text; matching people also return accessible linked records. Search does not expose a user directory, audit records, signatures or document contents, and respects each record's existing access rules. The result limit is 1–50.
- `/search/graph?q=...`: returns an access-filtered relationship graph for search matches and their related disclosures, contributors, assessments, PBR applications, patents, assets and documents. The graph is capped at 100 nodes and reports when results are truncated.
- `/documents`: list, multipart `POST /` with `file` and exactly one supported parent (`disclosureId`/`disclosureFormId`, `assessmentId`/`assessmentReportId`, or `patentCaseId`), `GET /:id/download`, `GET /:id/view`, `DELETE /:id`.
- `/notifications`: recipient list (supports `unread=true`), admin create, recipient-only `PATCH /:id/read`.
- `/audit`: admin/senior-manager `GET /` (paged) and `GET /:id`.

Resource/user IDs in API paths and JSON are positive integers. Mutation request/response fields are validated with Zod, mutations are role-authorized and audited, and errors use `{ "error": { "code": "...", "message": "..." } }`.

Key request bodies:

- `POST /disclosures`: accepts the invention `title`, project details, `campusName`, `seniorResearchManagerName`, declaration fields (`declarationDate`, `declarationPlace`, `declarationConfirmed`), and a `technicalDetails` object covering prior art, purpose, invention description, examples/diagrams, market/users, further work, disclosure/public use, related development, research support, and relevant agreements. The simpler `abstract`/`description` and legacy `campusId`/`seniorResearchManagerId` fields remain accepted. Add each inventor with `POST /disclosures/:id/inventors` using `fullName`, `contributionPercent`, `signatureBase64`, `signatureContentType: "image/png"`, and optional affiliation/nationality; submit with `POST /disclosures/:id/submit`. Supporting technical-description files can be uploaded after creating the disclosure.
- Add an assessment with `POST /disclosures/:id/assessments` and `{ "protectionMechanismId": 1 }`; the selected mechanism is persisted with the assessment. Add comments with `POST /assessments/:id/comments`: `{ "windowKey": "...", "comment": "..." }`; sign off with `{ "decision": "Suitable|AdditionalInfoRequired|NotRecommended", "comments": "..." }`.
- `PUT /assessments/:id/pbr` accepts PBR review fields (`varietyOverview`, narrative fields, ownership/collaborator/funding statements, `conclusion`, and four boolean protectability answers). Overview and narrative word limits are enforced. `POST /assessments/:id/pbr/strategy` accepts a JSON object; country selection takes `{ "countryIds": [1,2] }`; close requires an assessment and a non-empty country selection.
- Patent assessment and strategy accept JSON objects. Child cases accept `{ "caseType": "PCT|NATIONAL", "applicationNumber?": "...", "countryIds?": [1] }`. Office-action upload is multipart with `file`, `dueDate`, and `description`; response/close body is `{ "response": "..." }`; grant accepts optional grant fields; renewal accepts `{ "year": 1, "paidAt?": "ISO date", "fee?": 0 }`.
- Document multipart metadata fields are `disclosureId`/`disclosureFormId`, `assessmentId`/`assessmentReportId`, or `patentCaseId`; notifications admin create `{ "recipientId": 12, "title": "...", "message": "...", "resourceType?": "...", "resourceId?": 12 }`; admin user update `PATCH /users/:id` accepts `{ "role?": "USER|MANAGER_IP|SENIOR_MANAGER|PATENT_ATTORNEY|ADMIN", "isActive?": true }`.

Disclosure submission requires signed inventor records totaling exactly 100%. PBR assessment uses a nonzero four-bit mask; application creation requires both an assessment and selected countries. Patent cases form parent/child provisional → PCT → national records; only filed parent cases can advance, grant requires national phase and no outstanding office action, and a grant may have at most 20 renewals.
