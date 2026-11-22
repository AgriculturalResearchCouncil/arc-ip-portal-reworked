# Production Deployment Guide - Windows Server 2016

## Architecture

```
┌─────────────────────────────────────────┐
│   Browser                               │
│   http://ARCGeoServer01.arc.local:9000  │
└──────────────────┬──────────────────────┘
                   │
         ┌─────────▼──────────┐
         │   IIS (Port 9000)  │
         │   arc-ip-portal    │
         │   Frontend (Ionic) │
         └─────────┬──────────┘
                   │
         ┌─────────▼─────────────────┐
         │  web.config URL Rewrite   │
         │  /api/* → localhost:8210  │
         └─────────┬─────────────────┘
                   │
         ┌─────────▼──────────────┐
         │  PM2 Process Manager   │
         │  Node.js Backend       │
         │  Port 8210             │
         └────────────────────────┘
```

## Prerequisites

- Windows Server 2016
- Node.js 20+ ([Download](https://nodejs.org/))
- npm 10+
- IIS with URL Rewrite module installed
- SQL Server 2016+ database access
- Git (or manual file transfer)

---

## Step 1: Prepare Backend on Server

### 1.1 Clone or Copy Repository

```powershell
cd "C:\Users\GeoServ\Documents\GitHub"
git clone https://github.com/AgriculturalResearchCouncil/arc-ip-portal-reworked.git
cd arc-ip-portal-reworked
```

### 1.2 Install Backend Dependencies

```powershell
cd backend
npm install
```

### 1.3 Configure Backend .env (Production)

**Edit or create:** `C:\Users\GeoServ\Documents\GitHub\arc-ip-portal-reworked\backend\.env`

```env
NODE_ENV=production
PORT=8210
API_BASE_PATH=/api
CORS_ORIGINS=http://ARCGeoServer01.arc.local:9000,http://arcgeoserver01.arc.local:9000
ARC_AUTH_BASE_URL=http://ARCGeoServer01.arc.local:3010
ARC_AUTH_TIMEOUT_MS=8000
ARC_AUTH_VALIDATE_CACHE_TTL_MS=60000
BOOTSTRAP_ADMIN_EMAIL=ncubez@arc.agric.za
DB_SERVER=155.240.199.3
DB_PORT=1433
DB_NAME=arc_ip_portal_reworked
DB_USER=sa
DB_PASSWORD=<YOUR_DB_PASSWORD>
DB_ENCRYPT=false
DB_TRUST_SERVER_CERTIFICATE=true
UPLOAD_MAX_BYTES=10485760
DOCUMENT_STORAGE=database
DOCUMENT_STORAGE_PATH=./uploads
SMTP_ENABLED=true
PORTAL_BASE_URL=http://ARCGeoServer01.arc.local:9000
SMTP_HOST=arc-agric-za.mail.protection.outlook.com
SMTP_PORT=25
SMTP_SECURE=false
EMAIL_USER=geoserv@arc.agric.za
```

### 1.4 Test Backend Locally

```powershell
cd C:\Users\GeoServ\Documents\GitHub\arc-ip-portal-reworked\backend
npm start

# In another PowerShell window, test health endpoint
Invoke-WebRequest http://127.0.0.1:8210/health -UseBasicParsing
# Should return: {"status":"ok"}
```

### 1.5 Stop Test Server

Press `Ctrl+C` in the backend terminal.

---

## Step 2: Start Backend with PM2

### 2.1 Install PM2 Globally (if not already installed)

```powershell
npm install -g pm2
```

### 2.2 Verify ecosystem.config.cjs

**File:** `C:\Users\GeoServ\Documents\GitHub\arc-ip-portal-reworked\backend\ecosystem.config.cjs`

Should contain:
```javascript
module.exports = {
  apps: [{
    name: 'arc-ip-portal-api',
    script: 'src/server.js',
    env: {
      NODE_ENV: 'production',
      PORT: '8210'
    }
  }]
};
```

### 2.3 Start Backend with PM2

```powershell
cd C:\Users\GeoServ\Documents\GitHub\arc-ip-portal-reworked\backend
pm2 start ecosystem.config.cjs

# Verify status
pm2 list

# View logs
pm2 logs arc-ip-portal-api
```

### 2.4 Enable PM2 Auto-Start on Server Boot

```powershell
pm2 startup
pm2 save
```

This ensures the backend restarts automatically if the server reboots.

---

## Step 3: Prepare Frontend on Local Machine

### 3.1 Verify environment.prod.ts

**File:** `C:\Users\NcubeZ\OneDrive - Agricultural Research Council\Documents\GitHub\arc-ip-portal-reworked\frontend\src\environments\environment.prod.ts`

```typescript
export const environment = {
  production: true,
  backendBaseUrl: '/api',  // Relative path - IIS will proxy to backend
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

✅ **Already correct - no changes needed**

### 3.2 Build Frontend for Production

```bash
cd frontend
npm install
npm run build

# Output: frontend/dist/arc-lnr/browser/
```

---

## Step 4: Deploy Frontend to IIS

### 4.1 Prepare IIS Folder

On the **Windows Server**, create if not exists:
```powershell
New-Item -Path "C:\inetpub\wwwroot\arcipportalfrontend_reworked" -ItemType Directory -Force
```

### 4.2 Copy Frontend Build from Local Machine to Server

**From your local machine:**

```powershell
# Copy the production build to server
$source = "C:\Users\NcubeZ\OneDrive - Agricultural Research Council\Documents\GitHub\arc-ip-portal-reworked\frontend\dist\arc-lnr\browser\*"
$destination = "\\ARCGeoServer01\c$\inetpub\wwwroot\arcipportalfrontend_reworked\"

Copy-Item -Path $source -Destination $destination -Recurse -Force
```

**Or manually:**
1. Build on local machine: `npm run build`
2. Copy `frontend\dist\arc-lnr\browser\*` to server share
3. Paste into `C:\inetpub\wwwroot\arcipportalfrontend_reworked\`

### 4.3 Verify web.config

**File:** `C:\inetpub\wwwroot\arcipportalfrontend_reworked\web.config`

Should contain:
```xml
<?xml version="1.0" encoding="UTF-8"?>
<configuration>
  <system.webServer>
    <rewrite>
      <rules>
        <!-- Static files - do NOT rewrite -->
        <rule name="Static-Files" stopProcessing="true">
          <match url="^(assets/.*|.*\.(css|js|png|jpg|jpeg|gif|ico|svg|woff|woff2|ttf|eot|json|xml|map|webmanifest))$" />
          <action type="None" />
        </rule>
        
        <!-- API Proxy - route /api/* to backend -->
        <rule name="API-Proxy" stopProcessing="true">
          <match url="^api/(.*)" />
          <action type="Rewrite" url="http://127.0.0.1:8210/api/{R:1}" />
        </rule>
        
        <!-- Angular SPA Routes - rewrite to index.html for navigation -->
        <rule name="Angular-SPA" stopProcessing="true">
          <match url="^(.*)$" />
          <conditions logicalGrouping="MatchAll">
            <add input="{REQUEST_FILENAME}" matchType="IsFile" negate="true" />
            <add input="{REQUEST_FILENAME}" matchType="IsDirectory" negate="true" />
            <add input="{URL}" pattern="^/api/" negate="true" />
          </conditions>
          <action type="Rewrite" url="/index.html" />
        </rule>
      </rules>
    </rewrite>
    
    <staticContent>
      <clientCache cacheControlMode="UseMaxAge" cacheControlMaxAge="365.00:00:00" />
      <remove fileExtension=".json" />
      <mimeMap fileExtension=".json" mimeType="application/json" />
      <remove fileExtension=".webmanifest" />
      <mimeMap fileExtension=".webmanifest" mimeType="application/manifest+json" />
      <remove fileExtension=".woff" />
      <mimeMap fileExtension=".woff" mimeType="font/woff" />
      <remove fileExtension=".woff2" />
      <mimeMap fileExtension=".woff2" mimeType="font/woff2" />
    </staticContent>
  </system.webServer>
</configuration>
```

### 4.4 Configure IIS Site

On **Windows Server**, open **IIS Manager**:

1. Right-click **Sites** → **Add Website**
2. **Site name:** `arc-ip-portal`
3. **Physical path:** `C:\inetpub\wwwroot\arcipportalfrontend_reworked`
4. **Binding:**
   - Type: `http`
   - IP: `All Unassigned`
   - Port: `9000`
   - Host name: (leave blank)
5. Click **OK**
6. Right-click site → **Manage Application** → **Stop** (if running)
7. Right-click → **Start**

### 4.5 Restart IIS

```powershell
iisreset /restart
```

---

## Step 5: Test the Deployment

### 5.1 Test Backend Health

```powershell
Invoke-WebRequest http://127.0.0.1:8210/health -UseBasicParsing
# Expected: {"status":"ok"}
```

### 5.2 Test Frontend Access

```powershell
Invoke-WebRequest http://ARCGeoServer01.arc.local:9000 -UseBasicParsing
# Expected: HTTP 200 with HTML content
```

### 5.3 Test in Browser

1. Open browser on client machine
2. Go to `http://ARCGeoServer01.arc.local:9000`
3. You should see the **ARC IP Portal login page**

### 5.4 Test Login

1. Enter your ARC network credentials
2. Click **Sign in**
3. If redirected to dashboard: ✅ **Deployment successful!**
4. If error: Check PM2 logs: `pm2 logs arc-ip-portal-api`

---

## Step 6: Updates and Maintenance

### Updating Frontend

```bash
# On local machine
cd frontend
npm run build

# Copy to server (via network share or scp)
# Then restart IIS
iisreset /restart
```

### Updating Backend

```powershell
# On server
cd C:\Users\GeoServ\Documents\GitHub\arc-ip-portal-reworked\backend
git pull
npm install
pm2 restart arc-ip-portal-api

# Check logs
pm2 logs arc-ip-portal-api
```

### Viewing Logs

```powershell
# Real-time logs
pm2 logs arc-ip-portal-api

# View specific number of lines
pm2 logs arc-ip-portal-api --lines 100

# Stop watching logs
# Press Ctrl+C
```

---

## Troubleshooting

### Backend not starting
```powershell
# Check port 8210 is not in use
netstat -ano -p tcp | findstr :8210

# Check PM2 status
pm2 status

# View detailed logs
pm2 logs arc-ip-portal-api --lines 50
```

### Frontend not loading
```powershell
# Check IIS site is running
iis manager → Sites → arc-ip-portal (should show "Started")

# Check web.config syntax
# Try accessing: http://ARCGeoServer01.arc.local:9000/index.html

# Check browser console (F12) for errors
```

### API calls failing (503 error)
```powershell
# Ensure backend is running
pm2 list

# Test backend directly
Invoke-WebRequest http://127.0.0.1:8210/health -UseBasicParsing

# Check CORS_ORIGINS in backend .env includes frontend URL
```

### CORS errors
1. Backend `.env` CORS_ORIGINS should include:
   ```
   CORS_ORIGINS=http://ARCGeoServer01.arc.local:9000,http://arcgeoserver01.arc.local:9000
   ```
2. Restart backend: `pm2 restart arc-ip-portal-api`

---

## Configuration Summary

### Backend (.env)
- **PORT:** 8210
- **NODE_ENV:** production
- **CORS_ORIGINS:** Includes frontend URL (port 9000)
- **DB credentials:** SQL Server production database
- **Auth URL:** Points to ARC Auth service

### Frontend (environment.prod.ts)
- **backendBaseUrl:** '/api' (relative path - IIS proxies to backend)
- **production:** true

### IIS (web.config)
- **Static files:** Served directly (not rewritten)
- **API calls:** Proxied to `http://127.0.0.1:8210/api/`
- **SPA routes:** Rewritten to index.html for Angular routing

---

## Quick Reference

### Common Commands

```powershell
# Backend status
pm2 status

# Start backend
pm2 start ecosystem.config.cjs

# Stop backend
pm2 stop arc-ip-portal-api

# Restart backend
pm2 restart arc-ip-portal-api

# View logs
pm2 logs arc-ip-portal-api

# Restart IIS
iisreset /restart

# Access frontend
http://ARCGeoServer01.arc.local:9000

# Access backend health
http://127.0.0.1:8210/health
```

---

**Deployment Complete!** 🎉

Your ARC IP Portal is now running on Windows Server 2016 with:
- ✅ Frontend on IIS (port 9000)
- ✅ Backend on Node.js via PM2 (port 8210)
- ✅ API proxying configured
- ✅ Auto-restart on server reboot
