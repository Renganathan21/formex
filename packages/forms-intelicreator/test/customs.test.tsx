import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { FormSchema } from '@formx/forms-core';
import { createDefaultRegistry, Form, type FormHandle, type FormOptions } from '@formx/forms-react';
import { checkComponent } from '@formx/forms-builder/testing';
import { preloadBuilderEditor } from '@formx/forms-builder';
import { downloadFileComponent, inputPopupComponent, registerInteliCreatorComponents, tableCustomComponent, urlOpenerComponent, type InteliCreatorProviders } from '../src/index.js';

beforeAll(() => preloadBuilderEditor());
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const registry = createDefaultRegistry();
registerInteliCreatorComponents(registry);

const files = [
  { attachmentId: 'f1', originalName: 'invoice.pdf', type: 'application/pdf' },
  { attachmentId: 'f2', originalName: 'a-very-long-spreadsheet-name.xlsx', type: 'xlsx' },
];
const tableRows = [
  { id: 'r1', claimNo: 'C-1', insurer: { id: 7, relateDisplay: 'Acme Re' }, documents: [files[0]] },
  { id: 'r2', claimNo: 'C-2', insurer: { id: 8, name: 'Beta Ins' }, documents: [] },
];

/** The real schema shape: the class versions' schema() output plus what the creator saved. */
const form: FormSchema = {
  components: [
    { type: 'textfield', key: 'policyId', label: 'Policy', input: true },
    { type: 'DownloadFile', key: 'attachments', label: 'Attachments', input: true, multiple: true, tableView: false, redrawOn: 'data' },
    { type: 'TableCustom', key: 'history', label: 'History', input: true, multiple: true, tableView: false, redrawOn: 'data' },
    { type: 'InputPopup', key: 'notes', label: 'Notes', input: true, tableView: false, buttons: ['summarization', 'sentiment-analysis', 'translation', 'unknown'], redrawOn: 'data' },
    { type: 'UrlOpenerComponent', key: 'doc', label: 'Policy document', input: true, tableView: false, apiUrl: '/api/docs', documentType: 'policy', templateName: 'schedule' },
  ],
};
const saved = {
  policyId: 'P-9',
  attachments: files,
  history: tableRows,
  notes: 'The claim was settled quickly. Very happy.',
  doc: { sharePointUrl: 'https://sp.example.com/doc/1', fileId: 'x1' },
};

function mount(data: Record<string, unknown> | undefined, providers: InteliCreatorProviders = {}, options: FormOptions = {}) {
  let handle: FormHandle | null = null;
  render(<Form schema={form} registry={registry} data={data} options={{ ...options, providers: { intelicreator: providers } }} ref={(h) => void (handle = h)} />);
  return () => handle!;
}

describe('IntelliCreator customs: same data as the Form.io class versions', () => {
  it('a saved record loads and submits unchanged, in edit and view mode', async () => {
    for (const readOnly of [false, true]) {
      const h = mount(structuredClone(saved), {}, { readOnly });
      expect(h().engine.getData()).toEqual(saved);
      expect(h().submission.data).toEqual(saved);
      cleanup();
    }
  });

  it('a new record starts with the class versions\' empty values', () => {
    const h = mount(undefined);
    const data = h().engine.getData();
    expect(data.attachments).toEqual([]);
    expect(data.history).toEqual([]);
    expect(data.notes ?? null).toBeNull();
    expect(data.doc ?? null).toBeNull();
  });

  // Known difference: the class versions ignored such a write and kept the old value.
  it('a value of the wrong shape (from a script) is read as empty, never stored as is', async () => {
    const h = mount(structuredClone(saved));
    await act(async () => {
      h().engine.setValue('attachments', 'oops');
      h().engine.setValue('doc', 'oops');
    });
    expect(h().engine.getValue('attachments')).toEqual([]);
    expect(h().engine.getValue('doc') ?? null).toBeNull();
  });

  for (const [def, sample, other] of [
    [downloadFileComponent, files, [files[1]]],
    [tableCustomComponent, tableRows, [tableRows[1]]],
    [inputPopupComponent, 'some text', 'other text'],
    [urlOpenerComponent, { sharePointUrl: 'https://sp.example.com/a' }, { sharePointUrl: 'https://sp.example.com/b' }],
  ] as const) {
    it(`${def.type} passes the component check (renderer, builder, settings, Data Sheet)`, async () => {
      const report = await checkComponent(def, { sample, other, registry });
      expect(report.problems).toEqual([]);
    });
  }
});

