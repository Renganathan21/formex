/**
 * The demo host: a stand-in for the IntelliCreator app. It knows nothing about quotes or payments.
 * Each route is a page whose whole UI is a form schema (JSON), rendered the way the app renders
 * Form.io today: <Form schema data options={{ sanitize: false }} />. The same JSON opens in the
 * builder at /builder/<page>; edits are kept in this browser and the page renders them.
 */
import { createRoot } from 'react-dom/client';
import { StrictMode, useEffect, useState, useSyncExternalStore } from 'react';
import type { FormSchema } from '@formx/forms-core';
import { AuthContext, builtInComponents, createReactRegistry, Form, NavigateContext } from '@formx/forms-react';
import { FormBuilder } from '@formx/forms-builder';
import { pagesComponents } from '../src/index.js';

const registry = createReactRegistry();
registry.register([...builtInComponents, ...pagesComponents]);

/** The app's API token: sent as Authorization on every request a form makes. */
const auth = { token: () => 'demo-token' };

const PAGES = [
  ['quote', 'Compare quotes'],
  ['payment-success', 'Payment status'],
  ['tables', 'Tables'],
] as const;
type PageName = (typeof PAGES)[number][0];

const subscribe = (cb: () => void) => {
  window.addEventListener('popstate', cb);
  return () => window.removeEventListener('popstate', cb);
};
const useLocation = () => useSyncExternalStore(subscribe, () => location.pathname + location.search, () => '/quote');
function go(url: string) {
  history.pushState(null, '', url);
  window.dispatchEvent(new PopStateEvent('popstate'));
  window.scrollTo({ top: 0 });
}

const savedKey = (name: string) => `formx-pages:${name}`;
function loadSchema(name: PageName): Promise<FormSchema> {
  try {
    const saved = localStorage.getItem(savedKey(name));
    if (saved) return Promise.resolve(JSON.parse(saved) as FormSchema);
  } catch {
    // fall back to the shipped schema
  }
  return fetch(`/schemas/${name}.json`).then((r) => r.json() as Promise<FormSchema>);
}

function useSchema(name: PageName, version: number) {
  const [schema, setSchema] = useState<{ name: string; version: number; form: FormSchema } | null>(null);
  useEffect(() => {
    let live = true;
    void loadSchema(name).then((form) => live && setSchema({ name, version, form }));
    return () => {
      live = false;
    };
  }, [name, version]);
  return schema && schema.name === name && schema.version === version ? schema.form : null;
}

function Page({ name, query }: { name: PageName; query: URLSearchParams }) {
  const schema = useSchema(name, 0);
  // Like the app passing a record's submission: the page's data comes from the URL here.
  const data = Object.fromEntries(query.entries());
  if (!schema) return <p className="host-loading">Loading the page…</p>;
  return (
    <main className="host-page">
      <Form key={name + query.toString()} schema={schema} registry={registry} data={data} options={{ sanitize: false }} />
    </main>
  );
}

function Builder({ name }: { name: PageName }) {
  const [version, setVersion] = useState(0);
  const schema = useSchema(name, version);
  const edited = (() => {
    try {
      return !!localStorage.getItem(savedKey(name));
    } catch {
      return false;
    }
  })();
  return (
    <main className="host-builder">
      <div className="host-builder-bar">
        <span>
          Editing <b>{name}.json</b>. Changes are saved in this browser and the page renders them.
        </span>
        <span className="host-grow" />
        {edited && (
          <button
            type="button"
            className="host-btn"
            onClick={() => {
              localStorage.removeItem(savedKey(name));
              setVersion((v) => v + 1);
            }}
          >
            Reset to the shipped JSON
          </button>
        )}
        <button type="button" className="host-btn host-btn-primary" onClick={() => go(`/${name}`)}>
          Open the page
        </button>
      </div>
      {schema && <FormBuilder key={version} initialForm={schema} registry={registry} onChange={(f) => localStorage.setItem(savedKey(name), JSON.stringify(f))} />}
    </main>
  );
}

function App() {
  const loc = useLocation();
  const url = new URL(loc, location.origin);
  const parts = url.pathname.split('/').filter(Boolean);
  const builder = parts[0] === 'builder';
  const name = ((builder ? parts[1] : parts[0]) ?? 'quote') as PageName;
  const page: PageName = PAGES.some(([n]) => n === name) ? name : 'quote';
  useEffect(() => {
    if (url.pathname === '/') history.replaceState(null, '', '/quote');
    document.title = `${builder ? 'Builder · ' : ''}${PAGES.find(([n]) => n === page)![1]} · FormX Pages`;
  }, [url.pathname, builder, page]);
  const link = (to: string, label: string, on: boolean) => (
    <a
      key={to}
      href={to}
      aria-current={on ? 'page' : undefined}
      onClick={(e) => {
        e.preventDefault();
        go(to);
      }}
    >
      {label}
    </a>
  );
  return (
    <AuthContext value={auth}>
      <NavigateContext value={(to) => go(to)}>
        <header className="host-top">
          <a className="host-brand" href="/quote" onClick={(e) => (e.preventDefault(), go('/quote'))}>
            <svg viewBox="0 0 26 26" aria-hidden="true">
              <rect width="26" height="26" rx="7" fill="#4f46e5" />
              <path d="M7 7h12M7 13h7M7 19h4M15.5 14.5l4 4.5m0-4.5-4 4.5" fill="none" stroke="#fff" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <span className="host-brand-text">FormX Pages</span>
          </a>
          <nav aria-label="Pages">
            {PAGES.map(([n, label]) => link(`/${n}`, label, !builder && page === n))}
            {link(`/builder/${page}`, 'Edit in builder', builder)}
          </nav>
        </header>
        {builder ? <Builder key={page} name={page} /> : <Page name={page} query={url.searchParams} />}
      </NavigateContext>
    </AuthContext>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
