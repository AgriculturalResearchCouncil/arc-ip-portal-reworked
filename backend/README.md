# ARC-LNR backend

Independent JavaScript/Express API for the ARC-LNR portal. Requires Node.js 20+ and Microsoft SQL Server.

## Run

1. Copy `.env.example` to `.env`; configure ARC Auth and SQL Server.
2. `npm ci`
3. For a fresh database, review the SQL deployment scripts and run `npm run db:migrate`, then `npm run dev` or `npm start`. Back up existing databases and review changes before deploying. `npm run db:seed` reapplies the idempotent country seed.
   For a process-only startup check, `npm run dev` starts the API without making a database connection until a database-backed route is called.
4. `npm test`

The default API prefix is exactly `/api`. `GET /health` checks process readiness; `GET /api/auth/health` checks ARC Auth and SQL Server. The schema is a fresh SQL Server schema using `INT IDENTITY` keys; it is not an in-place migration from the earlier UUID schema.

## ARC Auth integration

ARC Auth URLs are `/auth/login`, `/auth/validate`, `/auth/refresh`, `/auth/me`, and `/health` relative to `ARC_AUTH_BASE_URL`; those paths are defaults and fixed to the stated contract. The sample `.env.example` uses the ARC Auth host from the Postman environment; set it to the service URL reachable from the backend host in other environments. For the IIS deployment, the backend connects to `http://ARCGeoServer01.arc.local:3010`; the browser does not connect directly to ARC Auth. Production deployments must use HTTPS. The backend preserves ARC's `token` and `expiresIn` fields and returns the local authorized user plus `roles` on login and `/me`. The login request JSON is proxied to ARC Auth and never persisted. Protected API requests carry the ARC-issued bearer token; validation requests go to `/auth/validate`. ARC 401 validation errors return HTTP 401 with `AUTH_EXPIRED`; an unreachable/unavailable ARC service returns HTTP 503 with `AUTH_UNAVAILABLE`. Validation cache TTL is bounded by the token's JWT `exp` and `ARC_AUTH_VALIDATE_CACHE_TTL_MS` (maximum 60 seconds). No AD password or bearer token is stored or logged.

Local authorization uses `dbo.Roles` and `dbo.UserRoles` for `USER`, `MANAGER_IP`, `IP_OFFICER`, `SENIOR_MANAGER`, `PATENT_ATTORNEY`, `ADMIN`, and `SUPER_ADMIN`. Validated ARC identities are provisioned with `USER`; under a serializable transaction and application lock, the first authenticated account receives `ADMIN` when no active admin exists. Existing accounts are bound to their ARC subject: an email match with a different subject is rejected, not automatically reassigned. An administrator must investigate such identity conflicts before access is restored. `/api/auth/me` returns the identity established by token validation, not a separately provisioned `/auth/me` response. Admins can replace or add/remove a user's roles through `/api/users/:id/roles`; each user/auth response includes the local `roles` array and authorization checks use that array. External attorney login still goes through ARC Auth; local password login is not supported.

Administrators can use **Administration** in the sidebar to search for a user, select their roles and save changes, or deactivate and reactivate accounts. Administrators cannot deactivate their own accounts, and another active administrator must remain when deactivating an administrator. At least one role per user and one active administrator must remain. Changes are audited; users may need to refresh their session to see updated navigation.

`SUPER_ADMIN` has the existing `ADMIN` permissions and is always assigned together with `ADMIN`. Only super administrators can grant or remove `SUPER_ADMIN` or deactivate a super administrator, and at least one active super administrator must remain once one exists. Existing administrators retain their other role-management and account-reactivation permissions. Users may need to sign in again to update their navigation.

To establish the initial super administrator, back up and review the intended database, deploy the schema and seed, and ensure the active `ncubez@arc.agric.za` account has signed in. Then an authorized database operator must run [the one-time assignment script](db/migrations/20261214-assign-initial-super-admin.sql) against that database. It assigns both roles and records an audit event; it fails if the account is missing or the assignment was already applied. It is not run automatically by `db:migrate`. Verify the account identity before running it; sign in again after assignment. This does not restore deleted database records.

Directory suggestions use authenticated `GET /api/users/directory/search?search=...`, proxied to ARC Auth's `/api/users/search`. The deployed ARC Auth version must support this endpoint and return `username`, `name`, and `truncated` in its search response. The portal forwards the user's ARC bearer token; directory searches require 2–100 characters. Failures are shown to the user rather than treated as empty results.

