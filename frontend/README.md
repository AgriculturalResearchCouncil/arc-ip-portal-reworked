# ARC-LNR IP Management frontend

Ionic + Angular single-page application. It runs independently from `backend/`
and communicates with it only over HTTP.

## Run locally

1. Install Node.js 22.22.3+ or 24.15+ (required by Angular 22).
2. Run `npm install` in this directory.
3. Check `src/environments/environment.ts` for the backend URL
   (`http://localhost:3011/api` by default).
4. Run `npm start`; the app is available at `http://localhost:8100`.
5. Run `npm run build` for a production build.
6. Run `npm test` for the frontend unit tests.

Authentication is proxied through the backend. The browser never connects
directly to ARC Centralized Authentication and keeps its bearer token in
`sessionStorage`. For IIS deployment, rebuild with `npm run build` and commit
the updated `dist/arc-lnr/browser/` files and `dist/arc-lnr/3rdpartylicenses.txt`
alongside frontend source changes. The server can then pull the repository and
copy the browser directory to IIS without building there. The default production
configuration uses the same-origin `/api` URL. Configure IIS URL Rewrite with ARR to proxy `/api` to
the backend listening on `http://localhost:3011`. Run the backend separately
as a Node.js process or Windows service; IIS reverse-proxies requests to it.
The development environment's `localhost:3011` URL is for local `ionic serve`
use, not for browsers on other machines.

`src/environments/environment.ts` and `environment.prod.ts` are the compile-time
backend URL configuration. `.env.example` documents the local value; Angular
does not load that file into the browser bundle automatically.
