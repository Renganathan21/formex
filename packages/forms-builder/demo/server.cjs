/**
 * Demo server: serves the builder page and a small mock API so lookups work end to end.
 *   node demo/server.cjs [port]        (default 4175)
 *
 *   GET  /api/currencies?search=&page=&size=   header X-Api-Key: demo-key   → { data: { items, total } }
 *   GET  /api/currencies/:id                                             → { data: record }
 *   POST /api/accounts/search  { "query": "", "page": 0, "pageSize": 25, "type", "country", "name", "sortBy", "sortDir" } → { items, total }
 *   GET  /api/accounts/:id                                               → record
 *   GET  /api/loss-causes?lang=en                                        → [{ label, value }]
 */
const http = require('http');
const fs = require('fs');
const path = require('path');

const root = __dirname;
const port = Number(process.argv[2] || 4175);

const currencies = [
  ['INR', 'Indian Rupee', 83.2, 'India'], ['EUR', 'Euro', 0.92, 'Eurozone'], ['USD', 'US Dollar', 1, 'United States'], ['GBP', 'Pound Sterling', 0.79, 'United Kingdom'],
  ['AED', 'UAE Dirham', 3.6725, 'United Arab Emirates'], ['SAR', 'Saudi Riyal', 3.75, 'Saudi Arabia'], ['JPY', 'Japanese Yen', 151.4, 'Japan'], ['SGD', 'Singapore Dollar', 1.35, 'Singapore'],
  ['CHF', 'Swiss Franc', 0.9, 'Switzerland'], ['AUD', 'Australian Dollar', 1.52, 'Australia'], ['CAD', 'Canadian Dollar', 1.37, 'Canada'], ['ZAR', 'South African Rand', 18.4, 'South Africa'],
  ['KES', 'Kenyan Shilling', 129, 'Kenya'], ['EGP', 'Egyptian Pound', 48.3, 'Egypt'], ['QAR', 'Qatari Riyal', 3.64, 'Qatar'], ['OMR', 'Omani Rial', 0.385, 'Oman'],
].map(([code, name, rate, country], i) => ({ id: `cur-${i + 1}`, currencyName: code, name, conversionRateUsd: rate, country }));

const types = ['Cedant Direct', 'Reinsurer', 'Placing Broker', 'Producing Broker'];
const accounts = Array.from({ length: 140 }, (_, i) => ({
  id: `acc-${i + 1}`,
  accountName: `${['Alpha', 'Beacon', 'Crescent', 'Delta', 'Emerald', 'Falcon', 'Granite'][i % 7]} ${['Insurance', 'Re', 'Assurance', 'Holdings'][i % 4]} ${Math.floor(i / 28) + 1}`,
  accountType: types[i % types.length],
  country: currencies[i % currencies.length].country,
}));

const send = (res, status, body) => {
  res.writeHead(status, { 'content-type': 'application/json', 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' });
  res.end(JSON.stringify(body));
};
const match = (q) => (x) => !q || Object.values(x).join(' ').toLowerCase().includes(q.toLowerCase());

http
  .createServer((req, res) => {
    const url = new URL(req.url, `http://${req.headers.host}`);
    if (req.method === 'OPTIONS') return send(res, 204, {});
    if (url.pathname === '/api/currencies') {
      if (req.headers['x-api-key'] !== 'demo-key') return send(res, 401, { error: 'Missing or wrong X-Api-Key header (use demo-key)' });
      const page = Number(url.searchParams.get('page') || 0);
      const size = Number(url.searchParams.get('size') || 10);
      const list = currencies.filter(match(url.searchParams.get('search')));
      return send(res, 200, { data: { items: list.slice(page * size, page * size + size).map(({ id, currencyName, name }) => ({ id, currencyName, name })), total: list.length } });
    }
    const one = /^\/api\/currencies\/([\w-]+)$/.exec(url.pathname);
    if (one) {
      const rec = currencies.find((c) => c.id === one[1]);
      return rec ? send(res, 200, { data: { ...rec, description: `${rec.name} — ${rec.country}` } }) : send(res, 404, { error: 'Not found' });
    }
    if (url.pathname === '/api/accounts/search' && req.method === 'POST') {
      let body = '';
      req.on('data', (c) => (body += c));
      req.on('end', () => {
        let q = {};
        try {
          q = JSON.parse(body || '{}');
        } catch {
          return send(res, 400, { error: 'Body is not JSON' });
        }
        const page = Number(q.page || 0);
        const size = Number(q.pageSize || 25);
        const has = (v, part) => !part || String(v).toLowerCase().includes(String(part).toLowerCase());
        const list = accounts.filter(match(q.query)).filter((a) => (!q.type || a.accountType === q.type) && has(a.country, q.country) && has(a.accountName, q.name));
        if (q.sortBy && accounts[0][q.sortBy] !== undefined) list.sort((a, b) => (q.sortDir === 'desc' ? -1 : 1) * String(a[q.sortBy]).localeCompare(String(b[q.sortBy]), undefined, { numeric: true }));
        send(res, 200, { items: list.slice(page * size, page * size + size), total: list.length });
      });
      return;
    }
    const acc = /^\/api\/accounts\/([\w-]+)$/.exec(url.pathname);
    if (acc && req.method === 'GET') {
      const rec = accounts.find((a) => a.id === acc[1]);
      return rec ? send(res, 200, rec) : send(res, 404, { error: 'Not found' });
    }
    if (url.pathname === '/api/loss-causes') {
      const fr = url.searchParams.get('lang') === 'fr';
      return send(res, 200, [['fire', fr ? 'Incendie' : 'Fire'], ['flood', fr ? 'Inondation' : 'Flood'], ['storm', fr ? 'Tempête' : 'Windstorm'], ['quake', fr ? 'Séisme' : 'Earthquake'], ['theft', fr ? 'Vol' : 'Theft']].map(([value, label]) => ({ value, label })));
    }
    const file = path.join(root, url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname));
    if (!file.startsWith(root)) return send(res, 403, { error: 'forbidden' });
    fs.readFile(file, (err, buf) => {
      if (err) return send(res, 404, { error: 'not found' });
      res.writeHead(200, { 'content-type': file.endsWith('.html') ? 'text/html; charset=utf-8' : 'text/javascript; charset=utf-8' });
      res.end(buf);
    });
  })
  .listen(port, '127.0.0.1', () => console.log(`FormX builder demo on http://127.0.0.1:${port}/`));
