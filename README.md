# Whispr

Market quotes and news for stocks, forex, and crypto, with Whispr accounts, Stripe subscriptions, and real-time chat.

## Development

Requires Node.js 22+, Bun 1.3+, and MongoDB. Start a local MongoDB instance or run:

```sh
docker run -d --name whispr-mongo -p 127.0.0.1:27017:27017 -v whispr-mongo-data:/data/db mongo:8.0
```

From the repository root, start the API:

```sh
cd backend
bun install --frozen-lockfile
HOST=127.0.0.1 PORT=3001 MONGODB_URI=mongodb://127.0.0.1:27017 \
  USE_IN_MEMORY_CHANNEL_LAYER=true SECRET_KEY="$(openssl rand -hex 32)" bun run dev
```

In a second terminal, start the frontend:

```sh
cd frontend
npm ci
HOST=127.0.0.1 PORT=3000 REACT_APP_BACKEND_URL=http://127.0.0.1:3001 npm start
```

Open `http://127.0.0.1:3000` for markets or `/worldchat` for public chat.

Run `bun test` in `backend/` with the same local settings and a disposable MongoDB instance. Run `npm run build` in `frontend/`.

[Market feeds and billing](backend/README.md#market-feeds-and-billing) · [Messaging protocol](backend/README.md#messaging-protocol) · [Frontend](frontend/README.md) · [Security](SECURITY.md)
