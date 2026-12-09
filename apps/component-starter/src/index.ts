/**
 * @formx/component-starter: an example custom component. Copy this folder, rename the
 * package, and replace Rating with your own component (see README.md).
 */
import { registerComponents, type ReactComponentRegistry } from '@formx/forms-react';
import { ratingComponent } from './rating.js';

export { ratingComponent, RATING_FEATURES, type RatingSettings } from './rating.js';

/** Registers the components in this package (call once at app start-up, before the first form renders). */
export function registerStarterComponents(registry?: ReactComponentRegistry): void {
  registerComponents([ratingComponent], registry);
}

/** The CSS the components use; put it in your app's stylesheet or a <style> tag. */
export const STARTER_CSS = `
.rating { display: inline-flex; align-items: center; gap: 2px; }
.rating-star { border: 0; background: none; padding: 2px; font-size: 1.4rem; line-height: 1; color: #c3c8d0; cursor: pointer; }
.rating-star.rating-on { color: #f2a900; }
.rating-star:disabled { cursor: default; }
.rating-star:focus-visible { outline: 2px solid currentColor; border-radius: 4px; }
.rating-clear { margin-left: 8px; font: inherit; font-size: 0.85rem; border: 0; background: none; color: inherit; text-decoration: underline; cursor: pointer; }
`;
