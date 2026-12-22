import { fade } from 'svelte/transition';

// Small, quick entrances for menus and popovers. They only fade (the box itself never moves or resizes, so nothing
// jumps and nothing around it is pushed), they are Web Animations driven by Svelte (no inline <style>), and all of them
// collapse to nothing for people who ask for reduced motion.

const reduced = (): boolean => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** A popover appearing under its button. */
export const popIn = (node: Element) => fade(node, { duration: reduced() ? 0 : 120 });
/** ... and leaving again. */
export const popOut = (node: Element) => fade(node, { duration: reduced() ? 0 : 80 });
/** A plain quick fade, for a status message. */
export const fadeQuick = (node: Element) => fade(node, { duration: reduced() ? 0 : 150 });
