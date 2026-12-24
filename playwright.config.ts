import { defineConfig } from '@playwright/test'

const baseURL = 'http://127.0.0.1:4179'

export default defineConfig({
  testDir: 'tests/e2e',
  use: { baseURL, trace: 'retain-on-failure' },
  webServer: {
    command:
      'pnpm build && pnpm preview --host 127.0.0.1 --port 4179 --strictPort',
    url: baseURL,
  },
})
