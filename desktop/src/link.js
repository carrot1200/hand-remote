// The link with the Hand Remote Chrome extension on this computer. Only extensions can connect, and all that is ever sent
// is the name of a move ("intro", "fullscreen"), so the extension can press the player's own buttons.
import { WebSocketServer } from 'ws';
export const PORT = 47831;
export function makeLink({ port = PORT, hands, changed = () => {} }) {
  const wss = new WebSocketServer({ host: '127.0.0.1', port, maxPayload: 2000, verifyClient: ({ origin }) => /^chrome-extension:\/\/[a-p]{32}$/.test(origin || '') });
  const all = () => [...wss.clients].filter(c => c.readyState === 1), send = m => { const L = all(); for (const c of L) c.send(JSON.stringify(m)); return L.length > 0; };
  wss.on('connection', c => { c.send(JSON.stringify({ type: 'hands', on: hands() })); c.on('close', changed); c.on('error', () => {}); changed(); });
  wss.on('error', e => console.error('link:', e.message));
  const beat = setInterval(() => send({ type: 'beat' }), 20000); // keeps the extension awake
  return { act: (act, step) => send({ type: 'act', act, step }), hands: on => send({ type: 'hands', on }), get on() { return all().length > 0; }, close() { clearInterval(beat); for (const c of wss.clients) c.terminate(); wss.close(); } };
}
