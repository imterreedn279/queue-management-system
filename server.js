// ═══════════════════════════════════════════════════════
//  QueueFlow Server
//  Works locally and on Railway / Render / any Node host
// ═══════════════════════════════════════════════════════

const http = require('http');
const fs   = require('fs');
const path = require('path');
const { WebSocketServer } = require('ws');

// ── State ─────────────────────────────────────────────
let state = {
  queues:         { dine: [], takeaway: [] },
  serving:        null,
  completed:      [],
  ticketNums:     { dine: 0, takeaway: 0 },
  waitSettings:   { dine: 12, takeaway: 5 },
  restaurantName: 'My Restaurant',
  waLog:          [],
  announcements:  [],
  activeCounters: 1,
};

// ── Static file server ────────────────────────────────
const PUBLIC = path.join(__dirname, 'public');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js':   'application/javascript; charset=utf-8',
  '.css':  'text/css; charset=utf-8',
  '.json': 'application/json',
  '.ico':  'image/x-icon',
};

const ROUTES = {
  '/':        'admin.html',
  '/admin':   'admin.html',
  '/display': 'display.html',
  '/staff':   'staff.html',
};

const httpServer = http.createServer((req, res) => {
  // Strip query strings
  const urlPath  = req.url.split('?')[0];
  const fileName = ROUTES[urlPath] || urlPath.replace(/^\//, '');
  const filePath = path.join(PUBLIC, fileName);

  // Security: prevent path traversal
  if (!filePath.startsWith(PUBLIC)) {
    res.writeHead(403); res.end('Forbidden'); return;
  }

  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('Not found: ' + urlPath);
      return;
    }
    const ext = path.extname(filePath);
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'text/plain' });
    res.end(data);
  });
});

// ── WebSocket ─────────────────────────────────────────
const wss = new WebSocketServer({ server: httpServer });

function broadcastAll(data) {
  const msg = JSON.stringify(data);
  wss.clients.forEach(client => {
    if (client.readyState === 1) client.send(msg);
  });
}

wss.on('connection', (ws, req) => {
  const ip = req.headers['x-forwarded-for'] || req.socket.remoteAddress;
  console.log(`[+] Client connected from ${ip} (${wss.clients.size} total)`);

  // Send current state immediately to new client
  ws.send(JSON.stringify({ type: 'state', state }));

  ws.on('message', (raw) => {
    try {
      const msg = JSON.parse(raw.toString());
      if (msg.type === 'action') {
        applyAction(msg.action, msg.payload || {});
        broadcastAll({ type: 'state', state });
      }
    } catch (e) {
      console.error('Bad message:', e.message);
    }
  });

  ws.on('close', () => console.log(`[-] Client disconnected (${wss.clients.size} remaining)`));
  ws.on('error', (e) => console.error('WS error:', e.message));
});

// ── Actions ───────────────────────────────────────────
function applyAction(action, p) {
  switch (action) {

    case 'issueTicket': {
      const prefix = { dine: 'D', takeaway: 'T' }[p.catId];
      if (!prefix) break;
      state.ticketNums[p.catId]++;
      const num    = prefix + String(state.ticketNums[p.catId]).padStart(3, '0');
      const ticket = {
        id:       Date.now(),
        number:   num,
        category: p.catId,
        time:     new Date().toISOString(),
        pax:      p.pax || 1,
        phone:    (p.phone || '').trim(),
      };
      state.queues[p.catId].push(ticket);
      console.log(`[>] Issued ${num} (${p.pax} pax)`);
      break;
    }

    case 'callSpecific': {
      const queue = state.queues[p.catId];
      const idx   = queue.findIndex(t => t.id === p.ticketId);
      if (idx === -1) { console.warn('callSpecific: not found', p.ticketId); break; }
      if (state.serving) {
        state.completed.unshift(state.serving);
        if (state.completed.length > 20) state.completed.pop();
      }
      const next    = queue.splice(idx, 1)[0];
      state.serving = next;
      state.announcements.unshift({
        id:     Date.now(),
        ticket: next.number,
        catId:  p.catId,
        time:   new Date().toISOString(),
      });
      if (state.announcements.length > 5) state.announcements.pop();
      console.log(`[>] Calling ${next.number}`);
      break;
    }

    case 'recall': {
      if (!state.serving) break;
      state.announcements.unshift({
        id:     Date.now(),
        ticket: state.serving.number,
        recall: true,
        time:   new Date().toISOString(),
      });
      if (state.announcements.length > 5) state.announcements.pop();
      console.log(`[>] Recall ${state.serving.number}`);
      break;
    }

    case 'skip': {
      if (!state.serving) break;
      console.log(`[>] Skip ${state.serving.number}`);
      state.completed.unshift({ ...state.serving, skipped: true });
      if (state.completed.length > 20) state.completed.pop();
      state.serving = null;
      break;
    }

    case 'waLog': {
      if (p.entry) {
        state.waLog.unshift(p.entry);
        if (state.waLog.length > 30) state.waLog.pop();
      }
      break;
    }

    case 'saveSettings': {
      if (p.restaurantName) state.restaurantName          = p.restaurantName;
      if (p.waitDine)       state.waitSettings.dine       = Number(p.waitDine);
      if (p.waitTakeaway)   state.waitSettings.takeaway   = Number(p.waitTakeaway);
      console.log(`[>] Settings: "${state.restaurantName}", dine=${state.waitSettings.dine}m, takeaway=${state.waitSettings.takeaway}m`);
      break;
    }

    default:
      console.warn('Unknown action:', action);
  }
}

// ── Start ─────────────────────────────────────────────
// Railway injects PORT as an environment variable
const PORT = process.env.PORT || 3000;

httpServer.listen(PORT, '0.0.0.0', () => {
  console.log(`\nQueueFlow running on port ${PORT}`);
  if (PORT == 3000) {
    console.log('Local:   http://localhost:3000/admin');
    console.log('         http://localhost:3000/display');
    console.log('         http://localhost:3000/staff\n');
  }
});
