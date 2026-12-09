/**
 * FormX unified single-port server & demo bundler.
 *
 * Bundles the frontend apps with esbuild and serves everything on ONE port:
 *   http://127.0.0.1:<PORT>/            FormX Studio (Builder + Preview + Test Lab)
 *   http://127.0.0.1:<PORT>/playground  Components & Data Sheet Playground
 *   http://127.0.0.1:<PORT>/grid        Data Sheet 5,000-row Demo
 *   http://127.0.0.1:<PORT>/quote       FormX Pages Demo (/quote, /payment-success, /tables, /builder/:page)
 *   http://127.0.0.1:<PORT>/api/...     Mock API endpoints for lookups, quotes, cities, and payments
 *
 * Usage:
 *   node tools/dev-server.mjs               Build demos and start server on PORT (default 3000)
 *   node tools/dev-server.mjs --build-only  Only build the demo bundles
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { minifyCssPlugin } from './build/minify-css.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const args = process.argv.slice(2);
const buildOnly = args.includes('--build-only');
const portArg = args.find((a) => /^\d+$/.test(a));
const PORT = Number(process.env.PORT || portArg || 3000);
const HOST = process.env.HOST || '127.0.0.1';

const WORKSPACE_ENTRY_MAP = {
  '@formx/forms-core': path.join(ROOT, 'packages/forms-core/src/index.ts'),
  '@formx/forms-core/grid': path.join(ROOT, 'packages/forms-core/src/grid.ts'),
  '@formx/forms-core/code': path.join(ROOT, 'packages/forms-core/src/code.ts'),
  '@formx/forms-renderer': path.join(ROOT, 'packages/forms-renderer/src/index.ts'),
  '@formx/forms-react': path.join(ROOT, 'packages/forms-react/src/index.ts'),
  '@formx/forms-react/grid': path.join(ROOT, 'packages/forms-react/src/grid.ts'),
  '@formx/forms-react/actions': path.join(ROOT, 'packages/forms-react/src/actions.ts'),
  '@formx/forms-grid': path.join(ROOT, 'packages/forms-grid/src/index.ts'),
  '@formx/forms-builder': path.join(ROOT, 'packages/forms-builder/src/index.ts'),
  '@formx/forms-builder/editor': path.join(ROOT, 'packages/forms-builder/src/editor.ts'),
  '@formx/forms-builder/headless': path.join(ROOT, 'packages/forms-builder/src/headless.ts'),
  '@formx/forms-builder/testing': path.join(ROOT, 'packages/forms-builder/src/testing.tsx'),
  '@formx/forms-pages': path.join(ROOT, 'packages/forms-pages/src/index.ts'),
  '@formx/forms-intelicreator': path.join(ROOT, 'packages/forms-intelicreator/src/index.ts'),
  '@formx/forms-intelicreator/builder': path.join(ROOT, 'packages/forms-intelicreator/src/builder.ts'),
};

const workspaceSourcePlugin = {
  name: 'formx-workspace-source',
  setup(b) {
    b.onResolve({ filter: /^@formx\// }, (opts) => {
      const target = WORKSPACE_ENTRY_MAP[opts.path];
      if (target) return { path: target };
      return undefined;
    });
  },
};

async function buildDemos() {
  const t0 = Date.now();
  const common = {
    bundle: true,
    platform: 'browser',
    format: 'iife',
    jsx: 'automatic',
    sourcemap: false,
    minify: process.env.NODE_ENV === 'production',
    define: {
      'process.env.NODE_ENV': JSON.stringify(process.env.NODE_ENV || 'development'),
    },
    plugins: [workspaceSourcePlugin, minifyCssPlugin],
    logLevel: 'silent',
  };

  await Promise.all([
    build({
      ...common,
      entryPoints: [path.join(ROOT, 'packages/forms-builder/demo/builder.tsx')],
      outfile: path.join(ROOT, 'packages/forms-builder/demo/builder.js'),
    }),
    build({
      ...common,
      minify: true,
      define: { 'process.env.NODE_ENV': '"production"' },
      entryPoints: [path.join(ROOT, 'packages/forms-pages/src/sandbox-runtime.ts')],
      outfile: path.join(ROOT, 'packages/forms-builder/demo/sandbox-runtime.js'),
    }),
    build({
      ...common,
      entryPoints: [path.join(ROOT, 'packages/forms-pages/demo/host.tsx')],
      outfile: path.join(ROOT, 'packages/forms-pages/demo/host.js'),
    }),
    build({
      ...common,
      entryPoints: [path.join(ROOT, 'packages/forms-grid/demo/demo.tsx')],
      outfile: path.join(ROOT, 'packages/forms-grid/demo/demo.js'),
    }),
    build({
      ...common,
      entryPoints: [path.join(ROOT, 'packages/forms-grid/demo/playground.tsx')],
      outfile: path.join(ROOT, 'packages/forms-grid/demo/playground.js'),
    }),
  ]);
  console.log(`FormX bundles built in ${Date.now() - t0} ms`);
}

// ------------------------------------------------------------------ Mock data

const currencies = [
  ['INR', 'Indian Rupee', 83.2, 'India'], ['EUR', 'Euro', 0.92, 'Eurozone'], ['USD', 'US Dollar', 1, 'United States'], ['GBP', 'Pound Sterling', 0.79, 'United Kingdom'],
  ['AED', 'UAE Dirham', 3.6725, 'United Arab Emirates'], ['SAR', 'Saudi Riyal', 3.75, 'Saudi Arabia'], ['JPY', 'Japanese Yen', 151.4, 'Japan'], ['SGD', 'Singapore Dollar', 1.35, 'Singapore'],
  ['CHF', 'Swiss Franc', 0.9, 'Switzerland'], ['AUD', 'Australian Dollar', 1.52, 'Australia'], ['CAD', 'Canadian Dollar', 1.37, 'Canada'], ['ZAR', 'South African Rand', 18.4, 'South Africa'],
  ['KES', 'Kenyan Shilling', 129, 'Kenya'], ['EGP', 'Egyptian Pound', 48.3, 'Egypt'], ['QAR', 'Qatari Riyal', 3.64, 'Qatar'], ['OMR', 'Omani Rial', 0.385, 'Oman'],
].map(([code, name, rate, country], i) => ({ id: `cur-${i + 1}`, currencyName: code, name, conversionRateUsd: rate, country }));

const accountTypes = ['Cedant Direct', 'Reinsurer', 'Placing Broker', 'Producing Broker'];
const accounts = Array.from({ length: 140 }, (_, i) => ({
  id: `acc-${i + 1}`,
  accountName: `${['Alpha', 'Beacon', 'Crescent', 'Delta', 'Emerald', 'Falcon', 'Granite'][i % 7]} ${['Insurance', 'Re', 'Assurance', 'Holdings'][i % 4]} ${Math.floor(i / 28) + 1}`,
  accountType: accountTypes[i % accountTypes.length],
  country: currencies[i % currencies.length].country,
}));

const CITIES = {
  DXB: [['dxb-marina', 'Dubai Marina'], ['dxb-deira', 'Deira'], ['dxb-jlt', 'Jumeirah Lakes Towers']],
  AUH: [['auh-city', 'Abu Dhabi City'], ['auh-ain', 'Al Ain'], ['auh-ruwais', 'Ruwais']],
  SHJ: [['shj-city', 'Sharjah City'], ['shj-khor', 'Khor Fakkan']],
  TN: [['tn-chn', 'Chennai'], ['tn-cbe', 'Coimbatore'], ['tn-mdu', 'Madurai']],
  KA: [['ka-blr', 'Bengaluru'], ['ka-mys', 'Mysuru']],
  MH: [['mh-mum', 'Mumbai'], ['mh-pune', 'Pune'], ['mh-ngp', 'Nagpur']],
};

const INSURERS = [
  ['Aster General', 'AG', '#4f46e5'],
  ['Northwind Assure', 'NA', '#2563eb'],
  ['Bluebay Insurance', 'BB', '#0284c7'],
  ['Keel Life & General', 'KL', '#7c3aed'],
  ['Saffron Shield', 'SS', '#ea580c'],
  ['Meridian Mutual', 'MM', '#e11d48'],
  ['Harbourline', 'HL', '#0f766e'],
  ['Cedar Insurance', 'CI', '#334155'],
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

const paymentChecks = new Map();
const roundTo = (n, to) => Math.round(n / to) * to;
const aed = (n) => `AED ${Math.round(n).toLocaleString('en-US')}`;
const yn = (r, p) => (r() < p ? 'Covered' : 'Not covered');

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

function baseQuote(product, d, r) {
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
    const gross = roundTo(baseQuote(product, d, r), 1);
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
      network: roundTo(800 + r() * 4200, 10),
      cover_details_1: COVERS[product].map(([coverType, name, value]) => ({ coverType, name, coverValue: value(r) })),
    };
  });
}

// ------------------------------------------------------------------ HTTP server

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
};

const sendJson = (res, status, body) => {
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'access-control-allow-origin': '*',
    'access-control-allow-headers': '*',
    'access-control-allow-methods': '*',
  });
  res.end(JSON.stringify(body));
};

const sendFile = (res, filePath) => {
  fs.readFile(filePath, (err, buf) => {
    if (err) return sendJson(res, 404, { error: 'Not found' });
    res.writeHead(200, {
      'content-type': MIME[path.extname(filePath)] || 'application/octet-stream',
      'cache-control': 'no-store',
    });
    res.end(buf);
  });
};

const readBody = (req) =>
  new Promise((resolve) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => resolve(body));
  });

const matchQuery = (q) => (x) => !q || Object.values(x).join(' ').toLowerCase().includes(q.toLowerCase());

await buildDemos();
if (buildOnly) process.exit(0);

const builderRoot = path.join(ROOT, 'packages/forms-builder/demo');
const gridRoot = path.join(ROOT, 'packages/forms-grid/demo');
const pagesRoot = path.join(ROOT, 'packages/forms-pages/demo');

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || `${HOST}:${PORT}`}`);
  const p = url.pathname;

  if (req.method === 'OPTIONS') return sendJson(res, 204, {});

  // Builder demo APIs
  if (p === '/api/currencies') {
    if (req.headers['x-api-key'] !== 'demo-key') return sendJson(res, 401, { error: 'Missing or wrong X-Api-Key header (use demo-key)' });
    const page = Number(url.searchParams.get('page') || 0);
    const size = Number(url.searchParams.get('size') || 10);
    const list = currencies.filter(matchQuery(url.searchParams.get('search')));
    return sendJson(res, 200, {
      data: {
        items: list.slice(page * size, page * size + size).map(({ id, currencyName, name }) => ({ id, currencyName, name })),
        total: list.length,
      },
    });
  }

  const oneCurrency = /^\/api\/currencies\/([\w-]+)$/.exec(p);
  if (oneCurrency) {
    const rec = currencies.find((c) => c.id === oneCurrency[1]);
    return rec ? sendJson(res, 200, { data: { ...rec, description: `${rec.name} — ${rec.country}` } }) : sendJson(res, 404, { error: 'Not found' });
  }

  if (p === '/api/accounts/search' && req.method === 'POST') {
    let q = {};
    try {
      q = JSON.parse((await readBody(req)) || '{}');
    } catch {
      return sendJson(res, 400, { error: 'Body is not JSON' });
    }
    const page = Number(q.page || 0);
    const size = Number(q.pageSize || 25);
    const has = (v, part) => !part || String(v).toLowerCase().includes(String(part).toLowerCase());
    const list = accounts
      .filter(matchQuery(q.query))
      .filter((a) => (!q.type || a.accountType === q.type) && has(a.country, q.country) && has(a.accountName, q.name));
    if (q.sortBy && accounts[0][q.sortBy] !== undefined) {
      list.sort((a, b) => (q.sortDir === 'desc' ? -1 : 1) * String(a[q.sortBy]).localeCompare(String(b[q.sortBy]), undefined, { numeric: true }));
    }
    return sendJson(res, 200, { items: list.slice(page * size, page * size + size), total: list.length });
  }

  const oneAccount = /^\/api\/accounts\/([\w-]+)$/.exec(p);
  if (oneAccount && req.method === 'GET') {
    const rec = accounts.find((a) => a.id === oneAccount[1]);
    return rec ? sendJson(res, 200, rec) : sendJson(res, 404, { error: 'Not found' });
  }

  if (p === '/api/loss-causes') {
    const fr = url.searchParams.get('lang') === 'fr';
    return sendJson(
      res,
      200,
      [
        ['fire', fr ? 'Incendie' : 'Fire'],
        ['flood', fr ? 'Inondation' : 'Flood'],
        ['storm', fr ? 'Tempête' : 'Windstorm'],
        ['quake', fr ? 'Séisme' : 'Earthquake'],
        ['theft', fr ? 'Vol' : 'Theft'],
      ].map(([value, label]) => ({ value, label })),
    );
  }

  // Pages demo APIs
  if (/^\/api\/v2\/business\/application-hook\/[\w-]+$/.test(p) && req.method === 'POST') {
    if (req.headers.authorization !== 'Bearer demo-token') return sendJson(res, 401, { error: 'Not signed in: the Authorization header is missing or wrong.' });
    let d;
    try {
      d = JSON.parse((await readBody(req)) || '{}');
    } catch {
      return sendJson(res, 400, { error: 'The request body is not JSON.' });
    }
    const list = quotes(d.product, d);
    if (!list) return sendJson(res, 400, { error: `Unknown product "${d.product}".` });
    return setTimeout(() => sendJson(res, 200, { response: list }), 500);
  }

  if (p === '/api/v2/cities' && req.method === 'GET') {
    if (req.headers.authorization !== 'Bearer demo-token') return sendJson(res, 401, { error: 'Not signed in.' });
    const list = CITIES[url.searchParams.get('state') || ''] || [];
    return setTimeout(() => sendJson(res, 200, list.map(([id, name]) => ({ id, name }))), 150);
  }

  const pay = /^\/api\/v2\/payments\/([\w-]+)$/.exec(p) || /^\/api\/payments\/([\w-]+)\/status$/.exec(p);
  if (pay && req.method === 'GET') {
    const ref = pay[1];
    const n = (paymentChecks.get(ref) ?? 0) + 1;
    paymentChecks.set(ref, n);
    const done = /^FAIL/i.test(ref) ? 'failed' : /^CANCEL/i.test(ref) ? 'cancelled' : 'paid';
    const status = n <= 2 ? 'pending' : done;
    const amount = Number(url.searchParams.get('amount') || 3412);
    if (p.startsWith('/api/payments/')) {
      const upper = status === 'paid' ? 'SUCCESS' : status.toUpperCase();
      return setTimeout(() => sendJson(res, 200, { ref, status: upper, amount, currency: 'INR' }), 250);
    }
    if (req.headers.authorization !== 'Bearer demo-token') return sendJson(res, 401, { error: 'Not signed in.' });
    return setTimeout(() => sendJson(res, 200, { ref, status, amount, method: 'Card •••• 4242', paidAt: status === 'paid' ? new Date().toISOString() : null }), 250);
  }

  // Static & SPA routes on one port
  if (p === '/' || p === '/index.html') return sendFile(res, path.join(builderRoot, 'index.html'));
  if (p === '/builder.js' || p === '/sandbox-runtime.js') return sendFile(res, path.join(builderRoot, p.slice(1)));

  if (p === '/playground' || p === '/playground.html') return sendFile(res, path.join(gridRoot, 'playground.html'));
  if (p === '/playground.js') return sendFile(res, path.join(gridRoot, 'playground.js'));
  if (p === '/grid') return sendFile(res, path.join(gridRoot, 'index.html'));
  if (p === '/demo.js') return sendFile(res, path.join(gridRoot, 'demo.js'));

  if (p === '/host.js') return sendFile(res, path.join(pagesRoot, 'host.js'));
  if (p.startsWith('/schemas/')) {
    const target = path.join(pagesRoot, decodeURIComponent(p));
    if (!target.startsWith(pagesRoot)) return sendJson(res, 403, { error: 'Forbidden' });
    return sendFile(res, target);
  }
  if (p === '/pages' || p === '/quote' || p === '/payment-success' || p === '/tables' || p.startsWith('/builder/')) {
    return sendFile(res, path.join(pagesRoot, 'index.html'));
  }

  return sendJson(res, 404, { error: 'Not found' });
});

server.listen(PORT, HOST, () => {
  const base = `http://${HOST}:${PORT}`;
  console.log(`FormX running on ${base}/`);
  console.log(`  Builder Studio:  ${base}/`);
  console.log(`  Pages Demo:      ${base}/quote`);
  console.log(`  Playground:      ${base}/playground`);
  console.log(`  Data Sheet Demo: ${base}/grid`);
});