On disclosure creation, a selected ARC inventor is stored as an unsigned draft entry. The backend verifies the username and name through the directory. The creator may draw their own signature during creation after selecting their own ARC account; it is recorded through the authenticated signing endpoint after the draft and contributors are saved. Once another inventor logs in, the matching ARC username is linked to their portal account, so the disclosure appears in their list. On the draft disclosure, they select their own entry and provide a drawn signature; the backend checks the selected entry against the authenticated user and ARC username. Manual contributors without ARC accounts can still sign in person during creation. All entries must be signed before submission. There is no automatic invitation notification. ARC usernames are the identity key supplied by the current service; renaming or reassigning one can break or misassociate pending invitations. An immutable directory identifier is not available in the current contract.

The disclosure context displays available PNG or JPEG signature images alongside their recorded status, date and place. Image access is limited to the disclosure creator, linked inventors, IP managers, senior managers and administrators; a patent-attorney role alone does not grant image access. Missing or unsupported legacy images are reported as unavailable. Displaying an image does not prove which version was signed or replace the outstanding signature-evidence safeguards.

The project campus is prefilled from the signed-in user's validated ARC `campus` claim when available; the field remains editable and is blank when the service supplies no campus or reports `unknown`. Directory search does not supply other inventors' campus or company, so those fields remain manual. The nationality dropdown stores an ISO 3166-1 alpha-2 code; older free-text nationality values remain unchanged. Each in-person or ARC inventor can record a separate signature date and place; these are optional for compatibility, distinct from the server-recorded signing timestamp and the shared declaration fields. One detailed IP description can be selected during draft creation and is uploaded after the draft and contributors are saved; additional PDF, Word, PNG or JPEG files can be attached to the saved draft. If a related-record or upload request fails, a partial draft may remain and the creator must check the disclosure list before retrying.

Inventors and enablers can record an ID/passport number. External parties can record a company, ID/passport number, nationality and contribution. These identity and nationality fields are optional for compatibility. Inventor and external-party contributions share one 100% total, with at most two decimal places. External parties remain unsigned in this workflow; inventor signatures are still required. ID/passport numbers are stored as plaintext and shown to users who can access the disclosure, so apply appropriate access and retention controls.

Deploy `dbo.disclosure_inventors.arcUsername`, `idPassport`, `signatureDate` and `signaturePlace`, and `dbo.disclosure_external_parties.idPassport`, `nationality` and `contribution` using `npm run db:migrate` before starting this backend. Existing ID/passport and external nationality values remain empty, and existing external parties receive a 0% contribution. Existing inventor entries are not converted to directory-linked entries and do not acquire a signature date or place. The legacy `POST /disclosures/:id/sign` remains available for legacy user-linked entries only. These identity checks do not implement the outstanding correction/signature-invalidation workflow described below; do not rely on them as a complete electronic-signature or document-integrity control.

## Database and files

The isolated reworked database name is `arc_ip_portal_reworked` (do not use the redundant `_db` suffix). For environment separation, use `arc_ip_portal_dev`, `arc_ip_portal_test`, or `arc_ip_portal_prod` instead of overloading one database. `npm run db:deploy` creates the configured database if it does not exist, then reapplies `db/schema.sql`, `db/seed.sql`, and `db/views.sql`. SQL deployment is rerunnable; it is not yet a versioned migration framework. Use a new database name or environment-specific database when separating development, staging, and production.

### Legacy IP asset import

On 21 November 2026, the supplied SQL Server backup was loaded into the isolated `arc_ip_legacy_import_20261121_0259` database without executing its database-level commands. Its 31 populated tables were reconciled against 5,019 insert statements. The `ip_records` table contained 922 records: 430 PBR, 247 licence, 138 trademark, 102 patent, two disclosure, two trade secret and one design.

The approved one-time [asset import](db/migrations/20261121-import-legacy-ip-assets.sql) copied all 922 `ip_records` rows, including their original GUIDs and fields, into `dbo.legacy_ip_assets` in `arc_ip_portal_reworked`. It verified the staged data fingerprint before and after the copy. The two existing `dbo.asset_register` rows were removed and retained in `dbo.legacy_asset_replacement_archive`; users and roles were not modified. `dbo.legacy_asset_import` records the source database, file and asset fingerprints, counts and import time. The migration is deliberately guarded against repeat execution and must not be rerun as a normal schema deployment.

The read-only **Legacy IP assets** page and `GET /api/legacy-assets` and `GET /api/legacy-assets/:id` endpoints are restricted to `MANAGER_IP`, `IP_OFFICER`, `SENIOR_MANAGER`, `ADMIN` and `SUPER_ADMIN`. The list supports pagination and literal text search across title, type and status. The previous system's reference fields remain preserved in the database but are not displayed. Original IDs are shown as source identifiers, not verified account or disclosure links. The endpoints require `dbo.legacy_ip_assets`, which was created by the one-time import in the destination database.

