/**
 * FormX Pages demo: low-code pages that are only form JSON, rendered by the FormX renderer the
 * way the IntelliCreator app renders Form.io forms.
 *   node demo/server.cjs [port]        (default 4180)
 *
 *   /quote, /payment-success           a page: the host loads schemas/<page>.json and renders it
 *   /builder/quote, /builder/payment-success   the same JSON in the FormX builder
 *   GET  /schemas/<page>.json          the page schemas
 *   POST /api/v2/business/application-hook/:id   header Authorization: Bearer demo-token
 *        { product, ... } → { response: [ { planVal, grossPremium, vat, totalPremium, cover_details_1: [...] } ] }
 *   GET  /api/v2/cities?state=XX                  same header → [ { id, name } ] (cascading dropdowns)
 *   GET  /api/v2/payments/:ref                    same header
 *        → { ref, status: pending (first two checks) | paid | failed (FAIL…) | cancelled (CANCEL…), amount, method }
 *
 * Insurers and plans are fictional.
 */
const http = require('http');
const fs = require('fs');
const path = require('path');

const root = __dirname;
const port = Number(process.argv[2] || 4180);
// 127.0.0.1 by default; pass 0.0.0.0 to let other machines on the network open it.
const host = process.argv[3] || '127.0.0.1';

// Cities by state / emirate, for the cascading dropdowns on the Tables page.
const CITIES = {
  DXB: [['dxb-marina', 'Dubai Marina'], ['dxb-deira', 'Deira'], ['dxb-jlt', 'Jumeirah Lakes Towers']],
  AUH: [['auh-city', 'Abu Dhabi City'], ['auh-ain', 'Al Ain'], ['auh-ruwais', 'Ruwais']],
  SHJ: [['shj-city', 'Sharjah City'], ['shj-khor', 'Khor Fakkan']],
  TN: [['tn-chn', 'Chennai'], ['tn-cbe', 'Coimbatore'], ['tn-mdu', 'Madurai']],
  KA: [['ka-blr', 'Bengaluru'], ['ka-mys', 'Mysuru']],
  MH: [['mh-mum', 'Mumbai'], ['mh-pune', 'Pune'], ['mh-ngp', 'Nagpur']],
};

const INSURERS = [
  ['Aster General', 'AG', '#0f6b5c'],
  ['Northwind Assure', 'NA', '#3b4cca'],
  ['Bluebay Insurance', 'BB', '#0e7490'],
  ['Keel Life & General', 'KL', '#7c3aed'],
  ['Saffron Shield', 'SS', '#c2410c'],
  ['Meridian Mutual', 'MM', '#be123c'],
  ['Harbourline', 'HL', '#1d4ed8'],
  ['Cedar Insurance', 'CI', '#4d7c0f'],
];

function rng(seed) {
  let h = 2166136261;
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => {
    h ^= h << 13;
    h ^= h >>> 17;
    h ^= h << 5;
    return ((h >>> 0) % 10000) / 10000;
  };
}
/** Payment status checks per reference (the demo's payment provider). */
const checks = new Map();
const round = (n, to) => Math.round(n / to) * to;
const aed = (n) => `AED ${Math.round(n).toLocaleString('en-US')}`;
const yn = (r, p) => (r() < p ? 'Covered' : 'Not covered');

