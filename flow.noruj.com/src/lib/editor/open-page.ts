import { goto } from '$app/navigation';

/** Where a page lives. The same address the sidebar links use, so Ctrl-click / "open in new tab" work on a real <a href>. */
export const pageHref = (id: string): string => `/p/${id}`;

const opensInNewTab = (e: MouseEvent) => e.ctrlKey || e.metaKey || e.shiftKey;

function openInNewTab(href: string) {
	window.open(href, '_blank', 'noopener');
}

/**
 * Click handler for a link to a page inside the editor. A plain click navigates inside the app (no full reload);
 * Ctrl/Cmd/Shift-click opens a new tab. Keyboard activation (Enter on a focused link) arrives as a plain click.
 * Inside an editable area the browser would otherwise place a caret instead of following the link.
 */
export function onPageLinkClick(e: MouseEvent, href: string) {
	if (e.button !== 0) return;
	e.preventDefault();
	if (opensInNewTab(e)) openInNewTab(href);
	else void goto(href);
}

/** Middle-click opens a new tab (`auxclick`), and the press itself is cancelled so Windows does not start auto-scroll. */
export function onPageLinkAux(e: MouseEvent, href: string) {
	if (e.button !== 1) return;
	e.preventDefault();
	openInNewTab(href);
}
export const onPageLinkMouseDown = (e: MouseEvent) => {
	if (e.button === 1) e.preventDefault();
};
