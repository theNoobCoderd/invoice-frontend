# Mobile-first sales book

Angular standalone application with custom CSS. See the root README for database,
authentication, and deployment setup.

Run `npm ci`, then `npm start`. The dev server proxies `/api` to Spring Boot on
port 8080. Production uses the same-origin bundled application in the root Dockerfile.

Use `npm run build`, `npm test`, and `npm run test:e2e`. Tests need Chrome/Chromium;
`npx playwright install chromium` installs the browser for end-to-end checks.
Set `CHROME_BIN` to a Chromium executable for Karma when Chrome is not installed.