These records do **not** appear in the existing native asset or filing screens or global search and do not have fabricated disclosure, owner or filing links. Related legacy data remains in the isolated import database and has not been migrated into the reworked workflows. Relationship mapping and full migration of the other record types remain to be implemented. Restrict access to both databases and plan retention for the staging copy and replacement archive; the archive of two rows is not a full database backup.

To verify the imported records through the read-only API against the configured `arc_ip_portal_reworked` database, run from the backend directory in PowerShell:

```powershell
$env:RUN_LEGACY_ASSET_LIVE_READ_TEST='1'
node --test tests\legacy-assets-live-sql-server.test.cjs
Remove-Item Env:\RUN_LEGACY_ASSET_LIVE_READ_TEST
```

Automated tests also use an in-memory SQLite fixture (`npm run test:sqlite`). This exercises selected relational constraints and disclosure submission rules only; it is not the application database provider and does not execute the API's SQL Server queries. SQLite test data is temporary and is never migrated to SQL Server. Production and live API integration remain SQL Server-only.

New disclosures record the creator's requested primary protection type separately from assessments. Starting from a protection workflow preselects that workflow's type and locks the selection on the form. An IP manager can still create assessments for other types after submission. Existing disclosures have no requested type; no automatic assessment is created. Run `npm run db:migrate` before using this feature on an existing SQL Server database.

The audit log is available to administrators and senior managers. It shows recorded actions in pages, including the actor, available supported action details and current name of the associated record. Where the associated record is a disclosure or can be linked to one through an assessment, patent, PBR record or existing document, it also shows the disclosure name and reference. Disclosure, patent case and administrative user updates record which fields were submitted; this does not establish that their values changed, and does not store previous values. Older events may not have these details. Record names and disclosure relationships are looked up at viewing time, not historical snapshots; deleted or unavailable records may only show a reference. It shows recorded audit events, not necessarily every action in the system; audit writes are not guaranteed to be atomic with the associated changes.

### Disclosure assignment and acceptance

The `disclosure_assignments` table must be deployed before using the updated disclosure submission route. The deployment scripts are not versioned migrations; review and back up existing data before running them. Only new submissions (including later resubmissions) enter assignment tracking; existing submitted disclosures are not automatically backfilled.

IP managers, senior managers and administrators can use **Disclosure assignments** to assign or reassign an active IP manager. Only that manager can accept. Acceptance is tracked independently and does not block assessment creation. A reassignment clears acceptance and starts a new reminder cycle. Submission, assignment and acceptance enqueue their associated portal notifications and, if enabled, email outbox entries in the same database transaction. Submission and assignment emails include the creator's current portal name, email and phone; acceptance notifies the creator with the manager's contact as recorded at acceptance. Missing phone numbers are shown as “Not available”.

Phone numbers are synchronized from `user.phone` in the ARC Auth login response when `user.email` matches the validated identity and the ARC subject matches the local account. Contact consistency is checked before local provisioning. A missing phone clears the stored number; accounts have no number until they next log in. An absent, malformed or mismatched login contact fails sign-in rather than associating contact data with another identity. Deploy the nullable `dbo.users.phone` column before starting this backend. Actual ARC Auth response compatibility and email delivery must be verified in the target environment.

The backend worker reminds all active IP managers about unassigned submissions, or the assigned manager about an unaccepted assignment, every two business days. It escalates once to active senior managers after five business days in each assignment cycle and continues reminders until acceptance. Days are Monday–Friday in South African time; public holidays are not excluded. If the backend is stopped, overdue work is processed after restart. A manager who loses the role or becomes inactive needs reassignment. Portal notifications are stored even when SMTP is disabled; email jobs are created only while SMTP is enabled. Delivery and mailbox receipt require separate verification, and queued emails may arrive after acceptance or reassignment.

`db/schema.sql`, `db/seed.sql`, and `db/views.sql` create the domain schema including `Roles`, `UserRoles`, `Campuses`, `ProtectionMechanisms`, `Jurisdictions`, `countries`, `asset_register`, and the disclosure, assessment, PBR, patent, document, notification, and audit tables. Patent cases record filing date, priority date, application number, and jurisdiction. `patent_specification_versions` tracks attorney drafts, internal review, researcher review, revisions, approval, and filing; `patent_office_action_decisions` stores each proceed/abandon/acceptance decision and response instructions. Assessments retain their selected protection mechanism. The seed includes Patent, Plant Breeders Rights, Trademark, Copyright, and Registered Design. The `asset_register` links assets to a PBR application or patent case, plus the disclosure, jurisdiction, and protection mechanism. `vw_DisclosureSummary`, `vw_AssetRegister`, and `vw_patent_case_tree` present summary and linked records. All entity keys and foreign keys use SQL Server `INT`; entity primary keys use `IDENTITY`.

