export type SaveState = 'saved' | 'dirty' | 'saving' | 'error';

/**
 * Debounced autosave with a flush. `schedule(value)` remembers only the latest value; `flush()` forces it out
 * (call on blur / navigation / tab hide). Saves never overlap: a change made mid-save is saved right after.
 */
export function createAutosave<T>(save: (value: T) => Promise<void>, onState: (s: SaveState) => void, delay = 800, retryDelay = 5000) {
	let timer: ReturnType<typeof setTimeout> | undefined;
	let pending: { value: T } | undefined;
	let inflight: Promise<void> | undefined;
	let failed = false;

	async function run() {
		if (!pending) return;
		if (inflight) {
			await inflight;
			return run();
		}
		const { value } = pending;
		pending = undefined;
		onState('saving');
		inflight = save(value)
			.then(() => {
				failed = false;
				onState(pending ? 'dirty' : 'saved');
			})
			.catch(() => {
				failed = true;
				pending ??= { value }; // keep it so a later flush retries
				onState('error');
			})
			.finally(() => (inflight = undefined));
		await inflight;
		if (failed) {
			// Back off instead of hammering a server that is rejecting the save.
			timer ??= setTimeout(() => {
				timer = undefined;
				void run();
			}, retryDelay);
			return;
		}
		if (pending && !timer) return run();
	}

	return {
		schedule(value: T) {
			pending = { value };
			onState('dirty');
			clearTimeout(timer);
			timer = setTimeout(() => {
				timer = undefined;
				void run();
			}, delay);
		},
		async flush() {
			clearTimeout(timer);
			timer = undefined;
			await run();
		},
		cancel() {
			clearTimeout(timer);
			timer = undefined;
			pending = undefined;
		},
		get hasPending() {
			return pending !== undefined;
		}
	};
}
