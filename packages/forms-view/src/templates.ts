/**
 * Template overrides as a compatibility layer (spec section 7, Templates and theming).
 * FormX renders with framework components; a host that set Form.io string templates
 * (Templates.addTemplate) can still register them here, and form views consult the
 * registry before their built-in markup. String templates are a performance cost
 * (spec section 12), so this is opt-in and empty by default.
 */
export type TemplateRender = (ctx: Record<string, unknown>) => string;

const frameworks = new Map<string, Map<string, TemplateRender>>();
let currentFramework = 'formx';

export const Templates = {
  get framework(): string {
    return currentFramework;
  },
  set framework(name: string) {
    currentFramework = name;
  },
  get current(): Record<string, TemplateRender> {
    return Object.fromEntries(frameworks.get(currentFramework) ?? []);
  },
  set current(templates: Record<string, TemplateRender>) {
    for (const [name, tpl] of Object.entries(templates)) Templates.addTemplate(name, tpl);
  },
  addTemplate(name: string, render: TemplateRender, framework = currentFramework): void {
    let map = frameworks.get(framework);
    if (!map) frameworks.set(framework, (map = new Map()));
    map.set(name, render);
  },
  get(name: string, framework = currentFramework): TemplateRender | undefined {
    return frameworks.get(framework)?.get(name);
  },
};

export function registerTemplate(framework: string, name: string, render: TemplateRender): void {
  Templates.addTemplate(name, render, framework);
}