Optional synthetic workflow records are clearly tagged `DEMO ONLY` and can be created and removed with `npm run db:seed:demo` and `npm run db:cleanup:demo` after `npm run db:deploy`. For a separate local SQLite database, `npm run db:seed:demo:sqlite` creates the SQLite workflow schema and seeds the sample; `npm run db:cleanup:demo:sqlite` removes those records. The SQLite database path defaults to `db/arc-ip-portal-demo.sqlite` and can be overridden with `SQLITE_DB_PATH`. These scripts do not run during normal deployment.

To add a separate draft sample workflow owned by an existing active SQL Server user, first run `db:seed:demo`, then run `npm run db:seed:demo:user -- user@example.com`. The sample is idempotent per user and uses the synthetic demo account for simulated assessment actions; it does not sign the disclosure for the real user. The standard demo cleanup does not remove this user-owned workflow; remove it separately through an appropriate database cleanup after accounting for any linked records.

`DOCUMENT_STORAGE=database` stores document bytes in SQL Server. `DOCUMENT_STORAGE=filesystem` stores opaque bytes under `DOCUMENT_STORAGE_PATH` and stores a server-generated path in SQL. Uploads are size-limited and checked against MIME signatures. Document-parent foreign keys do not cascade deletes, preventing parent removal from silently deleting document records; delete documents through the API explicitly. Filesystem storage requires a persistent, access-controlled volume and backup/retention policy. Malware scanning is a deployment responsibility.

The `MANAGER_IP`, `IP_OFFICER`, `SENIOR_MANAGER`, `ADMIN` and `SUPER_ADMIN` roles can list, view and download documents across all records. The general Documents page requires a disclosure, assessment, or patent case before uploading. `GET /api/documents/parents` lists available parents, and `POST /api/documents` requires exactly one of `disclosureId`, `assessmentId`, or `patentCaseId` (the legacy disclosure and assessment field aliases are also accepted). Disclosure creators and linked inventors can select their disclosures; managers and administrators can also select assessments and patent cases, and patent attorneys can select disclosures and patent cases. The server verifies the selected parent on upload. PBR applications are not direct document parents; attach their supporting documents to the associated disclosure or assessment.

The document library uses `GET /api/documents?scope=mine` to list documents linked to disclosures the signed-in user created or is linked to as an inventor, including documents attached to associated assessments and patent cases. This filter applies even to privileged users and does not include unrelated records merely because the user uploaded their documents. The unfiltered endpoint continues to list all documents the user is authorized to access. The browser preview supports PDFs; other document types can be downloaded.

### Notification inbox and archive

The notifications page shows up to 20 active updates. Older updates appear automatically in the paged archive, and users can manually archive or restore their own notifications. Restoring an update moves it into the latest 20; another older update may move into the archive. Archiving does not mark an update read, and the bell count includes unread updates in both views. No notifications are deleted.

Deploy the targeted [notification archive migration](db/migrations/20261210-notification-archive.sql) to the intended SQL Server database before deploying this UI and API. Review the target and backup first. The legacy unscoped notification list remains available for existing API clients; the portal uses the bounded scoped API.

## Notification email relay

Portal notifications are always stored in the database. Email is opt-in: run `npm run db:migrate`, then configure `SMTP_ENABLED=true`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `EMAIL_USER`, and `PORTAL_BASE_URL` in the backend environment and restart the API. The provided ARC relay settings are in `.env.example`; `EMAIL_USER` is the From address, and no SMTP password or login is configured. With port 25 and `SMTP_SECURE=false`, the connection does not force STARTTLS; Nodemailer can use STARTTLS if the relay advertises it. Confirm the relay's transport policy with ARC mail administrators before requiring encryption. They must authorize the backend host's public IP or connector and the sender; SMTP connectivity alone does not establish relay permission.

When enabled, newly created notifications are queued in `dbo.notification_email_outbox`; existing notifications are not backfilled. The worker retries failures with bounded backoff (up to ten attempts) and logs failures without SMTP credentials or relay response text. When available, the failure log and `lastError` include the SMTP command and numeric response and enhanced status codes; these help mail administrators diagnose envelope rejections. Administrators should monitor `PENDING`, expired `SENDING`, and `FAILED` rows and handle failed deliveries; `SENT` means accepted by the relay, not delivered to an inbox. A crash after relay acceptance may cause a duplicate retry. Set `PORTAL_BASE_URL` to the browser-accessible portal origin to include portal links. The worker checks the recipient's active IP-manager role before sending creator contact details. Email text does not include disclosure contents. Disabling email does not queue notifications for later delivery. Delivery retries are separate from the assignment and acceptance reminder process described above.

