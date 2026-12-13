import { lazy, Suspense, useEffect, useMemo, useRef, useState, type DragEvent, type KeyboardEvent, type MouseEvent, useContext } from 'react';
import { FORM_FEATURES, type ComponentSchema, type FeatureMap, type FormSchema } from '@formx/forms-core';
import { AuthContext, Form, type AuthConfig, type FormHandle, type FormTheme, type ReactComponentRegistry } from '@formx/forms-react';
import { BuilderCanvas, stepsKey, type BuilderAction, type CanvasActions, type Dragged } from './Canvas.js';
import type { EditorPresentation, EditorTab } from './ComponentEditor.js';
import { describe as read, varsOf } from './logic.js';
import { cloneWithNewKeys, sampleDataOf, CONTAINERS, ensureIds, insertAt, newId, stripAddedIds, listOf, moveTo, newComponent, referenceableFields, removeAt, updateAt, walk, type Step, type WalkEntry } from './model.js';
import { FORMX_BUILDER_CSS } from './styles.js';
import { PALETTE_HINTS, paletteIcon } from './palette-icons.js';
import { useSettled } from './settle.js';
import { JSON_PAUSE_MS } from './settle.js';
import { previewFetch, type PreviewCall } from './preview-fetch.js';
import type { BuilderLab, LabScenario } from './lab.js';
import type { BuilderPermissions } from './CodeEditor.js';
import type { FormTemplate } from './templates.js';
import type { CodeOptions } from '@formx/forms-core';

import { IconBookmark, IconChevronDown, IconClose, IconRedo, IconSettings, IconUndo } from '@formx/forms-react';
import { HoistedStyle } from '@formx/forms-react';
// The component editor (most of the builder's code) loads on first use; the builder prefetches it.
type EditorModule = typeof import('./editor-chunk.js');
let editorModule: EditorModule | null = null;
/** Loads the component editor ahead of time (FormBuilder does this when it mounts; tests before rendering). */
export const preloadBuilderEditor = () => import('./editor-chunk.js').then((m) => (editorModule = m));
const LazyEditor = lazy(() => preloadBuilderEditor().then((m) => ({ default: m.ComponentEditor })));
const LazyFeaturesTab = lazy(() => preloadBuilderEditor().then((m) => ({ default: m.FeaturesTab })));
const LazyCssEditor = lazy(() => preloadBuilderEditor().then((m) => ({ default: m.CustomCssEditor })));
const LazyThemeEditor = lazy(() => preloadBuilderEditor().then((m) => ({ default: m.ThemeEditor })));
// Checks, test lab and the save review: loaded when first opened.
const loadLab = () => import('./LabPanels.js');
const LazyChecks = lazy(() => loadLab().then((m) => ({ default: m.ChecksView })));
const LazyLab = lazy(() => loadLab().then((m) => ({ default: m.LabView })));
const LazySaveReview = lazy(() => loadLab().then((m) => ({ default: m.SaveReview })));
const NO_LAB: BuilderLab = { scenarios: [], tests: [] };
// Template gallery and outline: loaded when first opened.
const loadNav = () => import('./Navigator.js');
const LazyGallery = lazy(() => loadNav().then((m) => ({ default: m.TemplateGallery })));
const LazyOutline = lazy(() => loadNav().then((m) => ({ default: m.Outline })));
const LazyPreviewStates = lazy(() => loadNav().then((m) => ({ default: m.PreviewStates })));
// The form wizard (pick elements / describe / template → layout → place → rules → review).
const LazyFormWizard = lazy(() => import('./FormWizard.js').then((m) => ({ default: m.FormWizard })));
/** Preview widths (spec section 10, Device). */
const DEVICES: Array<[string, string, number | null]> = [
  ['desktop', 'Desktop', null],
  ['tablet', 'Tablet (768 px)', 768],
  ['mobile', 'Mobile (375 px)', 375],
];
const TEMPLATES_KEY = 'vb-templates';
const readTemplates = (): FormTemplate[] => {
  try {
    const v = JSON.parse(globalThis.localStorage?.getItem(TEMPLATES_KEY) ?? '[]') as unknown;
    return Array.isArray(v) ? (v as FormTemplate[]) : [];
  } catch {
    return [];
  }
};
const writeTemplates = (list: FormTemplate[]) => {
  try {
    globalThis.localStorage?.setItem(TEMPLATES_KEY, JSON.stringify(list));
  } catch {
    // Storage full or blocked: kept for this session.
  }
};

/**
 * <FormBuilder>: palette → WYSIWYG canvas (the real form view with builder frames) → a
 * component editor in a modal dialog or a right-side overlay panel, plus a live preview on
 * sample data. The builder only edits Form.io JSON.
 */
export interface FormBuilderProps {
  /** Workspace view shown when the builder first opens. */
  initialView?: BuilderView;
  initialForm: FormSchema;
  registry: ReactComponentRegistry;
  /** Data the preview and the rule results start from (a saved submission). */
  sampleData?: Record<string, unknown>;
  /** Where component settings open: a modal dialog (default) or a right-side overlay panel. */
  editor?: EditorPresentation;
  /** Open the settings as soon as a component is dropped (Form.io behaviour). Default true. */
  editOnAdd?: boolean;
  onChange?: (form: FormSchema) => void;
  /**
   * Reusable blocks (no-code components): any component and what is inside it, saved from the
   * canvas (★) and added from the palette like a component. Pass them with onBlocksChange to keep
   * them in your app; without it they are kept in this browser.
   */
  blocks?: SavedBlock[];
  onBlocksChange?: (blocks: SavedBlock[]) => void;
  /** false hides "Save as a reusable block" and the Saved blocks group. Default true. */
  allowBlocks?: boolean;
  /** Builder switches: what the palette offers, which tabs and views show, what users may do. */
  features?: BuilderFeatures;
  /**
   * The API token every request in the builder carries (previews, lookups, a request's Test
   * button). Default: the app's <AuthContext>.
   */
  auth?: AuthConfig;
  /**
   * Save. When given, the builder shows a Save button; it first shows what changed since the last
   * save (a schema diff), the problems the checks find and any behaviour test that now fails.
   */
  onSave?: (form: FormSchema) => void | Promise<void>;
  /**
   * The test lab: scenarios (named preview data with API mocks) and behaviour tests. Builder
   * metadata, kept beside the form, never inside it. Without onLabChange it lives for the session.
   */
  lab?: BuilderLab;
  onLabChange?: (lab: BuilderLab) => void;
  /**
   * Code blocks: who may edit code and who may approve it (Q12: org admins approve). Default:
   * editing allowed, approving not.
   */
  permissions?: BuilderPermissions;
  /**
   * Code blocks in the canvas preview and the live preview: the app's settings (runtimeUrl for
   * React blocks, trusted). The preview always runs unapproved code, marked as a preview.
   */
  code?: CodeOptions;
  /**
   * Templates for the gallery besides the built-in ones: the team's library. Pass them with
   * onTemplatesChange to keep them in your app ("Save this form as a template"); without it they
   * are kept in this browser. An empty form opens the gallery.
   */
  templates?: FormTemplate[];
  onTemplatesChange?: (templates: FormTemplate[]) => void;
}

