# Windows, IIS and PM2 Deployment

This procedure deploys the portal on `ARCGeoServer01` as:

- Browser URL: `http://ARCGeoServer01.arc.local`
- IIS frontend: `C:\inetpub\wwwroot\arc-ip-portal`
- Backend process: PM2, port `8200`
- API through IIS: `http://ARCGeoServer01.arc.local/api`
- SQL Server: `155.240.199.3:1433`
- ARC Auth: `http://ARCGeoServer01.arc.local:3010`

The backend listens on network interfaces, not just loopback. Restrict inbound port 8200 with the Windows firewall; allow HTTP port 80 only to the intended local network.

## 1. Install server prerequisites

On `ARCGeoServer01`, install:

- Node.js 20 LTS or newer
- Git for Windows
- IIS with the **Application Development Features** and **Static Content** role services
- IIS URL Rewrite 2.1
- IIS Application Request Routing 3.0
- PM2

Open **CMD** for Git and Node.js commands, and open **IIS Manager** for IIS configuration.

Install PM2:

```cmd
npm install --global pm2
npm install --global pm2-windows-startup
pm2-startup install
```

Verify:

```cmd
node --version
npm --version
git --version
pm2 --version
```

## 2. Clone the repository

Run CMD as `GeoServ`.

```cmd
cd /d C:\Users\GeoServ\Documents\GitHub
git clone https://github.com/AgriculturalResearchCouncil/arc-ip-portal-reworked.git
cd arc-ip-portal-reworked
git pull
```

For later updates:

```cmd
cd /d C:\Users\GeoServ\Documents\GitHub\arc-ip-portal-reworked
git pull
```

## 3. Configure the backend

```cmd
cd /d C:\Users\GeoServ\Documents\GitHub\arc-ip-portal-reworked\backend
npm ci --omit=dev
copy .env.example .env
notepad .env
```

Use these deployment values:

```dotenv
NODE_ENV=production
PORT=8200
API_BASE_PATH=/api
CORS_ORIGINS=http://ARCGeoServer01.arc.local,http://arcgeoserver01.arc.local
ARC_AUTH_BASE_URL=http://ARCGeoServer01.arc.local:3010
DB_SERVER=155.240.199.3
DB_PORT=1433
DB_NAME=arc_ip_portal_reworked
DB_ENCRYPT=false
DB_TRUST_SERVER_CERTIFICATE=true
DOCUMENT_STORAGE=database
PORTAL_BASE_URL=http://ARCGeoServer01.arc.local
```

Keep `DB_USER`, `DB_PASSWORD`, `BOOTSTRAP_ADMIN_EMAIL`, and SMTP values appropriate for the server. Do not commit or share the `.env` file.

The JavaScript backend needs no build. Database deployment modifies the database and can run a legacy alignment migration. Back up the database and review its current state and the scripts before deciding whether to run `npm run db:migrate`; do not run it automatically.

## 4. Start the backend with PM2

From the backend directory:

```cmd
cd /d C:\Users\GeoServ\Documents\GitHub\arc-ip-portal-reworked\backend
npm run pm2:start
```

Useful commands:

```cmd
pm2 status
pm2 logs arc-ip-portal-api
pm2 restart arc-ip-portal-api
pm2 stop arc-ip-portal-api
```

Verify locally:

```cmd
curl http://127.0.0.1:8200/health
curl http://127.0.0.1:8200/api/auth/health
```

The first response must contain `"status":"ok"`. The authentication health endpoint may report service status, but it must not return HTTP 404.

After confirming the API is online, run `pm2 save`.

## 5. Get the frontend build