/** Covers per product: [group, name, value(r)]. */
const COVERS = {
  car: [
    ['Own damage', 'Agency repair', (r) => yn(r, 0.55)],
    ['Own damage', 'Zero depreciation', (r) => yn(r, 0.5)],
    ['Own damage', 'Natural calamities', (r) => yn(r, 0.8)],
    ['Third party', 'Third party liability', (r) => aed([2000000, 3500000, 5000000][Math.floor(r() * 3)])],
    ['Add-ons', 'Roadside assistance', (r) => yn(r, 0.7)],
    ['Add-ons', 'Rent-a-car', (r) => (r() < 0.6 ? `Up to ${[5, 7, 10][Math.floor(r() * 3)]} days` : 'Not covered')],
    ['Add-ons', 'Personal accident – driver', (r) => (r() < 0.75 ? aed(200000) : 'Not covered')],
    ['Excess', 'Excess per claim', (r) => aed([250, 350, 500, 750][Math.floor(r() * 4)])],
  ],
  health: [
    ['Inpatient', 'Room type', (r) => (r() < 0.5 ? 'Private room' : 'Shared room')],
    ['Inpatient', 'Annual limit', (r) => aed([150000, 500000, 1000000][Math.floor(r() * 3)])],
    ['Outpatient', 'Consultation co-pay', (r) => `${[0, 10, 20][Math.floor(r() * 3)]}%`],
    ['Maternity', 'Maternity cover', (r) => yn(r, 0.5)],
    ['Dental', 'Dental', (r) => (r() < 0.4 ? aed(2000) : 'Not covered')],
    ['Optical', 'Optical', (r) => (r() < 0.4 ? aed(1000) : 'Not covered')],
    ['Wellness', 'Annual health check', (r) => yn(r, 0.7)],
  ],
  term: [
    ['Benefits', 'Death benefit', () => 'Covered'],
    ['Benefits', 'Terminal illness', (r) => yn(r, 0.7)],
    ['Riders', 'Accidental death', (r) => yn(r, 0.6)],
    ['Riders', 'Critical illness', (r) => yn(r, 0.45)],
    ['Riders', 'Waiver of premium', (r) => yn(r, 0.55)],
    ['Payout', 'Payout options', (r) => ['Lump sum', 'Lump sum or monthly', 'Lump sum + monthly'][Math.floor(r() * 3)]],
  ],
  travel: [
    ['Medical', 'Emergency medical', (r) => `USD ${[50000, 100000, 250000][Math.floor(r() * 3)].toLocaleString('en-US')}`],
    ['Medical', 'Medical evacuation', (r) => yn(r, 0.8)],
    ['Trip', 'Trip cancellation', (r) => yn(r, 0.6)],
    ['Trip', 'Flight delay', (r) => (r() < 0.6 ? 'USD 300' : 'Not covered')],
    ['Belongings', 'Baggage loss', (r) => yn(r, 0.7)],
    ['Belongings', 'Passport loss', (r) => yn(r, 0.5)],
    ['Extras', 'Adventure sports', (r) => yn(r, 0.35)],
  ],
};
const NAMES = {
  car: ['Drive Secure', 'Motor Shield Plus', 'Comprehensive Pro', 'Smart Drive', 'Road Guard'],
  health: ['Health Optima', 'Complete Care', 'Care Supreme', 'Wellness First', 'Family Floater'],
  term: ['Life Secure', 'Term Assure', 'Family Protect', 'iProtect Smart'],
  travel: ['Globe Trotter', 'Travel Guard', 'Journey Safe', 'Explore Plus'],
};

function base(product, d, r) {
  if (product === 'car') {
    const age = Math.max(0, 2026 - Number(d.carYear || 2022));
    const value = Number(d.carValue || 85000) * Math.pow(0.88, age);
    return value * (0.024 + r() * 0.012) * (d.priorClaim === 'yes' ? 1.15 : 1);
  }
  if (product === 'health') return (2200 + Number(d.eldestAge || 35) * 95) * (0.7 + Object.values(d.members || {}).filter(Boolean).length * 0.35) * (0.85 + r() * 0.35) * (d.preExisting === 'yes' ? 1.2 : 1);
  if (product === 'term') return (Number(d.lifeCover || 1000000) / 1000) * (0.9 + Number(d.age || 30) * 0.035) * (d.smoker === 'yes' ? 1.6 : 1) * (0.85 + r() * 0.3);
  const s = Date.parse(d.trip && d.trip.start);
  const e = Date.parse(d.trip && d.trip.end);
  const days = Number.isFinite(s) && Number.isFinite(e) && e >= s ? Math.round((e - s) / 86400000) + 1 : 7;
  return (35 + days * 9) * ({ Asia: 1, Europe: 1.6, 'USA & Canada': 2.4, Worldwide: 2.2 }[d.region] || 1.5) * Number(d.travellers || 1) * (0.8 + r() * 0.4);
}