### IP officer assignment

The `IP_OFFICER` role is seeded by `npm run db:migrate` and can be assigned by an administrator in **Administration > User roles**. `AUTO_DISCLOSURE_ASSIGNMENT_ENABLED` defaults to `true`. To preserve the existing manager approval gate, an eligible officer is selected after the assigned IP Manager accepts the disclosure. Selection uses active workload divided by capacity, then longest time since the last automatic assignment, then stable user ID. Workload defaults to one per active disclosure because the current disclosure model does not record complexity. Capacity defaults to one; administrators can configure availability, capacity, and an optional maximum active workload through `PUT /api/users/:id/ip-officer-settings`.

IP Managers can manually assign or reassign an officer from the disclosure assignment page. Changes are recorded in assignment history and notify the new officer, the previous officer when applicable, and IP Managers. The history panel also shows manager assignments and acceptances recorded in the audit log; older actions without audit events cannot be reconstructed, and names reflect current user records. Assignment notifications use stable event keys to prevent duplicate database notifications and email outbox jobs. The API also provides `GET /api/assignments/:id/history` for authorized managers.

The worker claims jobs using explicit read-committed isolation, including when a pooled SQL connection was previously used for a serializable transaction. After updating the worker, restart the API so the fix takes effect. Pending jobs become eligible for processing again; relay acceptance and mailbox delivery still require separate verification.

One submitted or under-review disclosure can have multiple assessments, each with a different selected protection mechanism. Both creation routes prevent a second assessment for the same disclosure and type; existing duplicates are not changed. Managers can view the assessments from the disclosure and start another without duplicating the disclosure. Separate assessments currently require separate sign-off; selecting a type does not imply that its detailed filing workflow has been implemented.

The shared ARC IP Disclosure Form is the intake for all protection types; the Patent and PBR workflow pages link back to it. Assessment records identify their selected protection mechanism and link to the available route-specific assessment screens. Existing PBR application records are separate workflow records, not a second disclosure or an official filing form. Patent and PBR processing remains incomplete; the workflow overview distinguishes available pages from the full proposed business process.

Disclosure details and the assessment, PBR assessment, and patent prior-art screens show the stored disclosure form as read-only context. The main assessment page includes a written patent prior-art review and PBR assessment with a prior-variety review, alongside their comments. The patent review preserves other existing JSON fields; supporting documents are optional. The separate legacy assessment routes remain available. A complete single-page workflow, the populated disclosure edit form and signature safeguards are not yet implemented. Assessment submission does not yet enforce all role-specific completion requirements; do not rely on the current transitions as complete workflow gates. Automatic overdue warnings and escalation beyond the disclosure assignment and acceptance process are not implemented.

Assessment screens use readable comment-section headings, display the current submission state and identify missing comments for the current page. Other sections may also require comments before sign-off. Assessment submission has a dedicated button, and patent office-action uploads use labelled due-date and description fields. Several other actions still use generic JSON request entry and need dedicated forms.

Disclosure assessment lists and assessment screens label each assessment as complete when its status is `SIGNED_OFF`, and otherwise as not complete. This refers to the assessment only, not subsequent filing or renewal. The patent prior-art and PBR assessment forms show saved data read-only after sign-off; their corresponding save routes reject signed-off changes. This is not yet a comprehensive backend lock, since some existing assessment and document endpoints can still modify related data.

### Planned unified assessment and downstream form (not implemented)

- Use one form per protection type, linked to the same disclosure. Display the complete disclosure, contributors, signatures and supporting documents together with the assessment and later strategy, application or patent-case work.
- The IP manager reviews each disclosure section, records an explicit Yes or No and a comment. All sections must be Yes before advancing; a No requires correction and re-review. This completeness gate must not force a positive protectability recommendation: a negative assessment remains possible.
- A written patent prior-art review for Patent and a written review of relevant prior varieties or developments for PBR are required for submission and final sign-off; supporting documents are optional. PBR additionally requires a saved conclusion and four explicit protectability answers. A negative recommendation remains possible. Prior-variety review is recorded in the `PBR_PRIOR_VARIETY` assessment comment window. Legacy assessments without a protection mechanism require a new assessment for the appropriate type. Previously signed-off records are not changed retroactively.
- Keep the form role-scoped: managers see the full assessment, creators see their disclosure and authorized application actions, and attorneys see their authorized patent work. Do not expand access to identity information, signature images or internal comments merely because stages share a page.
- Enforce required review, evidence, decisions and downstream gateways on the server across alternate routes and concurrent requests. Existing submission, filing and correction endpoints do not yet meet this requirement; later stages and some assessment actions still require separate pages.

