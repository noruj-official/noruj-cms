import { animate, inView, scroll, stagger } from "motion";
import type { Attachment } from "svelte/attachments";

const EASE_OUT_EXPO: [number, number, number, number] = [0.22, 1, 0.36, 1];

function prefersReducedMotion(): boolean {
	if (typeof window === "undefined") return true;
	return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function isAlreadyInViewport(el: HTMLElement): boolean {
	const rect = el.getBoundingClientRect();
	return rect.top < window.innerHeight * 0.94 && rect.bottom > 0;
}

export interface StaggerOptions {
	selector?: string;
	y?: number;
	delay?: number;
	staggerDelay?: number;
	duration?: number;
}

/**
 * Svelte 5 attachment: gently staggers below-the-fold child elements into view on scroll.
 */
export function motionStagger(options: StaggerOptions = {}): Attachment<HTMLElement> {
	return (node) => {
		if (prefersReducedMotion()) return;
		if (isAlreadyInViewport(node)) return;

		const {
			selector = ":scope > *",
			y = 10,
			delay = 0,
			staggerDelay = 0.04,
			duration = 0.38,
		} = options;

		const targets = Array.from(node.querySelectorAll<HTMLElement>(selector));
		if (!targets.length) return;

		let played = false;
		let controls: ReturnType<typeof animate> | undefined;
		const stop = inView(
			node,
			() => {
				if (played) return;
				played = true;
				controls = animate(
					targets,
					{ opacity: [0.96, 1], y: [y, 0] },
					{
						duration,
						delay: stagger(staggerDelay, { startDelay: delay }),
						ease: EASE_OUT_EXPO,
					},
				);
				stop();
			},
			{ amount: 0.04 },
		);

		return () => {
			stop();
			controls?.stop();
		};
	};
}

/**
 * Svelte 5 attachment: drives a reading-progress bar scaleX using Motion's scroll() tracker.
 */
export function motionScrollProgress(
	getTarget?: () => HTMLElement | undefined,
): Attachment<HTMLElement> {
	return (node) => {
		if (prefersReducedMotion()) {
			node.style.display = "none";
			return;
		}

		const target = getTarget?.();
		node.style.transformOrigin = "0% 50%";
		const stop = scroll(
			animate(node, { scaleX: [0, 1] }, { ease: "linear" }),
			target ? { target, offset: ["start start", "end end"] } : undefined,
		);

		return () => {
			stop();
		};
	};
}
