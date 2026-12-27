// Shared Tailwind class tokens aligned with the warm editorial studio design system.

/** Keyboard focus ring (not drawn for mouse clicks). */
export const focusRing = 'outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-inset';

/** Hover background of a list row or nav button. */
export const rowHover = 'transition-colors duration-150 hover:bg-surface-alt hover:text-text';

/** Active row pill matching the studio aesthetic. */
export const rowActive =
	'bg-surface-alt font-medium text-text shadow-[inset_0_0_0_1px_var(--border)] hover:bg-surface-alt hover:text-text';

/** Small uppercase section heading ("Favorites", "Pages", "Lab"). */
export const sectionLabel = 'text-[10.5px] font-medium tracking-[0.06em] text-muted/75 uppercase';

/** Compact 28px square icon button. */
export const iconButton = `grid h-7 w-7 shrink-0 cursor-pointer place-items-center rounded-lg text-muted transition-colors duration-150 hover:bg-surface-alt hover:text-text disabled:pointer-events-none disabled:opacity-35 ${focusRing}`;

/** A menu entry inside a popover / dropdown. */
export const menuItem =
	'flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] text-text outline-none transition-colors duration-120 hover:bg-surface-alt focus:bg-surface-alt data-[highlighted]:bg-surface-alt disabled:pointer-events-none disabled:opacity-40';

/** Floating glass surface for menus, popovers, and dialogs. */
export const floating = 'studio-popover rounded-2xl border border-border text-text';

/** Standard editorial card container. */
export const cardSurface =
	'rounded-2xl border border-border bg-surface transition-[border-color,transform,box-shadow] duration-200 hover:border-border-strong';

/** Hairline pill badge. */
export const badgePill =
	'inline-flex items-center gap-1.5 rounded-full border border-border bg-surface-alt/80 px-2.5 py-0.5 text-[11px] font-medium text-muted';
