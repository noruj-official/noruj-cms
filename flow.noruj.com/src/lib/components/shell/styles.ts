// Class strings shared by the sidebar pieces, aligned with Noruj & Bits UI tokens.

/** Keyboard focus ring (not drawn for mouse clicks). */
export const focusRing = 'outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-inset';
/** Hover background of a sidebar row or button. */
export const rowHover = 'transition-colors duration-150 hover:bg-surface-alt hover:text-text';
/** The selected row (the open page, the current section). Clean flat pill matching studio aesthetic. */
export const rowActive = 'bg-surface-alt font-medium text-text shadow-[inset_0_0_0_1px_var(--border)] hover:bg-surface-alt hover:text-text';
/** Small section heading ("Favorites", "Pages", "Noruj Lab"). */
export const sectionLabel = 'text-[10.5px] font-medium tracking-[0.06em] text-muted/75 uppercase';
/** A 28px square icon button (collapse, "…", move). */
export const iconButton = `grid h-7 w-7 shrink-0 cursor-pointer place-items-center rounded-lg text-muted transition-colors duration-150 hover:bg-surface-alt hover:text-text disabled:pointer-events-none disabled:opacity-35 ${focusRing}`;
/** A menu entry (page and favorite menus). */
export const menuItem =
	'flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] text-text outline-none transition-colors duration-120 hover:bg-surface-alt focus:bg-surface-alt data-[highlighted]:bg-surface-alt disabled:pointer-events-none disabled:opacity-40';
/** The floating surface of a menu / popover. */
export const floating =
	'studio-popover rounded-2xl border border-border text-text';