### Planned disclosure correction rules (not implemented)

**These are agreed requirements, not current safeguards.** Do not edit signed disclosures relying on the existing API to preserve signature evidence or invalidate signatures. The existing generic edit form is limited, and alternate contributor, document, signing and status endpoints can bypass the intended controls. No correction-workflow migration or deployment is provided yet.

- The disclosure creator or an administrator may edit a draft. An actual change to signed content invalidates all current inventor and enabler signatures; an unchanged save must not invalidate them.
- For a submitted disclosure, the IP manager requests corrections to specific sections and records the reasons. Only the creator or an administrator makes the requested corrections. The IP manager reviews the corrected sections again; a changed section's approvals are invalidated across all affected assessments.
- Before resubmission, all inventors and enablers must sign the corrected version again. ARC inventors sign using their own verified ARC accounts; contributors without accounts sign in person with creator or administrator assistance. External parties remain unsigned in the current workflow; their contribution shares and those of inventors and enablers together must total 100%.
- Preserve invalidated signature images, signing details, the signed disclosure version and an audit event. For new signatures, capture the version being signed, including its supporting attachments, at signing time. Existing signatures lack a signed-version snapshot: archive the available current record and signatures as an **unverified legacy snapshot**, not proof of the original signed content. Protect identity and signature evidence with appropriate access, backup and retention controls.
- If any affected assessment is signed off, block the correction until a senior manager formally reopens each affected signed-off assessment. Reopening must preserve the prior decision, sign-off details and an audit event with the reason; the assessment must be reviewed and signed off again.
- Block reopening if a related PBR strategy or application, or a patent strategy or case, exists. The PBR record created solely to hold the PBR assessment does not by itself block reopening. Reopening must not silently change downstream records.
- Enforce these rules atomically on the server across all relevant disclosure, contributor, signature, attachment, assessment and status routes, including alternate endpoints and concurrent operations. An assessment must not proceed to sign-off while required correction, renewed signing or re-review is outstanding.

Existing external-party contribution values migrated to 0% because no earlier value was stored; this is not evidence that the actual contribution was zero.

The rerunnable SQL Server schema includes `disclosure_section_reviews` and `disclosure_section_review_events` as storage for the planned section review and its history. They are not yet wired to routes, do not enforce the correction workflow, and are not a complete gateway schema. Deploying them alone does not change application behaviour.

As checked on 21 November 2026, both review tables exist in the shared database, but no new correction-workflow migration has been applied. No full backup appeared in SQL Server backup history at that check; an external backup was not verified. Complete and test the evidence, correction and gateway changes before applying their targeted migration. Deploying the current source changes also requires rebuilding and restarting the relevant services.

### Intended workflows — not yet enforced

These are BPMN-style Mermaid flowcharts, not executable BPMN 2.0 models. They describe the agreed target, **not the current implementation**. Do not rely on the current system to enforce these gateways: assessment submission, PBR application creation, patent strategy, filing and office-action decisions still have bypasses or missing transitions. Gateway authorities below were confirmed for this implementation; additional integration and business rules remain to be verified.

```mermaid
flowchart TD
  D[Researcher: shared disclosure] --> S[Submit signed disclosure]
  S --> M[IP Manager: section review and assessment]
  M --> R{Sections approved?}
  R -- Corrections --> C[Creator: correct requested sections and collect fresh signatures]
  C --> M
  R -- Approved --> E{PBR eligibility}
  E -- Suitable --> K[Select countries and complete report]
  E -- Additional data --> M
  E -- Not recommended --> V[Senior Manager: review recommendation]
  K --> V
  V -- Suitable --> A[Notify researcher: complete application]
  V -- More information --> M
  V -- Not recommended --> X[Close case]
```

```mermaid
flowchart TD
  D[Shared disclosure] --> P[IP Manager: prior-art and patentability assessment]
  P --> Q{Patentability recommendation}
  Q -- Proceed --> S[Prepare filing strategy]
  Q -- Do not proceed --> X[Close case]
  S --> T[Attorney prepares specification; researcher and IP Manager review]
  T --> U{Senior Manager: approve specification and authorise filing?}
  U -- Revision required --> T
  U -- Approved --> F[Attorney files application]
  F --> O[Office action]
  O --> I[IP Manager recommends response or abandonment]
  I --> J{Senior Manager decision}
  J -- Respond --> A[Attorney prepares response]
  A --> N{Further examination}
  N -- Further action --> O
  N -- Granted --> G[Grant and maintenance]
  J -- Abandon --> X
```

