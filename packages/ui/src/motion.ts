import { cubicOut } from 'svelte/easing';
import { fade, scale } from 'svelte/transition';

const reduced = (): boolean =>
	typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** A popover appearing under its button. */
export const popIn = (node: Element) => fade(node, { duration: reduced() ? 0 : 120 });
/** ... and leaving again. */
export const popOut = (node: Element) => fade(node, { duration: reduced() ? 0 : 80 });
/** A plain quick fade, for a status message. */
export const fadeQuick = (node: Element) => fade(node, { duration: reduced() ? 0 : 150 });

/** Gentle editorial page dissolve-in (no sliding). */
export const dissolveIn = (node: Element) =>
	scale(node, {
		start: reduced() ? 1 : 0.988,
		opacity: 0,
		delay: reduced() ? 0 : 40,
		duration: reduced() ? 0 : 280,
		easing: cubicOut
	});

/** Fast editorial page dissolve-out. */
export const dissolveOut = (node: Element) =>
	fade(node, {
		duration: reduced() ? 0 : 140,
		easing: cubicOut
	});
