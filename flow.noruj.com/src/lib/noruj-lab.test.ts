import { describe, expect, it } from 'vitest';
import {
	categoryInputSchema,
	labPublishInputSchema,
	resolveLabCostInr,
	slugifyLabTitle
} from './noruj-lab.js';

describe('noruj-lab schemas and helpers', () => {
	it('slugifyLabTitle produces clean lowercase slugs', () => {
		expect(slugifyLabTitle('ESP32 + CAN Bus Teardown!')).toBe('esp32-can-bus-teardown');
		expect(slugifyLabTitle('  ---Hello World---  ')).toBe('hello-world');
	});

	it('resolveLabCostInr sums BOM when explicit total is 0', () => {
		expect(
			resolveLabCostInr(0, [
				{ name: 'ESP32', costInr: 450 },
				{ name: 'Sensor', costInr: 300 }
			])
		).toBe(750);
		expect(resolveLabCostInr(1200, [{ name: 'ESP32', costInr: 450 }])).toBe(1200);
	});

	it('labPublishInputSchema rejects unsafe URLs', () => {
		const res = labPublishInputSchema.safeParse({
			title: 'Test Post',
			category: 'ai',
			youtubeUrl: 'javascript:alert(1)'
		});
		expect(res.success).toBe(false);
	});

	it('categoryInputSchema validates slug IDs and defaults icon', () => {
		const ok = categoryInputSchema.safeParse({
			id: 'robotics-lab',
			label: 'Robotics Lab',
			short: 'Robotics'
		});
		expect(ok.success).toBe(true);
		if (ok.success) {
			expect(ok.data.icon).toBe('tag');
		}
		expect(
			categoryInputSchema.safeParse({
				id: 'Bad ID',
				label: 'Bad',
				short: 'Bad'
			}).success
		).toBe(false);
	});
});
