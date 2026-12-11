const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");

test("SQL schema uses integer identity keys and the specified role values", () => {
  const schema = read("db/schema.sql");
  for (const table of [
    "users", "Roles", "UserRoles", "Campuses", "ProtectionMechanisms", "Jurisdictions", "countries",
    "asset_register", "disclosures", "disclosure_inventors", "assessments", "assessment_comments",
    "pbrs", "pbr_assessments", "pbr_strategies", "pbr_country_selections", "pbr_applications",
    "patent_cases", "patent_case_countries", "patent_office_actions", "patent_grants",
    "patent_renewals", "documents", "notifications", "audit_events"
  ]) {
    assert.match(schema, new RegExp(`CREATE TABLE dbo\\.${table} \\([\\s\\S]*?id INT IDENTITY`, "i"), `${table} should have an INT IDENTITY primary key`);
  }
  for (const role of ["USER", "MANAGER_IP", "IP_OFFICER", "SENIOR_MANAGER", "PATENT_ATTORNEY", "ADMIN"]) assert.ok(schema.includes(`'${role}'`));
  assert.doesNotMatch(schema, /\bid\s+UNIQUEIDENTIFIER\b/i);
  assert.match(schema, /IF COL_LENGTH\('dbo\.users','role'\) IS NOT NULL[\s\S]*?ALTER TABLE dbo\.users DROP COLUMN role/i);
  assert.match(schema, /protectionMechanismId INT NULL/);
  assert.match(schema, /FK_assessments_protection_mechanism[\s\S]*?REFERENCES dbo\.ProtectionMechanisms\(id\)/);
  const views = read("db/views.sql");
  assert.match(views, /CREATE OR ALTER VIEW dbo\.vw_DisclosureSummary/i);
  assert.match(views, /CREATE OR ALTER VIEW dbo\.vw_AssetRegister/i);
  assert.match(views, /LEFT JOIN dbo\.pbr_applications/);
  assert.match(views, /LEFT JOIN dbo\.patent_cases/);
  const seed = read("db/seed.sql");
  for (const lookup of ["dbo.Roles", "dbo.ProtectionMechanisms", "dbo.Campuses", "dbo.countries", "dbo.Jurisdictions"]) assert.ok(seed.includes(lookup));
  assert.match(seed, /'REGISTERED_DESIGN','Registered Design'/);
  assert.match(seed, /'PBR','Plant Breeders Rights'/);
  assert.doesNotMatch(seed, /\('TRADE_SECRET','Trade Secret'/);
});

test("IP officer migration is rerunnable and included in database deployment", () => {
  const migration = read("db/migrations/20261210-ip-officer-assignment.sql");
  assert.match(migration, /IF OBJECT_ID\('dbo\.disclosure_assignment_history','U'\) IS NULL/);
  assert.match(migration, /IF COL_LENGTH\('dbo\.notifications','eventKey'\) IS NULL/);
  assert.match(migration, /UX_notifications_recipient_event/);
  assert.match(read("src/db/deploy.js"), /migrations\/20261210-ip-officer-assignment\.sql/);
});

test("notification archive migration is rerunnable and included in deployment", () => {
  const migration = read("db/migrations/20261210-notification-archive.sql");
  assert.match(migration, /IF COL_LENGTH\('dbo\.notifications','archivedAt'\) IS NULL/);
  assert.match(migration, /IF COL_LENGTH\('dbo\.notifications','restoredAt'\) IS NULL/);
  assert.match(read("src/db/deploy.js"), /migrations\/20261210-notification-archive\.sql/);
});

test("routes include the workflow operations rather than the earlier simplified endpoints", () => {
  const app = read("src/app.js");
  const config = read("src/config.js");
  assert.match(config, /API_BASE_PATH: zod_1\.z\.string\(\)\.default\("\/api"\)/);
  assert.match(config, /CORS_ORIGINS: zod_1\.z\.string\(\)\.default\("http:\/\/localhost:8100"\)/);
  assert.match(config, /ARC_AUTH_TIMEOUT_MS: zod_1\.z\.coerce\.number\(\)\.int\(\)\.positive\(\)\.default\(8000\)/);
  assert.match(config, /ARC_AUTH_VALIDATE_CACHE_TTL_MS: zod_1\.z\.coerce\.number\(\)\.int\(\)\.positive\(\)\.max\(60000\)\.default\(60000\)/);
  for (const path of ["/auth/login", "/auth/validate", "/auth/refresh", "/auth/me", "/health"]) assert.ok(config.includes(`"${path}"`));
  assert.match(app, /app\.use\(config_1\.config\.API_BASE_PATH, api\)/);
  assert.match(app, /api\.use\("\/assessments", pbr_1\.pbrAssessmentRouter\)/);
  assert.match(app, /api\.use\("\/assessments", patents_1\.patentAssessmentRouter\)/);
  assert.match(app, /api\.use\("\/protection-mechanisms", protectionMechanisms_1\.default\)/);
  assert.match(app, /api\.use\("\/patent", patents_1\.default\)/);
  assert.match(app, /windowMs: 15 \* 60_000, limit: 100/);
  const auth = read("src/auth/arcAuthClient.js");
  assert.doesNotMatch(auth, /accessToken|refreshToken|clientSecret|clientId/);
  const routes = {
    "src/routes/disclosures.js": [/router\.put\("\/:id"/, /router\.post\("\/:id\/submit"/, /router\.get\("\/:id\/submit"/, /router\.post\("\/:id\/assessments"/, /router\.get\("\/:id\/assessments"/],
    "src/routes/assessments.js": [/router\.put\("\/:id\/comments\/:window"/, /router\.post\("\/:id\/comments"/, /router\.post\("\/:id\/senior-signoff"/],
    "src/routes/pbr.js": [/assessmentRouter\.put\("\/:id\/pbr"/, /assessmentRouter\.post\("\/:id\/pbr\/strategy"/, /router\.put\("\/strategy\/:strategyId\/countries"/, /router\.get\("\/strategy\/:strategyId\/countries"/, /router\.post\("\/strategy\/:strategyId\/close"/, /router\.post\("\/applications\/:id\/submit-form"/],
    "src/routes/patents.js": [/assessmentRouter\.put\("\/:id\/patent"/, /assessmentRouter\.post\("\/:id\/patent\/strategy"/, /router\.post\("\/strategy\/:strategyId\/cases"/, /router\.post\("\/cases\/:id\/attorney"/, /router\.post\("\/cases\/:id\/review"/, /router\.post\("\/cases\/:id\/office-actions"/, /router\.post\("\/cases\/:id\/grant"/, /router\.post\("\/cases\/:id\/renewals"/, /router\.get\("\/renewals"/, /router\.post\("\/renewals\/:id\/instruct-attorney"/, /router\.post\("\/renewals\/:id\/mark-paid"/],
    "src/routes/users.js": [/router\.patch\("\/:id"/, /router\.post\("\/external-attorney"/, /router\.get\("\/external-attorney"/, /At least one active administrator must remain/, /ISOLATION_LEVEL\.SERIALIZABLE/],
    "src/routes/documents.js": [/router\.post\("\/"/, /router\.get\("\/:id"/, /router\.get\("\/:id\/download"/, /router\.get\("\/:id\/view"/],
    "src/routes/notifications.js": [/router\.patch\("\/:id\/read"/, /req\.query\.unread/]
  };
  for (const [file, patterns] of Object.entries(routes)) {
    const source = read(file);
    for (const pattern of patterns) assert.match(source, pattern, `${file} should contain ${pattern}`);
  }
  const middleware = read("src/auth/middleware.js");
  assert.match(middleware, /req\.user\.roles\.some/);
  assert.doesNotMatch(middleware, /req\.user\.role\b/);
  const userRepository = read("src/auth/userRepository.js");
  assert.match(userRepository, /dbo\.UserRoles/);
  assert.match(userRepository, /first_authenticated_user/);
  assert.doesNotMatch(userRepository, /FIRST_ADMIN/);
  const assessmentRoutes = read("src/routes/assessments.js");
  const disclosureRoutes = read("src/routes/disclosures.js");
  assert.match(assessmentRoutes, /protectionMechanismId: validation_1\.idSchema/);
  assert.match(disclosureRoutes, /protectionMechanismId: validation_1\.idSchema/);
  assert.match(disclosureRoutes, /createAssessments/);
  assert.match(read("src/workflow/createAssessment.js"), /INSERT dbo\.assessments\(disclosureId,assessorId,protectionMechanismId\)/);
  assert.match(read("src/routes/protectionMechanisms.js"), /WHERE isActive=1/);
});

test("Compose uses backend storage, upload, and CORS configuration names", () => {
  const compose = read("../docker-compose.yml");
  assert.match(compose, /NODE_ENV: \$\{NODE_ENV:-development\}/);
  assert.match(compose, /CORS_ORIGINS: \$\{CORS_ORIGINS:-http:\/\/localhost:8100/);
  assert.match(compose, /DOCUMENT_STORAGE: database/);
  assert.match(compose, /DOCUMENT_STORAGE_PATH: \/app\/storage/);
  assert.match(compose, /UPLOAD_MAX_BYTES: 26214400/);
  assert.doesNotMatch(compose, /FILE_STORAGE_MODE|MAX_FILE_MB|ARC_AUTH_REQUIRED/);
});

test("Deployment supports isolated database and designated admin bootstrap", () => {
  const config = read("src/config.js");
  const repository = read("src/auth/userRepository.js");
  const deploy = read("src/db/deploy.js");
  assert.match(config, /BOOTSTRAP_ADMIN_EMAIL: zod_1\.z\.string\(\)\.email\(\)\.default\("ncubez@arc\.agric\.za"\)/);
  assert.match(repository, /user\.email\.trim\(\)\.toLowerCase\(\) === config_1\.config\.BOOTSTRAP_ADMIN_EMAIL/);
  assert.match(deploy, /IF DB_ID\(/);
  assert.match(deploy, /CREATE DATABASE/);
  assert.match(read("db/create_database.sql"), /arc_ip_portal_reworked/);
});