export type BuilderView = 'builder' | 'split' | 'preview' | 'json' | 'data' | 'rules' | 'checks' | 'lab';

/**
 * Builder switches (Phase 5). Everything is allowed unless switched off. A component can also
 * lock itself: formx.builder = { remove: false, move: false, edit: false, copy: false, json: false }.
 */
export interface BuilderFeatures {
  /** false hides the palette. groups / only list what is offered (group names, component types); hide removes types. */
  palette?: boolean | { groups?: string[]; only?: string[]; hide?: string[] };
  /** Editor tabs hidden for every component. */
  tabs?: { hide?: EditorTab[] };
  /** The Form JSON view, the editor's JSON tab and the {} button. */
  json?: boolean;
  /** Dragging from the palette and on the canvas (click-to-add and ↑ ↓ still work). */
  dragDrop?: boolean;
  /** Moving components at all (drag, ↑ ↓, Alt+arrows). */
  move?: boolean;
  /** Removing components (🗑, Delete key, the editor's Remove). */
  remove?: boolean;
  /** Duplicating (⧉, Ctrl+D). */
  copy?: boolean;
  /** Opening component settings. */
  edit?: boolean;
  /** The "Settings in: dialog / side panel" switch. */
  editorSwitch?: boolean;
  /** Which top views are offered (default: all). */
  views?: BuilderView[];
  /** The "Form settings" dialog (form-wide switches: error summary, submit, wizard buttons, drafts, toasts). */
  formSettings?: boolean;
  /** The template gallery (false: no gallery; "team": only the app's templates, no built-in ones). */
  templates?: boolean | 'team';
  /** The outline panel beside the palette. */
  outline?: boolean;
  /** The form wizard (builds a form from picked elements, a description or a template). */
  wizard?: boolean;
}

/** A reusable block: plain Form.io component JSON with a name for the palette. */
export interface SavedBlock {
  id: string;
  title: string;
  description?: string;
  schema: ComponentSchema;
}

const BLOCKS_KEY = 'vb-blocks';
const readBlocks = (): SavedBlock[] => {
  try {
    const v = JSON.parse(globalThis.localStorage?.getItem(BLOCKS_KEY) ?? '[]') as unknown;
    return Array.isArray(v) ? (v as SavedBlock[]) : [];
  } catch {
    return [];
  }
};
const writeBlocks = (list: SavedBlock[]) => {
  try {
    globalThis.localStorage?.setItem(BLOCKS_KEY, JSON.stringify(list));
  } catch {
    // Storage full or blocked: the blocks stay for this session.
  }
};
/** Saved JSON drops builder ids; new ones are made each time the block is added. */
const withoutIds = (c: ComponentSchema): ComponentSchema => JSON.parse(JSON.stringify(c, (k, v: unknown) => (k === 'id' ? undefined : v))) as ComponentSchema;

type View = BuilderView;

