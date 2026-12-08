# Working on Whispr

- Use the existing checkout in Codex Cloud. Each cloud task is isolated. Create a Git worktree only when the user requests one.
- Work from `backend/` for the Bun, Hono, and WebSocket API and from `frontend/` for the React app. MongoDB stores messages and conversations. SQLite stores accounts. Redis is optional for multi-instance pub/sub.
- Follow [Local development](README.md#development) for startup and validation. Cloud reserves port 8000, so use port 3001 for the API and port 3000 for the frontend in that environment.
- Install with `bun install --frozen-lockfile` in the backend and `npm ci` in the frontend. Update the corresponding lockfile when intentionally changing a dependency.
- Run `bun test` against a disposable local MongoDB instance and database named `whispr`. Use an isolated SQLite test file and keep live account data out of the test checkout. Run `npm run build` for frontend changes. Check the affected browser flow when changing chat, routing, or sign-in.
- Review callers on both sides when changing an HTTP response, a WebSocket event, or room routing. Keep public World Chat behavior separate from private-message authorization. [Security](SECURITY.md) describes current deployment blockers.
- Keep local environment files, signing keys, account databases, and message dumps out of Git. React variables prefixed with `REACT_APP_` are visible in the browser bundle.

## Messaging changes

- Read the [messaging protocol](backend/README.md#messaging-protocol) before touching chat. Update both transports and their callers when changing validation, acknowledgements, or history.
- Derive the direct-message sender from the verified access token. Derive the room from the two numeric account IDs. Keep legacy records outside the authenticated message collections until ownership can be verified.
- Preserve the same client message ID on retries over WebSocket and HTTP. Treat an acknowledgement as confirmation of persistence. Test reconnects and history merges alongside live delivery.