### Intended gateway configuration

```mermaid
flowchart LR
  G[Gateway] --> O[Decision options and allowed transitions]
  G --> R[Responsible role and assigned user]
  G --> C[Required fields, documents and comments]
  G --> H[Timestamped decision and audit history]
  G --> N[Portal notification and email outbox]
  R --> F[Assigned recipient; otherwise active users in role]
  N --> L[Action and authenticated record link]
```

The diagram above is a target configuration, not a workflow engine currently in the database. Existing notification delivery is not transactional with every workflow transition; recipients and actions for all gateways have not yet been wired. Automatic overdue reminders beyond disclosure assignment and acceptance remain deferred.

Uploads can include an optional `documentDescription` multipart field (up to 2,000 characters), displayed in the document library and searchable. Existing documents may have no description. Run `npm run db:migrate` before using this feature on an existing SQL Server database; it adds the nullable column if needed.

## API route groups

All routes below are under `/api`; authenticated routes accept `Authorization: Bearer <ARC token>`.

- `/auth`: `POST /login`, `POST /refresh`, `GET /me`, `POST /validate`, `POST /logout`, `GET /health`. Login returns `{token,expiresIn,user,roles}`; `/me` returns `{user,roles}`.
- `/users`: `GET /me`, authenticated `GET /directory/search?search=...`, `GET /` (admin; optional `search`), `GET /:id`, `GET /:id/roles`, `PUT /:id/roles` (`{roles:[...]}` replacement), `POST /:id/roles` (`{role:"..."}` assignment), `DELETE /:id/roles/:role`, `POST /` (admin provisioning), `POST /external-attorney`, `PATCH /:id`.
- `/disclosures`: list/read/create/update; `POST /:id/assessments`; add/remove inventor and external party; `GET /:id/inventors/:inventorId/signature`, `POST /:id/inventors/:inventorId/sign`, legacy `POST /:id/sign`, `POST /:id/attach-description`, `POST /:id/submit`, `POST /:id/status`.
- `/assessments`: list/read/update/submit; `GET /:id/comments` (`windowKey` query optional), `POST /:id/comments` (`windowKey`, `comment`), `PUT /:id/comments/:window`, `POST /:id/senior-signoff`.
- `/assessments`: `GET /:id/pbr`, `PUT /:id/pbr`, `POST /:id/pbr/strategy`, `PUT /:id/patent`, `PATCH /:id/patent/prior-art`, `POST /:id/patent/priorart-doc`, `POST /:id/patent/strategy`.
- `/pbr`: `GET /`, `POST /`, `GET /applications`, `PUT /strategy/:strategyId/countries`, `POST /strategy/:strategyId/close`, `POST /applications/:id/submit-form`.
- `/patent`: `GET /cases`, `GET /cases/:id`, `POST /cases`, `POST /strategy/:strategyId/cases`, child-case creation, update, attorney assignment, review, document and office-action upload/response/close, grant, and `POST /cases/:id/renewals`. Renewals are listed at `GET /renewals`, instructed at `POST /renewals/:id/instruct-attorney`, and marked paid at `POST /renewals/:id/mark-paid`.
- `/countries`, `/protection-mechanisms`, `/dashboard`: country list, active protection mechanism list, and dashboard summaries.
- `/search?q=...&limit=10`: searches accessible disclosures, assessments, patent cases, PBR applications, documents, and people linked to disclosures. Searches include names, account names and email addresses, record titles and numbers, statuses, project details, relevant dates (YYYY-MM-DD), jurisdictions and selected workflow text; matching people also return accessible linked records. Search does not expose a user directory, audit records, signatures or document contents, and respects each record's existing access rules. The result limit is 1–50.
- `/search/graph?q=...`: returns an access-filtered relationship graph for search matches and their related disclosures, contributors, assessments, PBR applications, patents, assets and documents. The graph is capped at 100 nodes and reports when results are truncated.
- `/documents`: list, multipart `POST /` with `file` and exactly one supported parent (`disclosureId`/`disclosureFormId`, `assessmentId`/`assessmentReportId`, or `patentCaseId`), `GET /:id/download`, `GET /:id/view`, `DELETE /:id`.
- `/notifications`: legacy recipient list (supports `unread=true`); `GET /?scope=active|archive&page=1` returns up to 20 items with page and `hasMore`; `GET /unread-count` includes unread archived updates. Admin create and recipient-only `PATCH /:id/read`, `/:id/archive`, and `/:id/restore` are also available.
- `/audit`: admin/senior-manager `GET /` (paged) and `GET /:id`.

