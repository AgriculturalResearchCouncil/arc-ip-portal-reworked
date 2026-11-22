# Local Development Setup

## Prerequisites

- Node.js 20+ ([Download](https://nodejs.org/))
- npm 10+
- SQL Server connection to `155.240.199.3:1433` database `arc_ip_portal_reworked`
- ARC Auth service running (or mock it locally)

## Backend Setup

### 1. Install Dependencies

```bash
cd backend
npm install
```

### 2. Configure Environment

Create or verify `.env` file in `backend/` with local settings:

```env
NODE_ENV=development
PORT=3011
API_BASE_PATH=/api
CORS_ORIGINS=http://localhost:4200,http://localhost:8100,http://localhost:8101
ARC_AUTH_BASE_URL=http://localhost:3010
ARC_AUTH_TIMEOUT_MS=8000
ARC_AUTH_VALIDATE_CACHE_TTL_MS=60000
BOOTSTRAP_ADMIN_EMAIL=ncubez@arc.agric.za
DB_SERVER=155.240.199.3
DB_PORT=1433
DB_NAME=arc_ip_portal_reworked
DB_USER=sa
DB_PASSWORD=<your-password>
DB_ENCRYPT=false
DB_TRUST_SERVER_CERTIFICATE=true
UPLOAD_MAX_BYTES=10485760
DOCUMENT_STORAGE=database
DOCUMENT_STORAGE_PATH=./uploads
SMTP_ENABLED=false
PORTAL_BASE_URL=http://localhost:4200
SMTP_HOST=arc-agric-za.mail.protection.outlook.com
SMTP_PORT=25
SMTP_SECURE=false
EMAIL_USER=geoserv@arc.agric.za
```

### 3. Run Backend

```bash
npm start
```

Backend will start on `http://localhost:3011`

**Health check:**
```bash
curl http://localhost:3011/health
# Expected: {"status":"ok"}
```

## Frontend Setup

### 1. Install Dependencies

```bash
cd frontend
npm install
```

### 2. Configure Environment

Frontend uses `src/environments/environment.ts` for development:

```typescript
export const environment = {
  production: false,
  backendBaseUrl: 'http://localhost:3011/api',  // ← Backend on port 3011
  ui: {
    dateFormat: 'DD/MM/YYYY',
    timeFormat: 'HH:mm',
    dateTimeFormat: 'DD/MM/YYYY HH:mm',
    currencySymbol: 'R',
    currencyCode: 'ZAR',
    locale: 'en-ZA',
    timezone: 'Africa/Johannesburg',
    pageSize: 25,
    pageSizeOptions: [10, 25, 50, 100]
  }
};
```

### 3. Run Frontend Dev Server

```bash
npm start
# or
ng serve
```

Frontend will start on `http://localhost:4200`

**Browser:** Open `http://localhost:4200`

## Testing

### Backend Tests

```bash
cd backend
npm test
```

### Frontend Tests

```bash
cd frontend
npm test
```

## Production Build

### Backend

No build step needed—runs JavaScript directly:
```bash
npm start
```

### Frontend

```bash
cd frontend
npm run build
```

Output: `frontend/dist/arc-lnr/browser/`

## Troubleshooting

### "Cannot find module" errors
```bash
# Delete node_modules and reinstall
rm -r node_modules package-lock.json
npm install
```

### Database connection fails
- Verify `DB_SERVER`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` in `.env`
- Check firewall/network access to `155.240.199.3:1433`

### Frontend cannot reach backend
- Ensure backend is running on `localhost:3011`
- Check `environment.ts` has `backendBaseUrl: 'http://localhost:3011/api'`
- Check browser Network tab for CORS errors

### CORS errors
Verify `CORS_ORIGINS` in backend `.env` includes `http://localhost:4200`

## Deployment

See [DEPLOYMENT-WINDOWS-IIS.md](./DEPLOYMENT-WINDOWS-IIS.md) for server deployment instructions.
