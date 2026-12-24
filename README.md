<img src="assets/logo.svg" width="64" height="64" alt="">

# npm downloads

## Development

Use Node.js 22.14+ and pnpm 10.33.0.

```sh
pnpm install
pnpm dev
```

Run `pnpm check`, `pnpm lint` and `pnpm format:check` to validate changes.
Use `pnpm build` followed by `pnpm preview` to inspect the production build.

## Tests

Run `pnpm test` for the Vitest unit tests. For end-to-end tests, install
Chromium once and run Playwright.

```sh
pnpm exec playwright install --only-shell chromium
pnpm test:e2e
```

Playwright builds the app and runs it locally on `127.0.0.1:4179`.
Both suites use simulated npm responses so results are repeatable.
