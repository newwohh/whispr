# Whispr

One repository containing all parts of this project.

| Directory | Original repository |
| --- | --- |
| [frontend/](./frontend/) | `newwohh/whispr-chat-frontend` |
| [backend/](./backend/) | `newwohh/whispr-chat-backend` |

## Development

Use Node.js 22 or newer for the frontend, Bun 1.3 or newer for the backend, and a local MongoDB server. The cloud setup was verified with Node.js 24, Bun 1.4.5, and MongoDB 8.0. Redis is optional for local development.

1. Start MongoDB on loopback, for example with Docker.

   ```sh
   docker run -d --name whispr-mongo -p 127.0.0.1:27017:27017 \
     -v whispr-mongo-data:/data/db mongo:8.0
   ```

   If the container already exists, use `docker start whispr-mongo`.

2. Start the API from the repository root in one terminal. This generates a local signing key for the process, so log in again after a restart.

   ```sh
   cd backend
   bun install --frozen-lockfile
   export SECRET_KEY="$(openssl rand -hex 32)"
   HOST=127.0.0.1 PORT=3001 MONGODB_URI=mongodb://127.0.0.1:27017 \
     MONGODB_DB_NAME=whispr USE_IN_MEMORY_CHANNEL_LAYER=true bun run dev
   ```

3. Start the frontend from the repository root in a second terminal.

   ```sh
   cd frontend
   npm ci
   BROWSER=none HOST=127.0.0.1 PORT=3000 \
     REACT_APP_BACKEND_URL=http://127.0.0.1:3001 npm start
   ```

Check that `GET /api/health/` on port 3001 reports `mongodb.status: connected`. Open `/worldchat` on port 3000 in two browser sessions, send a message, then reload the receiving session to check persistence.

Run `bun test` from `backend/` with a generated `SECRET_KEY`, `USE_IN_MEMORY_CHANNEL_LAYER=true`, and a disposable MongoDB instance at `MONGODB_URI`. Use the database name `whispr`, which the tests assert. Run `npm run build` from `frontend/` with the backend URL for the intended environment.

See [Security](SECURITY.md) before exposing the services beyond loopback.

## Preserved history

Imported on 2026-11-19. Components were imported from the original default branches and then sanitized for public release. The consolidation commit retains both original default-branch heads as parents, preserving authors and ancestry before the security cleanup. Historical commits use their original paths. All original branches and tags are retained under `imports/<original-repository>/...`; pull request refs are retained there under `pull/`.

Repository settings, deployment connections, and secrets are not copied automatically.

## Public-source security cleanup

Credentials, saved account data, local environment files, and database files were removed from all published branches and their history. Commit IDs changed during this cleanup; re-clone this repository rather than pushing an old clone. Original commit IDs in historical notes are for provenance only.

Use the checked-in example configuration files to create ignored local settings. Supply fresh credentials locally. Rotate previously committed credentials at their providers. Historical API integrations with redacted placeholders need local configuration or a server-side credential proxy; never put private API keys into browser bundles. Database schemas and migrations remain, but no database records are included.
