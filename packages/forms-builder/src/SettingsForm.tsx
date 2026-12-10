import { useMemo, useState } from 'react';
import { getIn, parsePath, setIn, unsetIn, type ComponentRegistry, type ComponentSchema } from '@formx/forms-core';
import { Form, type EditFormSpec, type EditFormTab, type ReactComponentDefinition, type ReactComponentRegistry } from '@formx/forms-react';

/** The built-in editor tabs a component's editForm can add fields to or hide. */
export const BUILT_IN_TABS = ['display', 'data', 'validation', 'api', 'conditional', 'logic', 'layout'] as const;
type BuiltIn = (typeof BUILT_IN_TABS)[number];

/**
 * A component's settings description, normalised. Takes our EditFormSpec, or what a Form.io
 * editForm() returns ({ components: [{ type: 'tabs', components: [{ key, label, components }] }] }):
 * tabs whose key is a built-in tab add fields to it, the rest become tabs of their own; Form.io's
 * `ignore: true` entries (hiding a built-in field) have no equivalent and are skipped.
 */
export function editFormOf(def: ReactComponentDefinition | undefined): Required<EditFormSpec> {
  const out: Required<EditFormSpec> = { tabs: [], add: {}, hide: [] };
  let raw: unknown = def?.editForm;
  if (typeof raw === 'function') {
    try {
      raw = (raw as () => unknown)();
    } catch (e) {
      console.error(`FormX Builder: ${def?.type}.editForm() threw.`, e);
      return out;
    }
  }
  if (!raw || typeof raw !== 'object') return out;
  const spec = raw as EditFormSpec & { components?: ComponentSchema[] };
  if (Array.isArray(spec.components)) {
    const tabsComp = spec.components.find((c) => c.type === 'tabs');
    const tabs = ((tabsComp?.components ?? []) as unknown as Array<{ key?: string; label?: string; components?: ComponentSchema[] }>);
    for (const t of tabs) {
      const comps = (t.components ?? []).filter((c) => !(c as { ignore?: boolean }).ignore);
      if (!comps.length || !t.key) continue;
      if ((BUILT_IN_TABS as readonly string[]).includes(t.key)) out.add[t.key as BuiltIn] = [...(out.add[t.key as BuiltIn] ?? []), ...comps];
      else out.tabs.push({ key: t.key, label: t.label ?? t.key, components: comps });
    }
    return out;
  }
  return { tabs: (spec.tabs ?? []).filter((t: EditFormTab) => t && t.key && Array.isArray(t.components)), add: spec.add ?? {}, hide: spec.hide ?? [] };
}

/** The schema paths a settings form writes: one per input; grids and containers write their whole value. */
function settingPaths(components: ComponentSchema[], core: ComponentRegistry): string[] {
  const out: string[] = [];
  const visit = (list: ComponentSchema[]) => {
    for (const c of list ?? []) {
      const def = core.get(c.type);
      if (def.kind === 'layout') {
        for (const kids of def.children?.(c) ?? []) visit(kids);
        continue;
      }
      if (c.key && def.kind !== 'content') out.push(String(c.key));
    }
  };
  visit(components);
  return out;
}

const blank = (v: unknown) => v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0);
const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);

/**
 * A component's own settings, rendered by the real form view with the component's schema as the
 * form's data: a field keyed "formx.rating.max" edits that path. Only the fields the user
 * changes are written back; a field emptied that was not set before is left out of the JSON.
 */
export function SettingsForm({ components, c, set, registry }: { components: ComponentSchema[]; c: ComponentSchema; set: (patch: Partial<ComponentSchema>) => void; registry: ReactComponentRegistry }) {
  // The form starts from the schema once; later edits flow out through onChange.
  const [data] = useState(() => structuredClone(c) as Record<string, unknown>);
  const schema = useMemo(() => ({ components }), [components]);
  const paths = useMemo(() => settingPaths(components, registry.core).map((p) => ({ p, seg: parsePath(p) })), [components, registry]);
  return (
    <div className="vb-settings-form">
      <Form
        schema={schema}
        registry={registry}
        data={data}
        onChange={(next, meta) => {
          let draft = c;
          for (const changed of meta.changedPaths) {
            const hit = paths.find(({ p }) => changed === p || changed.startsWith(`${p}.`) || changed.startsWith(`${p}[`));
            if (!hit) continue;
            const value = getIn(next, hit.seg);
            const before = getIn(draft, hit.seg);
            if (same(value, before)) continue;
            draft = blank(value) && getIn(c, hit.seg) === undefined ? unsetIn(draft, hit.seg) : setIn(draft, hit.seg, structuredClone(value));
          }
          if (draft === c) return;
          const patch: Record<string, unknown> = {};
          for (const k of new Set([...Object.keys(c), ...Object.keys(draft)])) {
            if ((draft as Record<string, unknown>)[k] !== (c as Record<string, unknown>)[k]) patch[k] = (draft as Record<string, unknown>)[k];
          }
          set(patch as Partial<ComponentSchema>);
        }}
      />
    </div>
  );
}
