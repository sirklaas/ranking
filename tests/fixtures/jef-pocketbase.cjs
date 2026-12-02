// Disposable local backend for Jef phone tests. Never connect this fixture to production.
const http = require('node:http');
const tables = { ranking: [{ id: 'audience0000001', showname: 'REAL AUDIENCE SENTINEL', city: 'Fixture', priority: 1, headings: '{}', playernames: '', nr_teams: 2, nr_players: 0, current_fase: '01/01', joined_players: [] }], zitten_votes: [], krakende_votes: [] };
let sequence = 1;
const enc = value => Buffer.from(JSON.stringify(value)).toString('base64url');
const token = `${enc({ alg: 'none', typ: 'JWT' })}.${enc({ exp: Math.floor(Date.now() / 1000) + 3600, id: 'localadmin', type: 'auth' })}.test`;
http.createServer(async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*'); res.setHeader('Access-Control-Allow-Headers', '*'); res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PATCH,DELETE,OPTIONS');
  if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
  const url = new URL(req.url, 'http://127.0.0.1');
  const send = (status, data) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(data)); };
  if (url.pathname === '/api/realtime' && req.method === 'GET') { res.writeHead(200, { 'Content-Type': 'text/event-stream' }); return res.write('event: PB_CONNECT\ndata: {"clientId":"fixture"}\n\n'); }
  let raw = ''; for await (const chunk of req) raw += chunk;
  const body = JSON.parse(raw || '{}');
  if (url.pathname.endsWith('/auth-with-password')) return send(200, { token, record: { id: 'localadmin', collectionName: '_superusers' } });
  if (url.pathname === '/api/realtime') return send(200, {});
  const match = url.pathname.match(/^\/api\/collections\/([^/]+)\/records(?:\/([^/]+))?$/);
  if (!match) return send(404, {});
  const [, collection, id] = match;
  const table = tables[collection] ||= [];
  if (id) {
    const record = table.find(item => item.id === id);
    if (!record) return send(404, {});
    if (req.method === 'PATCH') Object.assign(record, body);
    if (req.method === 'DELETE') table.splice(table.indexOf(record), 1);
    return send(200, record);
  }
  if (req.method === 'POST') {
    const record = { id: `fixture${String(sequence++).padStart(8, '0')}`, collectionName: collection, collectionId: collection, created: new Date().toISOString(), updated: new Date().toISOString(), ...body };
    table.push(record); return send(200, record);
  }
  let items = [...table];
  const filter = url.searchParams.get('filter') || '';
  for (const [, field, quoted, numeric] of filter.matchAll(/(\w+)\s*=\s*(?:"([^"]*)"|(\d+))/g)) items = items.filter(item => String(item[field]) === (quoted ?? numeric));
  if (url.searchParams.get('sort')?.includes('-priority')) items.sort((a, b) => (b.priority || 0) - (a.priority || 0));
  return send(200, { page: 1, perPage: 500, totalItems: items.length, totalPages: 1, items });
}).listen(18191, '127.0.0.1', () => console.log('Jef fixture at 127.0.0.1:18191'));
