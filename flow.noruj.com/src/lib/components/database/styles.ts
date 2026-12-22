// Class strings shared by the database shell and the layouts, so the toolbar buttons, menus and fields look alike.
// Uses Noruj semantic design tokens so light and dark themes share consistent contrast and warmth; every control is >= 40 px tall on a phone.

/** A text button in the toolbar (Filter, Sort, Undo, ...). */
export const toolButton =
	'inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-sm text-muted hover:bg-surface-alt hover:text-text focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50 aria-expanded:bg-surface-alt aria-expanded:text-text max-sm:min-h-10 max-sm:px-3';

/** A row in a menu. */
export const menuRow =
	'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm text-text hover:bg-surface-alt focus-visible:bg-surface-alt focus-visible:outline-none aria-disabled:cursor-not-allowed aria-disabled:text-muted aria-disabled:hover:bg-transparent max-sm:min-h-10';

/** The panel of a menu / popover. */
export const menuPanel =
	'absolute top-full right-0 z-20 mt-1 max-h-[calc(100dvh-8rem)] w-60 max-w-[calc(100vw-1.5rem)] overflow-y-auto overscroll-contain rounded-xl border border-border bg-surface p-1 text-text shadow-lg';

export const menuSeparator = 'my-1 border-t border-border';
export const menuHeading = 'px-2 py-1 text-[11px] font-semibold tracking-wide text-muted uppercase';

/** The borderless inline editor used in table cells and card titles. */
export const cellInput =
	'w-full min-w-0 rounded border-0 bg-transparent px-2 py-1.5 text-sm text-text focus:bg-surface focus:ring-1 focus:ring-accent';
/** The same editor as a bordered field (the row detail form). */
export const formInput =
	'w-full min-w-0 rounded-md border border-border bg-transparent px-2 py-1.5 text-sm text-text focus:ring-1 focus:ring-accent';

/** The one filled button of the toolbar ("New"). */
export const primaryButton =
	'inline-flex shrink-0 items-center gap-1 rounded-md bg-accent px-3 py-1 text-sm font-medium text-white hover:opacity-90 focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-1 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50 max-sm:min-h-10';