The production frontend build is committed to the repository. Pull the latest
changes on the server; a server-side Node.js frontend build is not required.
When changing frontend code, run `npm run build` locally and commit the updated
`frontend\dist\arc-lnr\browser\` and `frontend\dist\arc-lnr\3rdpartylicenses.txt`
along with the source changes.

```cmd
cd /d C:\Users\GeoServ\Documents\GitHub\arc-ip-portal-reworked
git pull
```

The production build is created at:

```text
frontend\dist\arc-lnr\browser\
```

The build copies `web.config` to the browser output directory.

## 6. Deploy to IIS

Create the IIS application directory:

```cmd
mkdir C:\inetpub\wwwroot\arc-ip-portal
```

Copy the complete browser output:

```cmd
xcopy /E /I /Y C:\Users\GeoServ\Documents\GitHub\arc-ip-portal-reworked\frontend\dist\arc-lnr\browser\* C:\inetpub\wwwroot\arc-ip-portal\
```

Confirm these files exist:

```text
C:\inetpub\wwwroot\arc-ip-portal\index.html
C:\inetpub\wwwroot\arc-ip-portal\web.config
```

In IIS Manager:

1. Expand the server and open **Sites**.
2. Create or select the **ARC IP Portal** site.
3. Set the physical path to `C:\inetpub\wwwroot\arc-ip-portal`.
4. Set binding type to `http`, port `80`, and host name `ARCGeoServer01.arc.local`.
5. Start or restart the site.

If this is a new IIS application under the default site instead of a separate site, create an application with alias `arc-ip-portal` and update the DNS/binding accordingly.

## 7. Enable ARR reverse proxy

In IIS Manager:

1. Select the server node, not the site.
2. Open **Application Request Routing Cache**.
3. Select **Server Proxy Settings**.
4. Enable **Enable proxy**.
5. Apply the setting.

The copied `web.config` contains the proxy rule:

```xml
<rule name="API Proxy" stopProcessing="true">
  <match url="^api/(.*)" />
  <action type="Rewrite" url="http://127.0.0.1:8200/api/{R:1}" />
</rule>
```

It also rewrites Angular routes to `index.html`.

## 8. Configure local network name resolution

On the server and local-network clients, `ARCGeoServer01.arc.local` must resolve to the server. Add it to DNS or, for testing, to each client's `hosts` file:

```text
<server-IP-address> ARCGeoServer01.arc.local
```

For the server itself, DNS or `C:\Windows\System32\drivers\etc\hosts` should also contain the name.

Open Windows Firewall for inbound TCP port 80 only on the local-network profile. Do not expose port `8200` publicly.

## 9. Verify the deployment

From the server:

```cmd
curl http://127.0.0.1:8200/health
curl http://ARCGeoServer01.arc.local/api/auth/health
curl http://ARCGeoServer01.arc.local/
```

From a local-network client:

```text
http://ARCGeoServer01.arc.local/
```

Verify in the browser:

- The Angular page loads.
- `/api/auth/health` does not return IIS `404`.
- Login succeeds through the local ARC Auth service.
- The IP Asset Register is visible only to IP managers, IP officers, senior managers, administrators and super administrators.

## 10. Update a running deployment

Backend:

```cmd
cd /d C:\Users\GeoServ\Documents\GitHub\arc-ip-portal-reworked
git pull
cd backend
npm ci --omit=dev
pm2 restart arc-ip-portal-api
```

Review database changes and backups separately before running any migration. Verify the API is healthy before running `pm2 save`.

Frontend:

```cmd
cd /d C:\Users\GeoServ\Documents\GitHub\arc-ip-portal-reworked\frontend
xcopy /E /I /Y dist\arc-lnr\browser\* C:\inetpub\wwwroot\arc-ip-portal\
```

The `git pull` in the backend update step also updates the frontend build.

Restart IIS if `web.config` or IIS application settings changed:

```cmd
iisreset
```

## Troubleshooting

### `502 - Bad Gateway`

- Confirm PM2: `pm2 status`
- Confirm port: `curl http://127.0.0.1:8200/health`
- Confirm ARR server proxy is enabled
- Confirm `web.config` proxies to port `8200`

### `404` for `/api`

- Confirm `/api` proxy is in the IIS `web.config`
- Confirm ARR URL Rewrite is installed
- Confirm the backend `API_BASE_PATH=/api`

### Angular route opens `404`

- Confirm `web.config` is deployed in the IIS physical path
- Confirm the Angular rewrite rule has no conditions that block `index.html`

### Login or role lookup fails

- Confirm `ARC_AUTH_BASE_URL` is reachable from the server
- Confirm `CORS_ORIGINS` contains the IIS origin without a trailing slash
- Confirm the ARC Auth and SQL Server firewall paths are reachable

### PM2 process exits

```cmd
pm2 logs arc-ip-portal-api --lines 200
```

Fix the `.env` or database connectivity issue, rebuild, then restart PM2.