const RECENT_KEY = 'formx-builder-recent';
const CLOSED_KEY = 'formx-builder-closed-groups';
const readList = (key: string): string[] => {
  try {
    const v = JSON.parse(globalThis.localStorage?.getItem(key) ?? '[]') as unknown;
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
};
const writeList = (key: string, list: string[]) => {
  try {
    globalThis.localStorage?.setItem(key, JSON.stringify(list));
  } catch {
    // Storage blocked: remembered for this session only.
  }
};
/** A drag image that reads as the component being added, not a screenshot of the palette button. */
function dragChip(e: DragEvent, title: string) {
  if (typeof document === 'undefined' || !e.dataTransfer.setDragImage) return;
  const chip = document.createElement('div');
  chip.className = 'vb-drag-chip';
  chip.textContent = title;
  document.body.appendChild(chip);
  e.dataTransfer.setDragImage(chip, 12, 14);
  setTimeout(() => chip.remove(), 0);
}

const GROUPS: Array<[string, string]> = [
  ['basic', 'Basic'],
  ['advanced', 'Advanced'],
  ['layout', 'Layout'],
  ['data', 'Data & grids'],
  ['premium', 'Premium'],
  ['custom', 'Custom'],
];


const EMPTY: Record<string, unknown> = {};

const ALL_ON: BuilderFeatures = {};

export function FormBuilder({ initialForm, initialView = 'builder', registry, sampleData = EMPTY, editor = 'modal', editOnAdd = true, onChange, blocks, onBlocksChange, allowBlocks = true, features = ALL_ON, auth, onSave, lab, onLabChange, permissions, code, templates, onTemplatesChange }: FormBuilderProps) {
  const previewOptions = useMemo(() => ({ code: { ...code, enabled: true, preview: true } }), [code]);
  const appAuth = useContext(AuthContext);
  const authValue = auth ?? appAuth;
  const [localBlocks, setLocalBlocks] = useState<SavedBlock[]>(() => blocks ?? readBlocks());
  const blockList = blocks ?? localBlocks;
  const setBlocks = (next: SavedBlock[]) => {
    if (!blocks) {
      setLocalBlocks(next);
      if (!onBlocksChange) writeBlocks(next);
    }
    onBlocksChange?.(next);
  };
  const [naming, setNaming] = useState<{ id: string; title: string; description: string } | null>(null);
  const [formSettings, setFormSettings] = useState<FeatureMap | null>(null);
  const [formCss, setFormCss] = useState('');
  const [settingsTab, setSettingsTab] = useState<'switches' | 'theme' | 'css'>('switches');
  const [formTheme, setFormTheme] = useState<FormTheme>({});
  /** Where a palette click adds: set by opening a tab or clicking an empty area on the canvas. */
  const [target, setTarget] = useState<{ parent: Step[]; label: string } | null>(null);
  const [recent, setRecent] = useState<string[]>(() => readList(RECENT_KEY));
  const [closedGroups, setClosedGroups] = useState<string[]>(() => readList(CLOSED_KEY));
  const searchRef = useRef<HTMLInputElement>(null);
  const canvasRef = useRef<HTMLElement>(null);
  const used = (type: string) => {
    const next = [type, ...recent.filter((t) => t !== type)].slice(0, 6);
    setRecent(next);
    writeList(RECENT_KEY, next);
  };
  const toggleGroup = (g: string) => {
    const next = closedGroups.includes(g) ? closedGroups.filter((x) => x !== g) : [...closedGroups, g];
    setClosedGroups(next);
    writeList(CLOSED_KEY, next);
  };
  // Prefetch the editor while the user looks at the canvas.
  useEffect(() => {
    void preloadBuilderEditor();
  }, []);
  const EditorCmp = editorModule?.ComponentEditor ?? LazyEditor;
  const FeaturesCmp = editorModule?.FeaturesTab ?? LazyFeaturesTab;
  // Ids the builder had to add (Form.io JSON without them): never handed back out (section 18 gate).
  const [addedIds] = useState(() => new Set<string>());
  const [form, setFormState] = useState<FormSchema>(() => ensureIds(initialForm, addedIds));
  const emit = (f: FormSchema) => onChange?.(stripAddedIds(f, addedIds));
  const [past, setPast] = useState<FormSchema[]>([]);
  const [future, setFuture] = useState<FormSchema[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ id: string; tab?: EditorTab; isNew?: boolean } | null>(null);
  const [presentation, setPresentation] = useState<EditorPresentation>(editor);
  const [view, setView] = useState<View>(initialView);
  const [search, setSearch] = useState('');
  const [previewData, setPreviewData] = useState<Record<string, unknown>>(sampleData);
  const [previewMode, setPreviewMode] = useState<'create' | 'edit' | 'view'>('edit');
  const [handle, setHandle] = useState<FormHandle | null>(null);
  const [localTemplates, setLocalTemplates] = useState<FormTemplate[]>(() => templates ?? readTemplates());
  const teamTemplates = templates ?? localTemplates;
  const setTemplates = (next: FormTemplate[]) => {
    if (!templates) {
      setLocalTemplates(next);
      if (!onTemplatesChange) writeTemplates(next);
    }
    onTemplatesChange?.(next);
  };
  // An empty form starts with the gallery (Form.io's "Select a Layout" step).
  const [gallery, setGallery] = useState(() => features.templates !== false && !initialForm.components?.length);
  const [navTab, setNavTab] = useState<'add' | 'outline'>('add');
  const [wizardOpen, setWizardOpen] = useState(false);
  const [device, setDevice] = useState('desktop');
  const deviceWidth = DEVICES.find((d) => d[0] === device)?.[2] ?? null;
  const [localLab, setLocalLab] = useState<BuilderLab>(() => lab ?? NO_LAB);
  const labValue = lab ?? localLab;
  const setLab = (next: BuilderLab) => {
    if (!lab) setLocalLab(next);
    onLabChange?.(next);
  };
  const [scenario, setScenario] = useState<LabScenario | null>(null);
  const [calls, setCalls] = useState<PreviewCall[]>([]);
  // The preview never saves or submits for real: mocks answer first, only GET reaches the API.
  const previewAuth = useMemo<AuthConfig>(
    () => ({ ...authValue, fetch: previewFetch(scenario?.mocks, (c) => setCalls((list) => [...list.slice(-49), c])) }),
    [authValue, scenario],
  );
  const loadScenario = (s: LabScenario | null) => {
    setScenario(s);
    setPreviewData(structuredClone(s ? s.data : sampleData));
    setPreviewMode(s?.mode ?? 'edit');
  };
  /** The form as last saved: what the save review compares with. */
  const [savedForm, setSavedForm] = useState<FormSchema>(() => form);
  const [reviewing, setReviewing] = useState(false);
  const [saving, setSaving] = useState(false);
  const confirmSave = async () => {
    if (!onSave) return;
    setSaving(true);
    try {
      await onSave(stripAddedIds(form, addedIds));
      setSavedForm(form);
      setReviewing(false);
    } finally {
      setSaving(false);
    }
  };
  const drag = useRef<Dragged | null>(null);

  const setForm = (next: FormSchema) => {
    setPast((p) => [...p.slice(-99), form]);
    setFuture([]);
    setFormState(next);
    emit(next);
  };
  const undo = () => {
    const prev = past[past.length - 1];
    if (!prev) return;
    setPast(past.slice(0, -1));
    setFuture([form, ...future]);
    setFormState(prev);
    emit(prev);
  };
  const redo = () => {
    const next = future[0];
    if (!next) return;
    setFuture(future.slice(1));
    setPast([...past, form]);
    setFormState(next);
    emit(next);
  };

  const entries = useMemo(() => walk(form), [form]);
  /** Replaces the form with a template (one undo step brings the old form back). */
  const applyTemplate = (t: FormTemplate) => {
    setForm(ensureIds(structuredClone({ ...t.schema, components: t.schema.components ?? [] })));
    setPreviewData(structuredClone(t.sampleData ?? {}));
    setSelectedId(null);
    setGallery(false);
  };
  const saveAsTemplate = (title: string, description: string) => {
    const schema = JSON.parse(JSON.stringify(stripAddedIds(form, addedIds), (k, v: unknown) => (k === 'id' ? undefined : v))) as FormSchema;
    const { $page: _screen, ...data } = previewData;
    setTemplates([...teamTemplates, { id: newId(), title, ...(description ? { description } : {}), category: 'Team', schema, sampleData: data }]);
  };
  // The preview gets the sample API answers saved on request buttons, under what the user typed.
  const samples = useMemo(() => sampleDataOf(entries), [entries]);
  // Merged once when the samples change (not on every render: the preview form hands its data back
  // through onChange, and a fresh merged object each time would reload it in a loop).
  const [samplesIn, setSamplesIn] = useState<Record<string, unknown> | null>(null);
  if (samplesIn !== samples) {
    setSamplesIn(samples);
    setPreviewData((p) => ({ ...samples, ...p }));
  }
  // The live preview rebuilds once edits pause, not on every change.
  const previewForm = useSettled(form, 250);
  const byId = useMemo(() => new Map(entries.map((e) => [e.c.id as string, e])), [entries]);
  /** Builder switches, then the component's own lock (formx.builder). */
  const can = (id: string, a: BuilderAction): boolean => {
    const own = (byId.get(id)?.c.formx as { builder?: Partial<Record<BuilderAction, boolean>> } | undefined)?.builder;
    if (own?.[a] === false || (a === 'drag' && own?.move === false)) return false;
    if (a === 'drag') return features.dragDrop !== false && features.move !== false;
    return features[a] !== false;
  };
  const selected = selectedId ? (byId.get(selectedId) ?? null) : null;
  const editEntry = editing ? (byId.get(editing.id) ?? null) : null;

  // ------------------------------------------------------------ palette

  const groups = useMemo(() => {
    // Groups a custom component names that the builder does not know come after the built-in ones.
    const extra = new Set<string>();
    for (const type of registry.types()) {
      const g = registry.get(type)?.builder?.group;
      if (g && !GROUPS.some(([k]) => k === g)) extra.add(g);
    }
    return [...GROUPS, ...[...extra].map((g): [string, string] => [g, g.charAt(0).toUpperCase() + g.slice(1)])];
  }, [registry]);

  const pf = typeof features.palette === 'object' ? features.palette : undefined;
  const palette = useMemo(() => {
    const out = new Map<string, Array<{ type: string; title: string }>>();
    // Builder switch: which groups and types are offered.
    const offered = (type: string, group: string) =>
      (!pf?.groups || pf.groups.includes(group)) && (!pf?.only || pf.only.includes(type)) && !pf?.hide?.includes(type) && !(permissions?.editCode === false && (type === 'formxCode' || type === 'formxReact'));
    for (const type of registry.types()) {
      const def = registry.get(type);
      if (!offered(type, def?.builder?.group ?? 'custom')) continue;
      if (!def?.builder) {
        if (type === 'PickListComponent') out.set('custom', [...(out.get('custom') ?? []), { type, title: 'Pick List' }]);
        continue;
      }
      const g = def.builder.group;
      out.set(g, [...(out.get(g) ?? []), { type, title: def.builder.title }]);
    }
    for (const list of out.values()) list.sort((a, b) => (registry.get(a.type)?.builder?.weight ?? 999) - (registry.get(b.type)?.builder?.weight ?? 999));
    return out;
  }, [registry, pf, permissions?.editCode]);

  const addBlockAt = (blockId: string, parent: Step[], index: number) => {
    const b = blockList.find((x) => x.id === blockId);
    if (!b) return;
    const c = cloneWithNewKeys(form, ensureIds({ components: [structuredClone(b.schema)] }).components[0]!);
    c.formx = { ...(c.formx as Record<string, unknown> | undefined), block: b.id };
    setForm(insertAt(form, parent, index, c));
    setSelectedId(c.id as string);
  };

  const addAt = (type: string, title: string, parent: Step[], index: number) => {
    used(type);
    setTarget(null);
    const c = newComponent(form, type, title);
    setForm(insertAt(form, parent, index, c));
    setSelectedId(c.id as string);
    if (editOnAdd) setEditing({ id: c.id as string, isNew: true });
  };

  /** The tab open on the canvas for a tabs component (the form view keeps it; read from the page). */
  const openTabOf = (id: string): number => {
    const tabs = canvasRef.current?.querySelector(`[data-vb-id="${id.replace(/["\\]/g, '\\$&')}"] [role="tablist"]`)?.children;
    const i = tabs ? [...tabs].findIndex((t) => t.getAttribute('aria-selected') === 'true') : -1;
    return Math.max(i, 0);
  };
  /** Where a palette click adds (click handlers only: for a selected tabs component it reads which tab is open). */
  const placement = (): { parent: Step[]; index: number; label: string } => {
    if (target) return { parent: target.parent, index: listOf(form, target.parent).length, label: target.label };
    if (selected) {
      const c = selected.c;
      const title = String(c.label ?? c.title ?? c.legend ?? c.key);
      if (c.type === 'tabs') {
        const i = openTabOf(c.id as string);
        const p = [...selected.at.parent, { index: selected.at.index, slot: `tabs.${i}` }];
        const tab = ((c.components ?? []) as unknown as Array<{ label?: string }>)[i]?.label ?? `Tab ${i + 1}`;
        return { parent: p, index: listOf(form, p).length, label: `in the "${tab}" tab of ${title}` };
      }
      if (CONTAINERS.has(c.type)) {
        const p = [...selected.at.parent, { index: selected.at.index, slot: 'components' }];
        return { parent: p, index: listOf(form, p).length, label: `inside ${title}` };
      }
      return { parent: selected.at.parent, index: selected.at.index + 1, label: `after ${title}` };
    }
    return { parent: [], index: form.components.length, label: 'at the end of the form' };
  };

  const addBlockByClick = (blockId: string) => {
    const at = placement();
    setTarget(null);
    addBlockAt(blockId, at.parent, at.index);
  };

  const saveNamed = () => {
    const e = naming ? byId.get(naming.id) : undefined;
    if (!naming || !e || !naming.title.trim()) return;
    const block: SavedBlock = { id: `blk-${Date.now().toString(36)}`, title: naming.title.trim(), schema: withoutIds(e.c), ...(naming.description.trim() ? { description: naming.description.trim() } : {}) };
    setBlocks([...blockList, block]);
    setNaming(null);
  };

  /** Click-to-add: after the selected component, or inside it when it is a container. */
  const addByClick = (type: string, title: string) => {
    const at = placement();
    addAt(type, title, at.parent, at.index);
  };

  // ------------------------------------------------------------ canvas actions

  const actions: CanvasActions = {
    can,
    select: (id) => {
      setSelectedId(id);
      setTarget(null);
    },
    target: (parent, label) => setTarget({ parent, label }),
    edit: (id, tab) => {
      if (!can(id, tab === 'json' ? 'json' : 'edit')) return;
      setSelectedId(id);
      setEditing({ id, ...(tab ? { tab } : {}) });
    },
    copy: (id) => {
      const e = byId.get(id);
      if (!e || !can(id, 'copy')) return;
      const copy = cloneWithNewKeys(form, e.c);
      setForm(insertAt(form, e.at.parent, e.at.index + 1, copy));
      setSelectedId(copy.id as string);
    },
    ...(allowBlocks
      ? {
          saveBlock: (id: string) => {
            const e = byId.get(id);
            if (e) setNaming({ id, title: String(e.c.label ?? e.c.title ?? e.c.legend ?? e.c.key), description: '' });
          },
        }
      : {}),
    remove: (id) => {
      const e = byId.get(id);
      if (!e || !can(id, 'remove')) return;
      setForm(removeAt(form, e.at));
      if (selectedId === id) setSelectedId(null);
    },
    moveBy: (id, delta) => {
      const e = byId.get(id);
      if (!e || !can(id, 'move')) return;
      const len = listOf(form, e.at.parent).length;
      const to = e.at.index + delta;
      if (to < 0 || to >= len) return;
      setForm(moveTo(form, e.at, e.at.parent, delta > 0 ? to + 1 : to));
    },
    drop: (parent, index) => {
      const d = drag.current;
      drag.current = null;
      if (!d) return;
      const len = listOf(form, parent).length;
      if (d.kind === 'new') return addAt(d.type, d.title, parent, Math.min(index, len));
      if (d.kind === 'block') return addBlockAt(d.id, parent, Math.min(index, len));
      const moved = listOf(form, d.at.parent)[d.at.index]?.id as string | undefined;
      setForm(moveTo(form, d.at, parent, Math.min(index, len + 1)));
      if (moved) setSelectedId(moved);
    },
    dragging: () => drag.current,
    startMove: (at) => {
      drag.current = { kind: 'move', at };
    },
    endDrag: () => {
      drag.current = null;
    },
  };

  const onCanvasKey = (e: KeyboardEvent) => {
    const mod = e.ctrlKey || e.metaKey;
    const k = e.key.toLowerCase();
    if (mod && k === 'z' && !e.shiftKey) {
      e.preventDefault();
      undo();
    } else if (mod && (k === 'y' || (k === 'z' && e.shiftKey))) {
      e.preventDefault();
      redo();
    } else if (mod && k === 'd' && selectedId && can(selectedId, 'copy')) {
      e.preventDefault();
      actions.copy(selectedId);
    } else if (e.key === 'Escape') setSelectedId(null);
  };

  // "/" jumps to the palette search (unless typing somewhere).
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      if (!searchRef.current) return;
      e.preventDefault();
      searchRef.current.focus();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  // ------------------------------------------------------------ preview ↔ selection

  const onPreviewClick = (ev: MouseEvent) => {
    const el = (ev.target as HTMLElement).closest('[data-path]') as HTMLElement | null;
    const path = el?.dataset.path?.replace(/\[\d+\]/g, '');
    if (!path) return;
    const hit = entries.find((x) => x.tplPath === path);
    if (hit) setSelectedId(hit.c.id as string);
  };

  const formClasses = useMemo(() => [...new Set(entries.flatMap((e) => String(e.c.customClass ?? '').split(/\s+/).filter(Boolean)))].sort(), [entries]);
  const labelOfRef = (ref: string) => entries.find((x) => `data.${x.path}` === ref || `row.${x.path}` === ref)?.c.label?.toString() ?? ref;
  const filtered = (list: Array<{ type: string; title: string }>) => {
    const words = search.toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return list;
    return list.filter((x) => {
      const text = `${x.title} ${x.type} ${PALETTE_HINTS[x.type] ?? ''}`.toLowerCase();
      return words.every((w) => text.includes(w));
    });
  };
  const allItems = groups.flatMap(([g]) => palette.get(g) ?? []);
  const matches = search ? filtered(allItems) : [];
  const recentItems = recent.map((t) => allItems.find((x) => x.type === t)).filter((x): x is { type: string; title: string } => !!x);
  // The same rules as placement(), without reading the page (render must not touch the canvas DOM).
  const selTitle = selected ? String(selected.c.label ?? selected.c.title ?? selected.c.legend ?? selected.c.key) : '';
  const where = target
    ? target.label
    : !selected
      ? 'at the end of the form'
      : selected.c.type === 'tabs'
        ? `in the open tab of ${selTitle}`
        : `${CONTAINERS.has(selected.c.type) ? 'inside' : 'after'} ${selTitle}`;
  const palItem = (item: { type: string; title: string }) => (
    <button
      key={item.type}
      type="button"
      className="vb-pal-item"
      draggable={dragOn}
      onDragStart={(e) => {
        drag.current = { kind: 'new', type: item.type, title: item.title };
        e.dataTransfer.effectAllowed = 'copy';
        e.dataTransfer.setData('text/plain', item.type);
        dragChip(e, item.title);
      }}
      onDragEnd={() => {
        drag.current = null;
      }}
      onClick={() => addByClick(item.type, item.title)}
      title={`${PALETTE_HINTS[item.type] ? `${PALETTE_HINTS[item.type]}. ` : ''}Drag onto the form, or click to add ${where}`}
    >
      <span className="vb-type-icon" aria-hidden="true">
        {paletteIcon(item.type, registry.get(item.type)?.builder?.icon)}
      </span>
      <span className="vb-pal-title">{item.title}</span>
    </button>
  );
  const showPalette = (view === 'builder' || view === 'split') && features.palette !== false;
  const dragOn = features.dragDrop !== false && features.move !== false;
  const views = (
    [
      ['builder', 'Builder'],
      ['split', 'Builder + Preview'],
      ['preview', 'Preview'],
      ['rules', 'Rules'],
      ['checks', 'Checks'],
      ['lab', 'Test lab'],
      ['json', 'Form JSON'],
      ['data', 'Submission'],
    ] as Array<[View, string]>
  ).filter(([v]) => (!features.views || features.views.includes(v)) && (v !== 'json' || features.json !== false));
  const hiddenTabs = useMemo(() => [...(features.tabs?.hide ?? []), ...(features.json === false ? (['json'] as EditorTab[]) : [])], [features.tabs?.hide, features.json]);

  return (
    <AuthContext.Provider value={authValue}>
    <div className="vb-root">
      <HoistedStyle id="formx-builder" css={FORMX_BUILDER_CSS} />
      <header className="vb-top">
        <div className="vb-brand">
          <span className="vb-logo" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
              <path d="M5 6h14M5 12h8M5 18h5M15 13l4 5m0-5-4 5" />
            </svg>
          </span>
          <span className="vb-brand-text">FormX</span>
          <span className="vb-brand-badge">Studio</span>
        </div>
        <div className="vb-views" role="tablist" aria-label="View">
          {views.map(([v, label]) => (
            <button key={v} type="button" role="tab" aria-selected={view === v} className={`vb-view${view === v ? ' vb-view-on' : ''}`} onClick={() => setView(v)}>
              {label}
            </button>
          ))}
        </div>
        <div className="vb-top-actions">
          {features.editorSwitch !== false && <label className="vb-top-setting" title="Where component settings open">
            Settings in
            <select className="vb-input vb-small" value={presentation} onChange={(e) => setPresentation(e.target.value as EditorPresentation)} aria-label="Open component settings in">
              <option value="modal">a dialog</option>
              <option value="drawer">a side panel</option>
            </select>
          </label>}
          {features.wizard !== false && (
            <button type="button" className="vb-btn" onClick={() => setWizardOpen(true)}>
              Form wizard
            </button>
          )}
          {features.templates !== false && (
            <button type="button" className="vb-btn" onClick={() => setGallery(true)}>
              Templates
            </button>
          )}
          {features.formSettings !== false && (
            <button
              type="button"
              className="vb-btn"
              onClick={() => {
                setFormCss(String((form.formx as { css?: unknown } | undefined)?.css ?? ''));
                setFormTheme({ ...(((form.formx as { theme?: FormTheme } | undefined)?.theme) ?? {}) });
                setFormSettings({ ...(((form.formx as { features?: { form?: FeatureMap } } | undefined)?.features?.form) ?? {}) });
              }}
            >
              <IconSettings /> Form settings
            </button>
          )}
          <button type="button" className="vb-btn" onClick={undo} disabled={!past.length} title="Undo (Ctrl+Z)" aria-label="Undo">
            <IconUndo />
          </button>
          <button type="button" className="vb-btn" onClick={redo} disabled={!future.length} title="Redo (Ctrl+Y)" aria-label="Redo">
            <IconRedo />
          </button>
          {onSave && (
            <button type="button" className="vb-btn vb-primary" onClick={() => setReviewing(true)}>
              Save
            </button>
          )}
        </div>
      </header>

      <div className={`vb-main vb-main-${view}`}>
        {showPalette && (
          <aside className="vb-palette" aria-label="Components">
            {features.outline !== false && (
              <div className="vb-nav-tabs" role="tablist" aria-label="Side panel">
                <button type="button" role="tab" aria-selected={navTab === 'add'} className={`vb-nav-tab${navTab === 'add' ? ' vb-nav-tab-on' : ''}`} onClick={() => setNavTab('add')}>
                  Add
                </button>
                <button type="button" role="tab" aria-selected={navTab === 'outline'} className={`vb-nav-tab${navTab === 'outline' ? ' vb-nav-tab-on' : ''}`} onClick={() => setNavTab('outline')}>
                  Outline
                </button>
              </div>
            )}
            {navTab === 'outline' && features.outline !== false ? (
              <Suspense fallback={null}>
                <LazyOutline
                  entries={entries}
                  selectedId={selectedId}
                  labelOfType={(t) => registry.get(t)?.builder?.title ?? t}
                  onSelect={(id) => {
                    setSelectedId(id);
                    canvasRef.current?.querySelector(`[data-vb-id="${id.replace(/["\\]/g, '\\$&')}"]`)?.scrollIntoView?.({ block: 'nearest' });
                  }}
                  onEdit={(id) => actions.edit(id)}
                />
              </Suspense>
            ) : (
            <>
            <div className="vb-pal-search">
              <input
                ref={searchRef}
                className="vb-input"
                type="search"
                placeholder="Search components  ( / )"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && matches[0]) {
                    e.preventDefault();
                    addByClick(matches[0].type, matches[0].title);
                    setSearch('');
                  } else if (e.key === 'Escape' && search) {
                    e.stopPropagation();
                    setSearch('');
                  }
                }}
                aria-label="Search components"
                aria-describedby="vb-pal-where"
              />
              {search && <span className="vb-muted vb-pal-count">{matches.length ? `${matches.length} found · Enter adds the first` : ''}</span>}
            </div>
            <p id="vb-pal-where" className="vb-pal-where" aria-live="polite">
              Click adds <b>{where}</b>
              {(target || selected) && (
                <button
                  type="button"
                  className="vb-link"
                  onClick={() => {
                    setTarget(null);
                    setSelectedId(null);
                  }}
                >
                  reset
                </button>
              )}
            </p>
            {search && !matches.length && <p className="vb-muted vb-pal-empty">No component matches "{search}".</p>}
            {!search && recentItems.length > 0 && (
              <section className="vb-group" aria-label="Recently used">
                <div className="vb-group-title vb-group-static">Recently used</div>
                <div className="vb-group-items">{recentItems.map(palItem)}</div>
              </section>
            )}
            {groups.filter(([g]) => filtered(palette.get(g) ?? []).length).map(([g, label]) => {
              const open = !!search || !closedGroups.includes(g);
              const list = filtered(palette.get(g) ?? []);
              return (
                <section key={g} className="vb-group">
                  <button type="button" className="vb-group-title vb-group-toggle" aria-expanded={open} onClick={() => toggleGroup(g)} disabled={!!search}>
                    <span>{label}</span>
                    <span className="vb-muted vb-group-n">{list.length}</span>
                    <IconChevronDown />
                  </button>
                  {open && <div className="vb-group-items">{list.map(palItem)}</div>}
                </section>
              );
            })}
            {allowBlocks && blockList.length > 0 && (
              <section className="vb-group" aria-label="Saved blocks">
                <div className="vb-group-title">Saved blocks</div>
                <div className="vb-group-items">
                  {blockList
                    .filter((b) => !search || `${b.title} ${b.description ?? ''}`.toLowerCase().includes(search.toLowerCase()))
                    .map((b) => (
                      <div key={b.id} className="vb-pal-block">
                        <button
                          type="button"
                          className="vb-pal-item"
                          draggable={dragOn}
                          onDragStart={(e) => {
                            drag.current = { kind: 'block', id: b.id };
                            e.dataTransfer.effectAllowed = 'copy';
                            e.dataTransfer.setData('text/plain', b.title);
                            dragChip(e, b.title);
                          }}
                          onDragEnd={() => {
                            drag.current = null;
                          }}
                          onClick={() => addBlockByClick(b.id)}
                          title={b.description || `Add the "${b.title}" block`}
                        >
                          <span className="vb-type-icon" aria-hidden="true">
                            <IconBookmark />
                          </span>
                          <span className="vb-pal-title">{b.title}</span>
                        </button>
                        <button
                          type="button"
                          className="vb-icon-btn vb-small"
                          aria-label={`Delete the saved block ${b.title}`}
                          title="Delete this saved block"
                          onClick={() => setBlocks(blockList.filter((x) => x.id !== b.id))}
                        >
                          <IconClose />
                        </button>
                      </div>
                    ))}
                </div>
              </section>
            )}
            </>
            )}
          </aside>
        )}

        {(view === 'builder' || view === 'split') && (
          <main
            ref={canvasRef}
            className="vb-canvas"
            aria-label="Form canvas"
            onClick={() => {
              setSelectedId(null);
              setTarget(null);
            }}
            onKeyDown={onCanvasKey}
            // Long forms: dragging near the top or bottom edge scrolls the canvas.
            onDragOver={(e) => {
              const box = e.currentTarget.getBoundingClientRect();
              const edge = 56;
              if (e.clientY < box.top + edge) e.currentTarget.scrollBy({ top: -Math.ceil((box.top + edge - e.clientY) / 3) });
              else if (e.clientY > box.bottom - edge) e.currentTarget.scrollBy({ top: Math.ceil((e.clientY - (box.bottom - edge)) / 3) });
            }}
          >
            <div className="vb-canvas-page">
              <BuilderCanvas form={form} entries={entries} registry={registry} selectedId={selectedId} actions={actions} targetKey={target ? stepsKey(target.parent) : null} />
            </div>
          </main>
        )}

        {(view === 'split' || view === 'preview') && (
          <section className="vb-preview" aria-label="Live preview">
            <div className="vb-preview-bar">
              <b>Live preview</b>
              <span className="vb-muted">real form view and engine, sample data</span>
              <select className="vb-input vb-small" value={previewMode} onChange={(e) => setPreviewMode(e.target.value as typeof previewMode)} aria-label="Preview mode">
                <option value="create">create</option>
                <option value="edit">edit</option>
                <option value="view">view</option>
              </select>
              {labValue.scenarios.length > 0 && (
                <select
                  className="vb-input vb-small"
                  value={scenario?.id ?? ''}
                  onChange={(e) => loadScenario(labValue.scenarios.find((x) => x.id === e.target.value) ?? null)}
                  aria-label="Scenario"
                >
                  <option value="">sample data</option>
                  {labValue.scenarios.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.name}
                    </option>
                  ))}
                </select>
              )}
              <select className="vb-input vb-small" value={device} onChange={(e) => setDevice(e.target.value)} aria-label="Device">
                {DEVICES.map(([v, label]) => (
                  <option key={v} value={v}>
                    {label}
                  </option>
                ))}
              </select>
              <Suspense fallback={null}>
                <LazyPreviewStates form={previewForm} data={previewData} onData={setPreviewData} />
              </Suspense>
              <button type="button" className="vb-btn vb-small" onClick={() => loadScenario(scenario)}>
                Reset data
              </button>
            </div>
            <div className="vb-preview-body" onClickCapture={view === 'split' ? onPreviewClick : undefined}>
              <div className={`vb-device${deviceWidth ? ' vb-device-framed' : ''}`} style={deviceWidth ? { width: deviceWidth } : undefined} data-device={device}>
                <AuthContext.Provider value={previewAuth}>
                  <Form key={`${previewMode}:${scenario?.id ?? ''}`} schema={previewForm} registry={registry} mode={previewMode} data={previewData} options={previewOptions} ref={setHandle} onChange={(d) => setPreviewData(d)} />
                </AuthContext.Provider>
              </div>
            </div>
          </section>
        )}

        {view === 'rules' && <RulesOverview entries={entries} labelOf={labelOfRef} onPick={(id) => actions.edit(id)} />}
        {view === 'checks' && (
          <Suspense fallback={null}>
            <LazyChecks form={form} selectedId={selectedId} onPick={(id) => actions.edit(id)} onSelect={setSelectedId} />
          </Suspense>
        )}
        {view === 'lab' && (
          <Suspense fallback={null}>
            <LazyLab form={form} lab={labValue} onLab={setLab} previewData={previewData} previewMode={previewMode} activeScenario={scenario?.id ?? null} onLoadScenario={loadScenario} calls={calls} />
          </Suspense>
        )}
        {view === 'json' && (
          <section className="vb-jsonview">
            <FormJsonEditor form={stripAddedIds(form, addedIds)} onApply={(next) => setForm(ensureIds(next, addedIds, new Map(entries.filter((e) => addedIds.has(String(e.c.id))).map((e) => [`${e.c.type}:${String(e.c.key ?? '')}`, String(e.c.id)]))))} />
          </section>
        )}
        {view === 'data' && (
          <section className="vb-jsonview">
            <div className="vb-preview-bar">
              <b>Submission data</b>
              <span className="vb-muted">the preview's current data{handle ? '' : ' (sample data until the preview is opened)'}</span>
            </div>
            <pre className="vb-pre vb-pre-big">{JSON.stringify({ data: previewData }, null, 2)}</pre>
          </section>
        )}
      </div>

      {wizardOpen && (
        <Suspense fallback={null}>
          <LazyFormWizard
            registry={registry}
            templates={teamTemplates}
            current={stripAddedIds(form, addedIds)}
            onClose={() => setWizardOpen(false)}
            onCreate={(built, how) => {
              const next = how === 'append' ? { ...form, components: [...form.components, ...ensureIds(built).components] } : ensureIds(built);
              setForm(next);
              setSelectedId(null);
              setWizardOpen(false);
              setGallery(false);
            }}
          />
        </Suspense>
      )}
      {gallery && (
        <Suspense fallback={null}>
          <LazyGallery
            team={teamTemplates}
            builtIns={features.templates !== 'team'}
            onUse={applyTemplate}
            {...(features.wizard !== false ? { onWizard: () => { setGallery(false); setWizardOpen(true); } } : {})}
            onClose={() => setGallery(false)}
            onDeleteTeam={(id) => setTemplates(teamTemplates.filter((t) => t.id !== id))}
            {...(!templates || onTemplatesChange ? { onSaveCurrent: saveAsTemplate } : {})}
            canSaveCurrent={form.components.length > 0}
          />
        </Suspense>
      )}
      {reviewing && (
        <Suspense fallback={null}>
          <LazySaveReview before={savedForm} after={form} lab={labValue} saving={saving} onCancel={() => setReviewing(false)} onConfirm={() => void confirmSave()} />
        </Suspense>
      )}
      {formSettings && (
        <div className="vb-backdrop" onMouseDown={(e) => e.target === e.currentTarget && setFormSettings(null)}>
          <div className="vb-modal vb-modal-medium" role="dialog" aria-modal="true" aria-label="Form settings" onKeyDown={(e) => e.key === 'Escape' && setFormSettings(null)}>
            <header className="vb-ed-head">
              <div className="vb-ed-title">Form settings</div>
              <button type="button" className="vb-icon-btn" aria-label="Close" onClick={() => setFormSettings(null)}>
                <IconClose />
              </button>
            </header>
            <div className="vb-tabs vb-settings-tabs" role="tablist" aria-label="Form settings">
              {(
                [
                  ['switches', 'Switches'],
                  ['theme', 'Theme'],
                  ['css', 'Custom CSS'],
                ] as const
              ).map(([k, label]) => (
                <button key={k} type="button" role="tab" aria-selected={settingsTab === k} className={`vb-tab${settingsTab === k ? ' vb-tab-on' : ''}`} onClick={() => setSettingsTab(k)}>
                  {label}
                </button>
              ))}
            </div>
            <div className="vb-ed-body">
              <Suspense fallback={<p className="vb-muted">Loading…</p>}>
              {settingsTab === 'theme' ? (
                <LazyThemeEditor value={formTheme} onChange={setFormTheme} />
              ) : settingsTab === 'css' ? (
                <LazyCssEditor value={formCss} onChange={setFormCss} classes={formClasses} />
              ) : (
              <FeaturesCmp
                c={{ type: 'form', key: 'form', input: false, formx: { features: formSettings } } as ComponentSchema}
                set={(patch) => setFormSettings({ ...((patch.formx as { features?: FeatureMap } | undefined)?.features ?? {}) })}
                ctx={{ fields: referenceableFields(form), engine: null, evalPath: '', keyTaken: () => false, rowSiblings: [], inGrid: false }}
                descriptors={FORM_FEATURES}
              />
              )}
              </Suspense>
            </div>
            <footer className="vb-ed-foot">
              <span className="vb-muted vb-grow">{settingsTab === 'css' ? 'Saved in the form JSON under formx.css' : settingsTab === 'theme' ? 'Saved in the form JSON under formx.theme' : 'Saved in the form JSON under formx.features.form'}</span>
              <button type="button" className="vb-btn" onClick={() => setFormSettings(null)}>
                Cancel
              </button>
              <button
                type="button"
                className="vb-btn vb-primary"
                onClick={() => {
                  const formx = { ...((form.formx as Record<string, unknown> | undefined) ?? {}) };
                  const all = { ...((formx.features as Record<string, unknown> | undefined) ?? {}) };
                  if (Object.keys(formSettings).length) all.form = formSettings;
                  else delete all.form;
                  if (Object.keys(all).length) formx.features = all;
                  else delete formx.features;
                  if (Object.keys(formTheme).length) formx.theme = formTheme;
                  else delete formx.theme;
                  if (formCss.trim()) formx.css = formCss;
                  else delete formx.css;
                  setForm({ ...form, formx: (Object.keys(formx).length ? formx : undefined) as never });
                  setFormSettings(null);
                }}
              >
                Save
              </button>
            </footer>
          </div>
        </div>
      )}

      {naming && (
        <div className="vb-backdrop" onMouseDown={(e) => e.target === e.currentTarget && setNaming(null)}>
          <form
            className="vb-modal vb-modal-small"
            role="dialog"
            aria-modal="true"
            aria-label="Save as a reusable block"
            onSubmit={(e) => {
              e.preventDefault();
              saveNamed();
            }}
            onKeyDown={(e) => e.key === 'Escape' && setNaming(null)}
          >
            <header className="vb-ed-head">
              <div className="vb-ed-title">Save as a reusable block</div>
            </header>
            <div className="vb-ed-body">
              <p className="vb-hint">The component and everything inside it, with all its settings and rules, appear under Saved blocks in the palette.</p>
              <label className="vb-row">
                <span className="vb-row-label">Name</span>
                <input className="vb-input" autoFocus value={naming.title} onChange={(e) => setNaming({ ...naming, title: e.target.value })} />
              </label>
              <label className="vb-row">
                <span className="vb-row-label">Description (optional)</span>
                <input className="vb-input" value={naming.description} onChange={(e) => setNaming({ ...naming, description: e.target.value })} />
              </label>
            </div>
            <footer className="vb-ed-foot">
              <span className="vb-grow" />
              <button type="button" className="vb-btn" onClick={() => setNaming(null)}>
                Cancel
              </button>
              <button type="submit" className="vb-btn vb-primary" disabled={!naming.title.trim()}>
                Save block
              </button>
            </footer>
          </form>
        </div>
      )}

      {editing && editEntry && (
        <Suspense fallback={null}>
        <EditorCmp
          key={`${editing.id}:${editing.tab ?? ''}`}
          entry={editEntry}
          form={form}
          registry={registry}
          sampleData={previewData}
          presentation={presentation}
          {...(editing.tab ? { initialTab: editing.tab } : {})}
          {...(editing.isNew ? { isNew: true } : {})}
          onPresentationChange={setPresentation}
          hiddenTabs={hiddenTabs}
          allowRemove={can(editing.id, 'remove')}
          allowSwitch={features.editorSwitch !== false}
          {...(permissions ? { permissions } : {})}
          onSave={(next) => {
            setForm(updateAt(form, editEntry.at, next));
            setEditing(null);
          }}
          onCancel={() => {
            // Cancelling a just-dropped component removes it again, with no undo step left behind.
            if (editing.isNew) {
              setFormState(removeAt(form, editEntry.at));
              setPast((p) => p.slice(0, -1));
              setSelectedId(null);
              emit(removeAt(form, editEntry.at));
            }
            setEditing(null);
          }}
          onRemove={() => {
            setForm(removeAt(form, editEntry.at));
            setSelectedId(null);
            setEditing(null);
          }}
        />
        </Suspense>
      )}
    </div>
    </AuthContext.Provider>
  );
}