function quotes(product, d) {
  if (!COVERS[product]) return null;
  return INSURERS.map(([insurer, short, color]) => {
    const r = rng(`${product}|${insurer}|${JSON.stringify(d)}`);
    const gross = round(base(product, d, r), 1);
    return {
      planVal: `${insurer.split(' ')[0]} ${NAMES[product][Math.floor(r() * NAMES[product].length)]}`,
      insurer,
      short,
      color,
      grossPremium: gross,
      vat: 'VAT 5%',
      totalPremium: Math.round(gross * 1.05),
      csr: Math.round((92 + r() * 7.6) * 10) / 10,
      rating: Math.round((3.6 + r() * 1.3) * 10) / 10,
      network: round(800 + r() * 4200, 10),
      cover_details_1: COVERS[product].map(([coverType, name, value]) => ({ coverType, name, coverValue: value(r) })),
    };
  });
}

const send = (res, status, body) => {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(body));
};
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.css': 'text/css; charset=utf-8' };

http
  .createServer((req, res) => {
    const url = new URL(req.url, `http://${req.headers.host}`);
    if (/^\/api\/v2\/business\/application-hook\/[\w-]+$/.test(url.pathname) && req.method === 'POST') {
      if (req.headers.authorization !== 'Bearer demo-token') return send(res, 401, { error: 'Not signed in: the Authorization header is missing or wrong.' });
      let body = '';
      req.on('data', (c) => (body += c));
      req.on('end', () => {
        let d;
        try {
          d = JSON.parse(body || '{}');
        } catch {
          return send(res, 400, { error: 'The request body is not JSON.' });
        }
        const list = quotes(d.product, d);
        if (!list) return send(res, 400, { error: `Unknown product "${d.product}".` });
        setTimeout(() => send(res, 200, { response: list }), 900);
      });
      return;
    }
    // A payment's status: pending for the first two checks, then paid (a reference starting
    // with FAIL fails, with CANCEL is cancelled). The status page polls it with a Data source.
    if (url.pathname === '/api/v2/cities' && req.method === 'GET') {
      if (req.headers.authorization !== 'Bearer demo-token') return send(res, 401, { error: 'Not signed in.' });
      const list = CITIES[url.searchParams.get('state') || ''] || [];
      return setTimeout(() => send(res, 200, list.map(([id, name]) => ({ id, name }))), 250);
    }
    const pay = /^\/api\/v2\/payments\/([\w-]+)$/.exec(url.pathname);
    if (pay && req.method === 'GET') {
      if (req.headers.authorization !== 'Bearer demo-token') return send(res, 401, { error: 'Not signed in.' });
      const ref = pay[1];
      const n = (checks.get(ref) ?? 0) + 1;
      checks.set(ref, n);
      const done = /^FAIL/i.test(ref) ? 'failed' : /^CANCEL/i.test(ref) ? 'cancelled' : 'paid';
      const status = n <= 2 ? 'pending' : done;
      const amount = Number(url.searchParams.get('amount') || 3412);
      return setTimeout(() => send(res, 200, { ref, status, amount, method: 'Card •••• 4242', paidAt: status === 'paid' ? new Date().toISOString() : null }), 350);
    }
    // Files; any other path is a page of the app (client-side routes).
    const rel = decodeURIComponent(url.pathname);
    const file = path.join(root, path.extname(rel) ? rel : 'index.html');
    if (!file.startsWith(root)) return send(res, 403, { error: 'forbidden' });
    fs.readFile(file, (err, buf) => {
      if (err) return send(res, 404, { error: 'not found' });
      res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
      res.end(buf);
    });
  })
  .listen(port, host, () => console.log(`FormX Pages demo on http://${host}:${port}/quote`));