Resource/user IDs in API paths and JSON are positive integers. Mutation request/response fields are validated with Zod, mutations are role-authorized and audited, and errors use `{ "error": { "code": "...", "message": "..." } }`.

Key request bodies:

- `POST /disclosures`: accepts the invention `title`, project details, `campusName`, `seniorResearchManagerName`, declaration fields (`declarationDate`, `declarationPlace`, `declarationConfirmed`), and a `technicalDetails` object covering prior art, purpose, invention description, examples/diagrams, market/users, further work, disclosure/public use, related development, research support, and relevant agreements. The simpler `abstract`/`description` and legacy `campusId`/`seniorResearchManagerId` fields remain accepted. Add each inventor with `POST /disclosures/:id/inventors` using `fullName`, `contributionPercent`, and optional `idPassport`, affiliation and nationality. Supply `arcUsername` for an unsigned ARC inventor, or `signatureBase64`, `signatureContentType: "image/png"` and optional `signatureDate` (YYYY-MM-DD) and `signaturePlace` for an in-person manual contributor. Add external parties with `POST /disclosures/:id/external-parties` using `fullName` and optional `company`, `capacity`, `idPassport`, `nationality` and `contributionPercent` (default 0). ARC inventors sign using `POST /disclosures/:id/inventors/:inventorId/sign` with the PNG fields, optional signature date and place, and their own bearer token. Submit with `POST /disclosures/:id/submit`. Supporting technical-description files can be uploaded after creating the disclosure.
- Add an assessment with `POST /disclosures/:id/assessments` and `{ "protectionMechanismId": 1 }`; the selected mechanism is persisted with the assessment. Add comments with `POST /assessments/:id/comments`: `{ "windowKey": "...", "comment": "..." }`; sign off with `{ "decision": "Suitable|AdditionalInfoRequired|NotRecommended", "comments": "..." }`.
- `PUT /assessments/:id/pbr` accepts PBR review fields (`varietyOverview`, narrative fields, ownership/collaborator/funding statements, `conclusion`, and four boolean protectability answers). Overview and narrative word limits are enforced. `POST /assessments/:id/pbr/strategy` accepts a JSON object; country selection takes `{ "countryIds": [1,2] }`; close requires an assessment and a non-empty country selection.
- Patent assessment and strategy accept JSON objects. The inline written review uses `PATCH /assessments/:id/patent/prior-art` with `{ "review": "..." }` and preserves other stored prior-art fields. Child cases accept `{ "caseType": "PCT|NATIONAL", "applicationNumber?": "...", "countryIds?": [1] }`. Office-action upload is multipart with `file`, `dueDate`, and `description`; response/close body is `{ "response": "..." }`; grant accepts optional grant fields; renewal accepts `{ "year": 1, "paidAt?": "ISO date", "fee?": 0 }`.
- PBR assessments require explicit boolean values for `isClarity`, `isUniformity`, `isStability` and `isNovelty`. Record prior-variety findings with `POST /assessments/:id/comments` using window key `PBR_PRIOR_VARIETY`. Both assessment submission routes and final senior sign-off check the written review; final sign-off requires the other existing assessment comments as well. Patent office-action summary comments are not required for assessment sign-off.
- Senior decision `AdditionalInfoRequired` returns a submitted assessment to `IN_PROGRESS` without final sign-off and notifies IP managers. The decision and its comments are retained as an audit event; `GET /assessments/:id/decisions` exposes this history to assessment managers. Historical sign-off audit events may not contain their original comments. Actual revision before resubmission is not yet enforced. Patent strategy is intended to follow IP-manager assessment rather than require senior assessment sign-off; its complete gateway is not yet enforced.
- Document multipart metadata fields are `disclosureId`/`disclosureFormId`, `assessmentId`/`assessmentReportId`, or `patentCaseId`; notifications admin create `{ "recipientId": 12, "title": "...", "message": "...", "resourceType?": "...", "resourceId?": 12 }`; admin user update `PATCH /users/:id` accepts `{ "role?": "USER|MANAGER_IP|SENIOR_MANAGER|PATENT_ATTORNEY|ADMIN", "isActive?": true }`.

Disclosure submission requires all inventor records to be signed and inventor plus external-party contributions to total exactly 100%. A PBR assessment can record a negative conclusion even when no protectability flags are selected; the existing application-readiness check requires a nonzero four-bit mask and selected countries. Patent cases form parent/child provisional → PCT → national records; only filed parent cases can advance, grant requires national phase and no outstanding office action, and a grant may have at most 20 renewals.
