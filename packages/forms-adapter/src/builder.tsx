/**
 * @formx/forms-adapter/builder: <FormioBuilder>, a drop-in for @formio/react's
 * <FormBuilder> as the host authoring app uses it (phase 5). A separate entry, so the app's
 * bundle never includes the builder.
 *
 *   <FormioBuilder form={schema} onChange={onFormChange} options={builderSchema}
 *                  layouts={FormLayouts.json} isSuperAdmin={…} />
 *
 * - options: the Form.io builder options the backend returns (builderSchema): palette groups and
 *   components (builder.<group>: false, builder.<group>.components.<type>: false), noNewEdit,
 *   noDragDrop, noSource. (disabled: [types] has no per-type equivalent yet; components can lock
 *   themselves with formx.builder.)
 * - layouts: the creator's "Select a Layout" list ({ label, imgSrc, schema }); an empty form opens
 *   the gallery with them, beside a blank form.
 * - Undo / redo, preview, the schema diff and checks are built in: the creator's own history
 *   arrays and the remount by key are no longer needed.
 * - isSuperAdmin: may approve code blocks and edit the form JSON; others may not (replaces the
 *   admin / user CSS classes that hid builder parts).
 */
import { useMemo } from 'react';
import type { FormSchema } from '@formx/forms-core';
import { createDefaultRegistry, type ReactComponentRegistry } from '@formx/forms-react';
import { dataSheetComponent } from '@formx/forms-grid';
import { FormBuilder, type BuilderFeatures, type FormBuilderProps } from '@formx/forms-builder';
import { hostComponents } from './components.js';
import { registerHostOperations } from './operations.js';

export { isFormXEnabled } from './rollout.js';

/** Form.io builder options (the parts the creator's backend sends). */
export interface FormioBuilderOptions {
  builder?: Record<string, false | { components?: Record<string, false | unknown>; title?: string; default?: boolean }>;
  noNewEdit?: boolean;
  noDragDrop?: boolean;
  noSource?: boolean;
  showFullJsonSchema?: boolean;
  disabled?: string[];
  [key: string]: unknown;
}

export interface CreatorLayout {
  label: string;
  imgSrc?: string;
  schema: FormSchema;
}

export interface FormioBuilderProps {
  form: FormSchema;
  onChange?: (schema: FormSchema) => void;
  options?: FormioBuilderOptions;
  layouts?: CreatorLayout[];
  isSuperAdmin?: boolean;
  /** Who is signed in: recorded when a code block is approved. */
  user?: string;
  /** Builder save with its review (diff, checks, tests). The creator can keep its own Save button instead. */
  onSave?: FormBuilderProps['onSave'];
  registry?: ReactComponentRegistry;
}

/** The palette switches and editing switches a Form.io builderSchema asks for. */
export function featuresFromFormio(options: FormioBuilderOptions | undefined, isSuperAdmin = false): BuilderFeatures {
  const f: BuilderFeatures = {};
  const groups = options?.builder ?? {};
  const hiddenGroups = Object.entries(groups).filter(([, g]) => g === false).map(([name]) => name);
  const hiddenTypes = Object.values(groups).flatMap((g) => (g && typeof g === 'object' && g.components ? Object.entries(g.components).filter(([, v]) => v === false).map(([type]) => type) : []));
  if (hiddenGroups.length || hiddenTypes.length) {
    const known = ['basic', 'advanced', 'layout', 'data', 'premium', 'custom', 'pages'];
    f.palette = { groups: known.filter((g) => !hiddenGroups.includes(g)), hide: hiddenTypes };
  }
  if (options?.noDragDrop) f.dragDrop = false;
  // The form JSON: Form.io's noSource hides it; non-admins never see it.
  if (options?.noSource || !isSuperAdmin) f.json = false;
  return f;
}

let ready = false;
let registry: ReactComponentRegistry | null = null;
function creatorRegistry(): ReactComponentRegistry {
  if (!ready) {
    ready = true;
    registerHostOperations();
  }
  if (!registry) {
    registry = createDefaultRegistry();
    registry.register([dataSheetComponent, ...hostComponents]);
  }
  return registry;
}

export function FormioBuilder({ form, onChange, options, layouts, isSuperAdmin = false, user, onSave, registry: given }: FormioBuilderProps) {
  const features = useMemo(() => featuresFromFormio(options, isSuperAdmin), [options, isSuperAdmin]);
  const templates = useMemo(() => (layouts ?? []).map((l, i) => ({ id: `layout-${i}`, title: l.label, category: 'Layouts', schema: { components: [...(l.schema?.components ?? [])] } })), [layouts]);
  return (
    <FormBuilder
      initialForm={form}
      registry={given ?? creatorRegistry()}
      editOnAdd={!options?.noNewEdit}
      features={features}
      templates={templates}
      permissions={{ approveCode: isSuperAdmin, editCode: isSuperAdmin, ...(user ? { user } : {}) }}
      {...(onChange ? { onChange } : {})}
      {...(onSave ? { onSave } : {})}
    />
  );
}
