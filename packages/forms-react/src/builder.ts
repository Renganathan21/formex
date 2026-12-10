import { createContext, type ReactNode } from 'react';
import type { FieldState, Node } from '@formx/forms-core';

/**
 * Hooks a form builder plugs into the form view, so its canvas shows the real components in
 * their real layout (columns side by side, flex rows) with builder chrome around them.
 * Outside a builder this context is null and rendering is unchanged.
 */
export interface BuilderHooks {
  /** Wraps every rendered component: selection frame, toolbar, drag handle. */
  frame(node: Node, state: FieldState, rendered: ReactNode): ReactNode;
  /**
   * Renders one child list of a container with drop zones. `slot` names the list:
   * "root", "components", "columns.<i>", "tabs.<i>", "table.<row>.<col>".
   */
  list(parent: Node | null, slot: string, nodes: Node[], opts?: { horizontal?: boolean }): ReactNode;
  /** Replaces a component's own rendering (grids show one template row of columns). */
  override?(node: Node, state: FieldState): ReactNode | undefined;
}

export const BuilderContext = createContext<BuilderHooks | null>(null);
