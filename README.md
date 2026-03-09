# QueueFlow

Restaurant queue management system with real-time sync across devices.

## Pages

| Page | URL |
|------|-----|
| Admin | `/admin` |
| Display Board | `/display` |
| Staff Counter | `/staff` |

## Run Locally

```bash
npm install
node server.js
```

Open http://localhost:3000/admin

## Deploy to Railway

1. Push this repo to GitHub
2. Go to [railway.app](https://railway.app) and sign in with GitHub
3. Click **New Project → Deploy from GitHub repo**
4. Select this repository
5. Railway auto-detects Node.js and deploys — no config needed
6. Once deployed, open your Railway URL + `/admin`, `/display`, `/staff`

## Project Structure

```
queueflow/
├── server.js          # Node.js WebSocket + HTTP server
├── package.json
├── .gitignore
└── public/
    ├── admin.html     # Admin panel (issue tickets, settings)
    ├── display.html   # Customer-facing display board
    ├── staff.html     # Staff counter (call, recall, skip)
    └── shared.js      # Shared state, WebSocket client, helpers
```

## How It Works

- All state lives on the server in memory
- Clients connect via WebSocket and receive full state on connect
- Any action (issue ticket, call ticket, etc.) is sent to the server
- Server applies the action and broadcasts updated state to all clients
- All pages update in real time across any device on any network