/** Every calculation, condition and logic rule in the form, as one readable list. */
function RulesOverview({ entries, labelOf, onPick }: { entries: WalkEntry[]; labelOf: (r: string) => string; onPick: (id: string) => void }) {
  const items = entries.flatMap((e) => {
    const out: Array<{ id: string; who: string; kind: string; text: string; reads: string[] }> = [];
    const who = String(e.c.label ?? e.c.title ?? e.c.key);
    const cv = e.c.calculateValue as unknown;
    if (cv) out.push({ id: e.c.id as string, who, kind: 'ƒx Calculated', text: typeof cv === 'string' ? `JavaScript: ${cv.split('\n')[0]!.slice(0, 90)}` : read(cv, labelOf), reads: typeof cv === 'string' ? [] : [...varsOf(cv)] });
    const cj = (e.c.conditional as { json?: unknown; when?: string; eq?: unknown } | undefined) ?? {};
    if (cj.json) out.push({ id: e.c.id as string, who, kind: '👁 Shown when', text: read(cj.json, labelOf), reads: [...varsOf(cj.json)] });
    else if (cj.when) out.push({ id: e.c.id as string, who, kind: '👁 Shown when', text: `${cj.when} = ${String(cj.eq)} (legacy)`, reads: [`data.${cj.when}`] });
    if (e.c.customConditional) out.push({ id: e.c.id as string, who, kind: '👁 Shown when', text: 'JavaScript', reads: [] });
    for (const r of e.c.logic ?? []) {
      const acts = (r.actions ?? []).map((a) => (a.type === 'property' ? `${a.property?.label} = ${String(a.state ?? a.text)}` : 'set value')).join(', ');
      out.push({ id: e.c.id as string, who, kind: '⚡ Logic', text: `${r.name ?? 'rule'}: ${r.trigger?.type === 'json' ? read(r.trigger.json, labelOf) : (r.trigger?.type ?? '')} → ${acts}`, reads: r.trigger?.type === 'json' ? [...varsOf(r.trigger.json)] : [] });
    }
    return out;
  });
  return (
    <section className="vb-rules">
      <div className="vb-preview-bar">
        <b>Rules in this form</b>
        <span className="vb-muted">{items.length} rules · click one to edit its component</span>
      </div>
      <div className="vb-rules-list">
        {items.map((it, i) => (
          <button key={i} type="button" className="vb-rule-item" onClick={() => onPick(it.id)}>
            <span className="vb-rule-kind">{it.kind}</span>
            <span className="vb-rule-who">{it.who}</span>
            <span className="vb-rule-text">{it.text}</span>
            {it.reads.length > 0 && <span className="vb-muted">reads {it.reads.join(', ')}</span>}
          </button>
        ))}
      </div>
    </section>
  );
}

