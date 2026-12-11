# Quick Start - Production Deployment Checklist

## ✅ Pre-Deployment (Local Machine)

- [ ] Update `frontend/src/environments/environment.prod.ts` (verify backendBaseUrl: '/api')
- [ ] Run `npm run build` in frontend folder
- [ ] Commit and push the source and updated `frontend/dist/arc-lnr/` build to GitHub

## ✅ Backend Setup (Windows Server)

```powershell
# 1. Clone repository
cd C:\Users\GeoServ\Documents\GitHub
git clone https://github.com/AgriculturalResearchCouncil/arc-ip-portal-reworked.git
cd arc-ip-portal-reworked\backend

# 2. Install dependencies
npm install

# 3. Configure .env
# Edit: C:\Users\GeoServ\Documents\GitHub\arc-ip-portal-reworked\backend\.env
# Set: PORT=8210, DB credentials, CORS_ORIGINS with frontend URL

# 4. Test locally
npm start
# In another window:
Invoke-WebRequest http://127.0.0.1:8210/health -UseBasicParsing

# 5. Start with PM2
pm2 start ecosystem.config.cjs
pm2 save
pm2 startup
```

## ✅ Frontend Setup (Windows Server)

```powershell
# 1. Create IIS folder
New-Item -Path "C:\inetpub\wwwroot\arcipportalfrontend_reworked" -ItemType Directory -Force

# 2. Copy the committed production build from the server's repository
Copy-Item -Path "C:\Users\GeoServ\Documents\GitHub\arc-ip-portal-reworked\frontend\dist\arc-lnr\browser\*" `
  -Destination "C:\inetpub\wwwroot\arcipportalfrontend_reworked" -Recurse -Force

# 3. Verify web.config exists (should be included in build)
# File: C:\inetpub\wwwroot\arcipportalfrontend_reworked\web.config
# Should proxy /api/* to http://127.0.0.1:8210/api/

# 4. Create IIS Site (IIS Manager)
# - Site name: arc-ip-portal
# - Physical path: C:\inetpub\wwwroot\arcipportalfrontend_reworked
# - Binding: http, port 9000

# 5. Restart IIS
iisreset /restart
```

## ✅ Verification

```powershell
# Backend running?
pm2 status

# Backend accessible?
Invoke-WebRequest http://127.0.0.1:8210/health -UseBasicParsing

# Frontend accessible?
Invoke-WebRequest http://ARCGeoServer01.arc.local:9000 -UseBasicParsing

# In browser:
# http://ARCGeoServer01.arc.local:9000
# Should show login page
```

## 📝 Key Files

| File | Location | Purpose |
|------|----------|---------|
| `.env` | `backend/.env` | Backend configuration (PORT, DB, CORS) |
| `environment.prod.ts` | `frontend/src/environments/` | Frontend API endpoint |
| `web.config` | `C:\inetpub\wwwroot\arcipportalfrontend_reworked\` | IIS URL rewrite rules |
| `ecosystem.config.cjs` | `backend/ecosystem.config.cjs` | PM2 configuration |

## 🔧 Common Issues

**Backend won't start**
```powershell
pm2 logs arc-ip-portal-api
# Check: PORT not in use, .env correct, DB accessible
```

**API returns 503**
```powershell
pm2 restart arc-ip-portal-api
# Verify CORS_ORIGINS in .env includes frontend URL
```

**Frontend shows blank page**
```powershell
iisreset /restart
# Check browser F12 console for errors
# Verify web.config exists and is correct
```

## 🚀 Update Workflow

**Update Frontend**
```powershell
# After pulling the updated repository on the server:
Copy-Item -Path "C:\Users\GeoServ\Documents\GitHub\arc-ip-portal-reworked\frontend\dist\arc-lnr\browser\*" `
  -Destination "C:\inetpub\wwwroot\arcipportalfrontend_reworked" -Recurse -Force
# Restart IIS if configuration changed.
```

**Update Backend**
```powershell
# Server:
cd C:\Users\GeoServ\Documents\GitHub\arc-ip-portal-reworked\backend
git pull
npm install
pm2 restart arc-ip-portal-api
```

---

📖 **Full guide:** See [DEPLOYMENT-WINDOWS-SERVER.md](./DEPLOYMENT-WINDOWS-SERVER.md)
