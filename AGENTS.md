## General

- Only make code changes when asked.
- Follow YAGNI. Prefer simple, one-line solutions where readable.
- Avoid speculative edge cases and unnecessary abstractions.
- Use pnpm.

## Reviews

- Assume automated checks pass.
- Prioritize reproducible issues with meaningful user impact.
- Suggest the smallest practical fix.

## UI

- Keep the interface minimalist.
- Verify UI changes at phone width with touch, in light and dark mode.
- After chart or export changes, visually inspect the chart,
  narrow embed and exported PNG.

## Testing

- Browser tests may require permission to run outside the sandbox.
- Playwright rebuilds `dist/` and uses port 4179. Isolate builds and
  ports when reviewing in parallel or while a preview is running.
