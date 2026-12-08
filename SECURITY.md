# Security

Do not commit credentials, environment files, database dumps, or account records. Use ignored local configuration and fresh provider credentials. Run a full-history secret scan before publishing branches. Re-clone after the 2026-11-19 history cleanup; old clones and private backups contain the superseded history.

## Messaging deployment

Direct messages require a server-verified access token on both HTTP and WebSockets. The room uses stable account IDs, and private history is separated from legacy records. Keep old endpoints out of service when deploying the updated API. Any legacy history migration requires verified ownership because earlier room IDs could collide.

Google sign-in currently updates browser state using decoded claims. Google and demo sessions can use World Chat, while private messaging requires a Whispr account session. A Google account integration needs server-side credential verification before it can issue Whispr tokens.

Serve the frontend over HTTPS and the API over HTTPS/WSS. Configure a strong signing key and enforce rate limits and abuse controls at the public ingress. Message bodies are stored by the server. World Chat display names are self-reported.

Use synthetic accounts and messages during local development. The [local development guide](README.md#development) provides the configuration.

## Dependency checks

Run `bun audit` in `backend/` and `npm audit` in `frontend/`. Review frontend findings for the browser bundle, build pipeline, and development server. The current frontend tree includes advisories inherited from Create React App tooling. Track compatible updates and plan a build-tool migration for advisories that remain. Avoid automated forced upgrades that remove or break the build tooling.
