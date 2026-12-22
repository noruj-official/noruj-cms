// Class strings of the board's menus (column and card). Whole names, so Tailwind keeps them; colours read in dark and light;
// every control is at least 40 px tall on a phone.
import { menuRow } from '../styles.js';

/** The panel of a menu (portalled to the page, so no board scroll area can clip it). */
export const menuContent =
	'z-40 min-w-48 max-w-[calc(100vw-1.5rem)] rounded-xl border border-neutral-200 bg-white p-1 text-sm text-neutral-900 shadow-lg focus:outline-none dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100';

/** An item of a Bits UI menu: the shared menu row plus the highlight / disabled states the menu sets as data attributes. */
export const menuItem = `${menuRow} cursor-pointer data-[highlighted]:bg-neutral-100 data-[disabled]:cursor-not-allowed data-[disabled]:text-neutral-600 data-[disabled]:hover:bg-transparent dark:data-[highlighted]:bg-neutral-800 dark:data-[disabled]:text-neutral-400`;
export const menuDanger = 'text-red-700 dark:text-red-300';

/** The small "..." button that opens a menu. */
export const menuButton =
	'inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-neutral-600 hover:bg-neutral-200 hover:text-neutral-900 focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:outline-none aria-expanded:bg-neutral-200 max-sm:h-10 max-sm:w-10 dark:text-neutral-400 dark:hover:bg-neutral-700 dark:hover:text-neutral-100 dark:aria-expanded:bg-neutral-700';