/**
 * The whole form as JSON, editable. Checked and applied once typing pauses (or on leaving the
 * box); while it does not parse, the builder keeps the last good form.
 */
function FormJsonEditor({ form, onApply }: { form: FormSchema; onApply: (f: FormSchema) => void }) {
  const text = useMemo(() => JSON.stringify(form, null, 2), [form]);
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState('');
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const apply = (t: string) => {
    try {
      const next = JSON.parse(t) as FormSchema;
      if (!next || typeof next !== 'object' || !Array.isArray(next.components)) throw new Error('A form needs a "components" list.');
      setError('');
      setDraft(null);
      onApply(next);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };
  return (
    <>
      <div className="vb-preview-bar">
        <b>Form JSON</b>
        <span className="vb-muted">Form.io-compatible; JSON Logic stored as plain objects. Edits apply when you pause typing.</span>
      </div>
      <textarea
        className="vb-input vb-mono vb-pre-big vb-json-edit"
        spellCheck={false}
        aria-label="Form JSON"
        value={draft ?? text}
        onChange={(e) => {
          const t = e.target.value;
          setDraft(t);
          clearTimeout(timer.current);
          timer.current = setTimeout(() => apply(t), JSON_PAUSE_MS);
        }}
        onBlur={() => {
          if (draft === null) return;
          clearTimeout(timer.current);
          apply(draft);
        }}
      />
      {error && (
        <div className="vb-error" role="alert">
          {error}
        </div>
      )}
    </>
  );
}
