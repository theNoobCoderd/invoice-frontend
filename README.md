# Mobile-first sales book

Angular standalone application with custom CSS. See the root README for database,
authentication, and deployment setup.

`src\app\app.*` contains the shell and browser lifecycle hooks. The `login`,
`sell`, `today`, `menu`, and `admin` folders contain standalone screen
components with their templates and styles. `sales-state.ts` coordinates shared
screen state and workflows, including drafts and unconfirmed saves that must
survive screen changes. `auth.ts` and `sales-api.ts` handle authentication and
API access; `models.ts` contains shared data types and amount calculations.
Shared presentation styles live in `src\styles.css`.

Run `npm ci`, then `npm start`. The dev server proxies `/api` to Spring Boot on
port 8080. Production uses the same-origin bundled application in the root Dockerfile.

Use `npm run build`, `npm test`, and `npm run test:e2e`. Tests need Chrome/Chromium;
`npx playwright install chromium` installs the browser for end-to-end checks.
Set `CHROME_BIN` to a Chromium executable for Karma when Chrome is not installed.
