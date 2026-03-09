// ═══════════════════════════════════════════════════════
//  QueueFlow — shared.js  (client-side)
//  All state comes from the server. Clients send actions.
// ═══════════════════════════════════════════════════════

const CAT = {
  dine:     { id:'dine',     label:'Dine In',  prefix:'D', color:'#C8502A', light:'#FDF0EB', light2:'#FFF8F5' },
  takeaway: { id:'takeaway', label:'Takeaway', prefix:'T', color:'#2A7A6F', light:'#EBF7F5', light2:'#F0FAF8' },
};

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

let selectedCat = 'dine';

// ── WebSocket ─────────────────────────────────────────
let ws, wsReady = false;

function connectWS() {
  // Use wss:// on https (Railway), ws:// on http (local)
  const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
  const url = protocol + '//' + location.host;
  ws = new WebSocket(url);

  ws.onopen = () => {
    wsReady = true;
    setStatus('connected');
    console.log('[QF] WebSocket connected to', url);
  };

  ws.onclose = () => {
    wsReady = false;
    setStatus('disconnected');
    console.log('[QF] WebSocket closed, retrying in 2s...');
    setTimeout(connectWS, 2000);
  };

  ws.onerror = (e) => {
    wsReady = false;
    setStatus('error');
    console.error('[QF] WebSocket error', e);
  };

  ws.onmessage = (e) => {
    try {
      const msg = JSON.parse(e.data);
      if (msg.type === 'state') {
        const prevServing = state.serving ? state.serving.number : null;
        state = msg.state;
        console.log('[QF] State received. Queues:', state.queues.dine.length, 'dine,', state.queues.takeaway.length, 'takeaway');
        if (typeof render === 'function') render();
        if (state.serving && state.serving.number !== prevServing) {
          if (typeof flashNowServing === 'function') flashNowServing(state.serving.category);
        }
      }
    } catch(err) {
      console.error('[QF] Message parse error:', err);
    }
  };
}

function sendAction(action, payload) {
  if (!ws || ws.readyState !== WebSocket.OPEN) {
    showToast('Not connected to server', true);
    console.warn('[QF] sendAction failed: not connected');
    return;
  }
  const msg = JSON.stringify({ type: 'action', action, payload: payload || {} });
  console.log('[QF] Sending action:', action);
  ws.send(msg);
}

// ── Status indicator ──────────────────────────────────
function setStatus(status) {
  const el = document.getElementById('ws-status');
  if (!el) return;
  const map = {
    connected:    { text:'● Live',          color:'#2A7A6F', bg:'#EBF7F5' },
    disconnected: { text:'○ Reconnecting…', color:'#A07830', bg:'#FDF6E3' },
    error:        { text:'✕ Error',          color:'#DC2626', bg:'#FEF2F2' },
  };
  const s = map[status] || map.disconnected;
  el.textContent = s.text;
  el.style.color = s.color;
  el.style.background = s.bg;
  el.style.borderColor = s.color + '40';
}

// ── Helpers ───────────────────────────────────────────
function estimateWait(pos, cats, avgMin) {
  if (cats === 0) return null;
  return Math.round(Math.ceil((pos + 1) / cats) * avgMin);
}

function formatPhone(raw) {
  const d = raw.replace(/\D/g, '');
  return d.startsWith('0') ? '60' + d.slice(1) : d || null;
}

function buildWALink(phone, msg) {
  return 'https://wa.me/' + formatPhone(phone) + '?text=' + encodeURIComponent(msg);
}

const WA_SVG = '<svg width="13" height="13" viewBox="0 0 24 24" fill="#25D366" style="flex-shrink:0"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/></svg>';

// ── WA notification ───────────────────────────────────
function sendWANotification(ticket, type) {
  if (!ticket || !ticket.phone) return null;
  const messages = {
    called:   'Hi! Your queue number *' + ticket.number + '* at *' + state.restaurantName + '* is now being called. Please proceed to the counter. Thank you! 🍽',
    upcoming: 'Hi! Your queue number *' + ticket.number + '* at *' + state.restaurantName + '* is up next. Please be ready! 🍽',
    recall:   'Reminder: Your queue number *' + ticket.number + '* at *' + state.restaurantName + '* is still being called. Please come to the counter now! 🍽',
  };
  const link  = buildWALink(ticket.phone, messages[type]);
  const entry = { id: Date.now() + Math.random(), ticket: ticket.number, phone: ticket.phone, type: type, time: new Date().toISOString(), link: link };
  sendAction('waLog', { entry: entry });
  return link;
}

// ── Actions ───────────────────────────────────────────
function issueTicket(catId, phone, pax) {
  sendAction('issueTicket', { catId: catId, phone: phone.trim(), pax: pax });
}

function callSpecific(ticketId, catId) {
  // Grab phone before sending (state will change after server responds)
  const ticket = (state.queues[catId] || []).find(function(t) { return t.id === ticketId; });
  const queue  = state.queues[catId] || [];
  const idx    = queue.findIndex(function(t) { return t.id === ticketId; });
  const nextUp = idx >= 0 ? (idx === 0 ? queue[1] : queue[0]) : null;

  sendAction('callSpecific', { ticketId: ticketId, catId: catId });

  if (ticket && ticket.phone) {
    var link = sendWANotification(ticket, 'called');
    if (link) window.open(link, '_blank', 'noopener');
  }
  if (nextUp && nextUp.phone) {
    sendWANotification(nextUp, 'upcoming');
  }
}

function callNext() {
  var selQ = state.queues[selectedCat];
  if (!selQ || !selQ.length) return;
  callSpecific(selQ[0].id, selectedCat);
}

function recallCurrent() {
  if (!state.serving) return;
  var ticket = state.serving;
  sendAction('recall', {});
  if (ticket.phone) {
    var link = sendWANotification(ticket, 'recall');
    if (link) window.open(link, '_blank', 'noopener');
  }
}

function skipCurrent() {
  sendAction('skip', {});
}

function selectCat(catId) {
  selectedCat = catId;
  if (typeof render === 'function') render();
}

function saveSettings() {
  sendAction('saveSettings', {
    restaurantName: state.restaurantName,
    waitDine:       state.waitSettings.dine,
    waitTakeaway:   state.waitSettings.takeaway,
  });
  showToast('✓ Settings saved & synced!');
}

// ── Toast ─────────────────────────────────────────────
function showToast(msg, isError) {
  var t = document.getElementById('qf-toast');
  if (!t) {
    t = document.createElement('div');
    t.id = 'qf-toast';
    t.style.cssText = 'position:fixed;bottom:28px;left:50%;transform:translateX(-50%);padding:11px 24px;border-radius:24px;font-size:13px;font-weight:700;font-family:Outfit,sans-serif;z-index:9999;pointer-events:none;transition:opacity 0.4s;white-space:nowrap;box-shadow:0 4px 20px rgba(0,0,0,0.18)';
    document.body.appendChild(t);
  }
  t.textContent = msg;
  t.style.background = isError ? '#DC2626' : '#1A1714';
  t.style.color = '#fff';
  t.style.opacity = '1';
  clearTimeout(t._timer);
  t._timer = setTimeout(function() { t.style.opacity = '0'; }, 3000);
}

// ── Boot: wait for page to finish parsing before connecting ──
window.addEventListener('load', connectWS);
