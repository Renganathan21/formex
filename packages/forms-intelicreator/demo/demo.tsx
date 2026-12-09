// Demo: node demo/server.cjs (after npm run demo:build) and open http://127.0.0.1:4190
import { createRoot } from 'react-dom/client';
import { createDefaultRegistry, Form } from '@formx/forms-react';
import { registerInteliCreatorComponents } from '../src/index.js';

const registry = createDefaultRegistry();
registerInteliCreatorComponents(registry);

const files = [
  { attachmentId: 'f1', originalName: 'invoice.pdf' },
  { attachmentId: 'f2', originalName: 'loss-adjuster-report-final-v3.xlsx' },
];

const schema = {
  components: [
    { type: 'DownloadFile', key: 'attachments', label: 'Attachments', input: true, multiple: true },
    { type: 'DownloadFile', key: 'none', label: 'Attachments (none yet)', input: true, multiple: true },
    { type: 'TableCustom', key: 'history', label: 'Claim history', input: true, multiple: true },
    { type: 'InputPopup', key: 'notes', label: 'Adjuster notes', input: true, buttons: ['summarization', 'sentiment-analysis', 'spell-check', 'translation'] },
    { type: 'UrlOpenerComponent', key: 'doc', label: 'Policy schedule', input: true, apiUrl: '/api/docs', documentType: 'policy', templateName: 'schedule' },
    { type: 'UrlOpenerComponent', key: 'doc2', label: 'Endorsement', input: true, apiUrl: '/api/docs' },
  ],
};

const data = {
  attachments: files,
  history: [
    { id: 'r1', claimNo: 'C-1001', status: 'Settled', insurer: { relateDisplay: 'Acme Re' }, documents: [files[0]] },
    { id: 'r2', claimNo: 'C-1002', status: 'Open', insurer: { relateDisplay: 'Beta Insurance' }, documents: [files[1]] },
  ],
  notes: 'Water damage to the ground floor. Claimant was cooperative and the repair quote is reasonable.',
  doc: { sharePointUrl: 'https://contoso.sharepoint.com/sites/policies/Shared%20Documents/P-9-schedule.pdf' },
};

const providers = {
  intelicreator: {
    download: () => new Promise<void>((r) => setTimeout(r, 900)),
    ai: (task: string) => new Promise((r) => setTimeout(() => r(task === 'sentiment-analysis' ? 'POSITIVE' : 'Water damage claim; cooperative claimant; reasonable quote.'), 700)),
    openUrl: (u: string) => console.log('open', u),
  },
};

createRoot(document.getElementById('root')!).render(
  <div style={{ maxWidth: 760, margin: '32px auto', padding: '0 16px' }}>
    <Form schema={schema} registry={registry} data={data} options={{ providers }} />
  </div>,
);
