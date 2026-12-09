# Whispr Backend

This is the backend repository for **Whispr**, a real-time chat application powered by **Bun.js (TypeScript)**, **WebSockets**, and **MongoDB**. Whispr supports real-time, low-latency 1-on-1 direct messaging, group chat rooms, and global world chat without relying on Firebase or third-party proprietary services.

## Features

- **Real-Time WebSockets (`ws://`)**: Bi-directional, real-time messaging powered by Bun's native WebSocket engine and topic pub/sub.
- **MongoDB Persistence**: Chat conversations, messages, timestamps, and participant metadata are stored in MongoDB.
- **Direct & Room Messaging**: Supports 1-on-1 direct chats (automatic deterministic room ID mapping) and general rooms (e.g. `world`).
- **Typing Indicators & Heartbeats**: WebSocket support for live typing status and connection ping/pong keepalives.
- **REST API + WebSockets**: Dual support—send/receive messages via WebSockets or via REST API with automated real-time WebSocket broadcast.
- **User Authentication**: User management with `bun:sqlite` (compatible with existing SQLite accounts) and SimpleJWT-compatible access & refresh tokens.

---

## Technologies Used

- **Bun 1.3+**: High-performance JavaScript/TypeScript runtime.
- **Hono**: Fast, lightweight web framework for REST API routing.
- **Bun Native WebSockets**: High-throughput, sub-millisecond latency WebSocket handling with native topic pub/sub (`ws.subscribe / server.publish`).
- **MongoDB (official driver)**: Flexible NoSQL document database for messages and conversation histories.
- **bun:sqlite**: Native SQLite engine for users, credentials, and authentication.
- **jose**: Type-safe JWT access and refresh token generation.

---

## Getting Started

Follow the [root development guide](../README.md#development) to start MongoDB and the API, configure a local signing key, and run tests. `bun run dev` enables watch mode. `bun start` runs without watch mode. The server defaults to port 8000. The cloud setup uses 3001.

## Market feeds and billing

Set these in an ignored `backend/.env`. Keep provider keys out of the frontend.

| Setting | Purpose |
| --- | --- |
| `TWELVE_DATA_API_KEY` | Quotes for the stock, forex, and crypto watchlists |
| `NEWS_API_KEY` | English market headlines from NewsAPI |
| `STRIPE_SECRET_KEY` | Stripe server key. Start in test mode. |
| `STRIPE_PRICE_ID` | Active, fixed-price recurring Stripe Price |
| `APP_ORIGIN` | Exact frontend origin for Stripe return links. Use HTTPS in production. |

The browser refreshes quotes every minute and news every five minutes. Quote times come from Twelve Data. Refresh cadence does not determine exchange latency, market hours, or provider plan delays. Check both vendors' production plans and redistribution terms for the instruments and news displayed.

Enable the Stripe Customer Portal and keep test and live account databases separate. Billing requires a Whispr account. Checkout and the Customer Portal are hosted by Stripe. The app queries Stripe for subscription status, including after checkout, and does not grant access based on the return URL. No webhook is needed for the current status page. Market data remains public.

The API needs HTTPS access to `api.twelvedata.com`, `newsapi.org`, and `api.stripe.com`. The browser needs access to Stripe-hosted Checkout and Portal pages for payments.

## Messaging protocol

Whispr uses [RFC 6455 WebSockets](https://www.rfc-editor.org/rfc/rfc6455) with application-specific JSON text frames. Deploy the API over HTTPS and WebSockets over WSS. Configure the frontend with `REACT_APP_BACKEND_URL` and, when WebSockets use a separate origin, `REACT_APP_WS_URL`. Configure the reverse proxy to forward WebSocket upgrades.

### Connections and events

| WebSocket path | Access |
| --- | --- |
| `/ws/chat/` or `/ws/chat/world/` | Public World Chat with unverified display names |
| `/ws/chat/public-<name>/` | Public named rooms. The suffix accepts 1–64 ASCII letters, digits, underscores, or hyphens. |
| `/ws/chat/direct/<account-id>/` | Direct chat with the specified account. First reply to `auth_required` with `{"type":"authenticate","accessToken":"…"}`. |

Wait for `connection_established` before sending. Invalid private sessions close with code 1008. Tokens belong in the authentication event or HTTP Authorization header. Never include them in connection URLs or logs.

| Client event | Server behavior |
| --- | --- |
| `{"type":"chat_message","id":"<client UUID>","text":"Hello"}` | Stores the message, broadcasts `chat_message`, and acknowledges the sender with `ack` containing the ID and stored message. Public clients may add a display name in `senderId`. Private senders come from the authenticated session. |
| `{"type":"fetch_history","limit":100}` | Returns a `history` event with the newest messages, oldest first within that window. The maximum window is 200. |
| `{"type":"typing","is_typing":true}` | Sends a transient typing event to other sockets in the room on the same server. |
| `{"type":"ping"}` | Returns `pong`. |
| Invalid event or send | Returns `error` with a machine-readable `code` and the message ID when available. |

Both transports accept up to 4,000 characters per message using JavaScript string length and 32 KiB per request or WebSocket frame. Retry an unacknowledged send with the original ID and payload. A matching retry returns the stored record. Reusing an ID for different content returns a conflict. Clients merge broadcasts, acknowledgements, and history by message ID. The browser uses heartbeat checks and exponential reconnect backoff with jitter.

An acknowledgement confirms server persistence. Realtime broadcasts may be repeated, and reconnects recover the most recent history window. Recipient delivery and read receipts have no application events in this version.

### HTTP endpoints

| Method | Endpoint | Access |
| --- | --- | --- |
| GET | `/api/health/` | Public health check |
| POST | `/api/signup/`, `/api/login/` | Create an account or obtain tokens |
| GET, POST | `/api/messages/` | World Chat by default. The `room` query parameter or POST field can name a public room. |
| GET, POST | `/api/chats/<public-room>/messages/` | Public named room |
| GET, POST | `/api/chats/direct/<account-id>/messages/` | Bearer access token. The pair is the signed-in account and the specified recipient. |
| GET | `/api/chats/` | Bearer access token. Returns the signed-in account's direct conversations. |

The authenticated direct-message and new named-room collections are separate from legacy data. World Chat keeps its existing history. Old direct-message and named-room records remain in the database for a reviewed migration. The prior display-name room scheme could combine unrelated conversations, so migration must verify participants before importing any history.

## Running Tests
With the disposable MongoDB instance and environment variables from the [root development guide](../README.md#development), run:
```bash
bun test
```