describe('DownloadFile', () => {
  it('downloads through the host with the attachment id; a failure is announced', async () => {
    const download = vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('404'));
    mount(structuredClone(saved), { download });
    const region = screen.getByText('Attachments').closest('.vf-field, .formio-component') as HTMLElement;
    await act(async () => fireEvent.click(within(region).getByRole('button', { name: 'Download invoice.pdf' })));
    expect(download).toHaveBeenCalledWith('f1', files[0]);
    expect(screen.queryByRole('alert')).toBeNull();
    await act(async () => fireEvent.click(within(region).getByRole('button', { name: /Download a-very-long/ })));
    expect(screen.getByRole('alert').textContent).toContain('a-very-long-spreadsheet-name.xlsx');
  });

  it('shows "No file found" when the list is empty', () => {
    mount({ attachments: [] });
    expect(screen.getAllByRole('status').some((s) => s.textContent === 'No file found')).toBe(true);
  });
});

describe('TableCustom', () => {
  it('uses the first row\'s keys as columns; lookups show their name; attachment lists are download buttons', () => {
    mount(structuredClone(saved));
    const table = screen.getByRole('table');
    expect(within(table).getAllByRole('columnheader').map((th) => th.textContent)).toEqual(['id', 'claimNo', 'insurer', 'documents']);
    expect(within(table).getByText('Acme Re')).toBeTruthy();
    expect(within(table).getByText('Beta Ins')).toBeTruthy();
    expect(within(table).getByRole('button', { name: 'Download invoice.pdf' })).toBeTruthy();
  });
});

describe('InputPopup', () => {
  it('offers the configured AI buttons and shows the answer in a dialog', async () => {
    const ai = vi.fn().mockResolvedValue('NEGATIVE');
    mount(structuredClone(saved), { ai });
    expect(screen.queryByRole('button', { name: 'Spell check' })).toBeNull();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Sentiment analysis' })));
    expect(ai).toHaveBeenCalledWith('sentiment-analysis', saved.notes);
    const dialog = screen.getByRole('dialog', { name: 'Notes · Sentiment analysis' });
    expect(within(dialog).getByRole('img', { name: 'Negative' })).toBeTruthy();
    expect(document.activeElement).toBe(within(dialog).getByRole('button', { name: 'Close' }));
    fireEvent.keyDown(dialog, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    // Translation sends "text-generation", as the class version did.
    ai.mockResolvedValue('Le sinistre…');
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Translation' })));
    expect(ai).toHaveBeenLastCalledWith('text-generation', saved.notes);
    expect(screen.getByText('Le sinistre…')).toBeTruthy();
  });

  it('asks for a value first, without calling the AI', async () => {
    const ai = vi.fn();
    mount({ notes: '' }, { ai });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Summarization' })));
    expect(ai).not.toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toBe('Please provide a valid input to proceed.');
  });
});

describe('UrlOpenerComponent', () => {
  it('posts the form data to the API with the auth header, stores the answer and opens the link', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ sharePointUrl: 'https://sp.example.com/new', fileId: 'n1' }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const openUrl = vi.fn();
    const h = mount({ policyId: 'P-9' }, { openUrl }, { auth: { token: 'secret-key', scheme: '' } });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Generate' })));
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('/api/docs');
    expect(init.method).toBe('POST');
    expect(init.headers.Authorization).toBe('secret-key');
    expect(JSON.parse(init.body)).toMatchObject({ data: { policyId: 'P-9' }, documentType: 'policy', templateName: 'schedule', sourceKey: 'doc' });
    expect(h().engine.getValue('doc')).toEqual({ sharePointUrl: 'https://sp.example.com/new', fileId: 'n1' });
    expect(openUrl).toHaveBeenCalledWith('https://sp.example.com/new');
    expect(screen.getByText('Ready')).toBeTruthy();
  });

  it('a failed call is announced and keeps the field empty', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('no', { status: 500 })));
    const h = mount({});
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Generate' })));
    expect(screen.getByRole('alert').textContent).toContain('could not be generated');
    expect(h().engine.getValue('doc') ?? null).toBeNull();
  });

  it('never opens a non-http link, and view mode has no Generate button', async () => {
    const openUrl = vi.fn();
    mount({ doc: { sharePointUrl: 'javascript:alert(1)' } }, { openUrl });
    fireEvent.click(screen.getByRole('button', { name: 'Open document' }));
    expect(openUrl).not.toHaveBeenCalled();
    cleanup();
    mount({}, {}, { readOnly: true });
    expect(screen.queryByRole('button', { name: 'Generate' })).toBeNull();
  });
});
