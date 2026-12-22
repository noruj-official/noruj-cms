import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createAutosave, type SaveState } from './autosave.js';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

function setup(save: (v: string) => Promise<void>, delay = 100, retry = 1000) {
	const states: SaveState[] = [];
	return { states, a: createAutosave(save, (s) => states.push(s), delay, retry) };
}

describe('createAutosave', () => {
	it('coalesces rapid changes into one save of the latest value', async () => {
		const save = vi.fn(async () => {});
		const { a, states } = setup(save);
		a.schedule('a');
		a.schedule('ab');
		a.schedule('abc');
		expect(save).not.toHaveBeenCalled();
		await vi.advanceTimersByTimeAsync(100);
		expect(save).toHaveBeenCalledTimes(1);
		expect(save).toHaveBeenCalledWith('abc');
		expect(states.at(-1)).toBe('saved');
	});

	it('flush() saves immediately and does nothing when there is nothing pending', async () => {
		const save = vi.fn(async () => {});
		const { a } = setup(save);
		await a.flush();
		expect(save).not.toHaveBeenCalled();
		a.schedule('x');
		await a.flush();
		expect(save).toHaveBeenCalledWith('x');
		expect(a.hasPending).toBe(false);
	});

	it('never overlaps saves: a change made mid-save is saved right after, in order', async () => {
		let release!: () => void;
		const calls: string[] = [];
		let active = 0;
		let maxActive = 0;
		const save = vi.fn(async (v: string) => {
			calls.push(v);
			active++;
			maxActive = Math.max(maxActive, active);
			if (v === 'first') await new Promise<void>((r) => (release = r));
			active--;
		});
		const { a } = setup(save);
		a.schedule('first');
		await vi.advanceTimersByTimeAsync(100);
		a.schedule('second');
		await vi.advanceTimersByTimeAsync(100); // second's timer fires while first is still in flight
		release();
		await vi.advanceTimersByTimeAsync(0);
		await a.flush();
		expect(calls).toEqual(['first', 'second']);
		expect(maxActive).toBe(1);
	});

	it('keeps the value after a failure and retries with a delay instead of looping', async () => {
		let fail = true;
		const save = vi.fn(async () => {
			if (fail) throw new Error('boom');
		});
		const { a, states } = setup(save);
		a.schedule('v');
		await vi.advanceTimersByTimeAsync(100);
		expect(save).toHaveBeenCalledTimes(1); // one attempt, not a tight retry loop
		expect(states.at(-1)).toBe('error');
		expect(a.hasPending).toBe(true);

		await vi.advanceTimersByTimeAsync(500);
		expect(save).toHaveBeenCalledTimes(1); // still backing off
		fail = false;
		await vi.advanceTimersByTimeAsync(600);
		expect(save).toHaveBeenCalledTimes(2);
		expect(states.at(-1)).toBe('saved');
		expect(a.hasPending).toBe(false);
	});
});
