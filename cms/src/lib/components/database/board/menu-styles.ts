// Class strings of the board's menus (column and card). Whole names, so Tailwind keeps them; colours read in dark and light;
// every control is at least 40 px tall on a phone.
import { menuRow } from '../styles.js';

/** The panel of a menu (portalled to the page, so no board scroll area can clip it). */
export const menuContent =
	'studio-popover z-40 min-w-48 max-w-[calc(100vw-1.5rem)] rounded-2xl border border-border p-1.5 text-[13px] text-text focus:outline-none';

/** An item of a Bits UI menu: the shared menu row plus the highlight / disabled states the menu sets as data attributes. */
export const menuItem = `${menuRow} cursor-pointer data-[highlighted]:bg-surface-alt data-[disabled]:cursor-not-allowed data-[disabled]:text-muted data-[disabled]:hover:bg-transparent`;
export const menuDanger = 'text-red-700 dark:text-red-300';

/** The small "..." button that opens a menu. */
export const menuButton =
	'inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-muted transition-colors hover:bg-surface-alt hover:text-text focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none aria-expanded:bg-surface-alt max-sm:h-10 max-sm:w-10';
