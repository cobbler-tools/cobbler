---
paths:
  - "apps/**/app/**/*.tsx"
  - "apps/**/app/**/*.ts"
---
# Next.js App Router conventions

- Pages are server components by default. Add `"use client"` only to components that need hooks or browser APIs.
- Anything passed to a client component is public. Never pass secrets.
- The browser never calls a model API directly. Use a route handler in `app/api/<name>/route.ts` that reads the key on the server.
- Treat model and API responses as untrusted: validate their shape before rendering.
