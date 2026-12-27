import type { APIRequestContext, Locator, Page } from '@playwright/test';
import { expectReadable, expectTextReadable } from './contrast';
import { expect, go, reload, test } from './fixtures';
import { ME, signedIn, uniq } from './helpers';

// The month calendar layout: events from a date property (a day, a date-time, a range), drag and keyboard moves, the
// unscheduled list, "+N more", month navigation, first day / weekends, read-only, the phone agenda, dark and light.
// Every test creates its own uniquely named database through the API, acts in the browser, asserts the server state
// through the API and reloads. All dates are in the CURRENT month so the calendar opens on them.

let me: APIRequestContext;
const made: string[] = [];

test.beforeAll(async () => {
	me = await signedIn(ME);
});
test.afterAll(async () => {
	for (const id of made) {
		await me.delete(`/api/pages/${id}`).catch(() => {});
		await me.delete(`/api/pages/${id}?permanent=1`).catch(() => {});
	}
	await me.dispose();
});

async function ok<T = any>(r: { status(): number; text(): Promise<string>; json(): Promise<unknown> }, expected = [200, 201]): Promise<T> {
	expect(expected, `${r.status()} ${await r.text()}`).toContain(r.status());
	return (r.status() === 204 ? undefined : await r.json()) as T;
}

const pad = (n: number) => String(n).padStart(2, '0');
const NOW = new Date();
const YEAR = NOW.getFullYear();
const MONTH = NOW.getMonth() + 1;
/** Day `d` of the current month (what the calendar opens on). */
const day = (d: number) => `${YEAR}-${pad(MONTH)}-${pad(d)}`;
/** Day `d` of the month after the current one. */
const nextMonthDay = (d: number) => (MONTH === 12 ? `${YEAR + 1}-01-${pad(d)}` : `${YEAR}-${pad(MONTH + 1)}-${pad(d)}`);
const todayIso = () => {
	const t = new Date();
	return `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`;
};
/** The weekday (0 Sunday .. 6 Saturday) of an ISO day. */
const weekdayOf = (iso: string) => new Date(`${iso}T12:00:00Z`).getUTCDay();

type View = Record<string, unknown>;
type RowIn = { title: string; due?: string; done?: boolean };

/** A database with a Name, a Due date and a Done checkbox, a calendar view (first) and a table view. */
async function createCalDb(rows: RowIn[], view: View = {}, extraProps: object[] = []) {
	const db = await ok<{ id: string }>(await me.post('/api/pages', { data: { kind: 'database', title: uniq('Cal') } }));
	made.push(db.id);
	await ok(
		await me.patch(`/api/pages/${db.id}`, {
			data: {
				schema: {
					properties: [{ id: 'title', name: 'Name', type: 'title' }, { id: 'due', name: 'Due', type: 'date' }, { id: 'done', name: 'Done', type: 'checkbox' }, ...extraProps],
					views: [{ id: 'vc', type: 'calendar', name: 'Calendar', dateProp: 'due', ...view }, { id: 'vt', type: 'table', name: 'Table' }]
				}
			}
		})
	);
	const ids: Record<string, string> = {};
	for (const r of rows) {
		const props: Record<string, unknown> = { title: r.title };
		if (r.due) props.due = r.due;
		if (r.done) props.done = true;
		ids[r.title] = (await ok<{ id: string }>(await me.post(`/api/pages/${db.id}/rows`, { data: { props } }))).id;
	}
	return { dbId: db.id, ids };
}

const rowsOf = async (dbId: string) => ok<{ id: string; props: Record<string, unknown> }[]>(await me.get(`/api/pages/${dbId}/rows`));
const dueOf = async (dbId: string, rowId: string) => (await rowsOf(dbId)).find((r) => r.id === rowId)?.props.due ?? null;
const lock = async (id: string, locked = true) => ok(await me.put(`/api/pages/${id}/settings`, { data: { locked } }));

const bars = (app: Page, rowId: string) => app.locator(`[data-testid="cal-event"][data-row-id="${rowId}"]`);
const cell = (app: Page, iso: string) => app.getByTestId(`cal-day-${iso}`);
/** The day a bar starts in (the cell it is drawn in). */
const startDayOf = (bar: Locator) => bar.evaluate((el) => (el.closest('[data-cal-day]') as HTMLElement).dataset.calDay!);

async function openCalendar(app: Page, dbId: string, size = { width: 1280, height: 1100 }) {
	await app.setViewportSize(size);
	await go(app, `/p/${dbId}`);
	await expect(app.getByTestId('calendar-view')).toBeVisible();
}

/** A real mouse drag: press on `from` (`dx` px from its left edge), move in steps, release over `to`. */
async function dragTo(app: Page, from: Locator, to: Locator, dx = 12) {
	await from.scrollIntoViewIfNeeded();
	const a = (await from.boundingBox())!;
	const b = (await to.boundingBox())!;
	await app.mouse.move(a.x + dx, a.y + a.height / 2);
	await app.mouse.down();
	await app.mouse.move(a.x + dx + 8, a.y + a.height / 2 + 8, { steps: 3 });
	await app.mouse.move(b.x + b.width / 2, b.y + 14, { steps: 10 });
	await app.mouse.up();
}

// =========================================================================================================== events
test.describe('events on the month grid', () => {
	test('a range is one bar per week that covers every day it spans, and a time of day is shown', async ({ app }) => {
		const { dbId, ids } = await createCalDb([
			{ title: 'Sprint', due: `${day(10)}/${day(17)}` }, // 8 days: always touches exactly two weeks
			{ title: 'Standup', due: `${day(12)}T09:30` },
			{ title: 'Launch', due: day(20) }
		]);
		await openCalendar(app, dbId);

		const sprint = bars(app, ids.Sprint!);
		await expect(sprint).toHaveCount(2);
		await expect(sprint.nth(0)).toHaveAttribute('data-to-next', '');
		await expect(sprint.nth(0)).not.toHaveAttribute('data-from-prev', '');
		await expect(sprint.nth(1)).toHaveAttribute('data-from-prev', '');
		await expect(sprint.nth(1)).not.toHaveAttribute('data-to-next', '');
		const spans = await sprint.evaluateAll((els) => els.map((el) => Number(el.getAttribute('data-span'))));
		expect(spans.reduce((a, b) => a + b, 0)).toBe(8);

		// each bar is as wide as the days it covers (not one cell wide)
		for (let i = 0; i < 2; i++) {
			const box = (await sprint.nth(i).boundingBox())!;
			const host = (await sprint.nth(i).locator('xpath=ancestor::*[@data-cal-day][1]').boundingBox())!;
			expect(box.width, `bar ${i} of ${spans[i]} days`).toBeGreaterThan(host.width * spans[i]! - 14);
			expect(box.width).toBeLessThanOrEqual(host.width * spans[i]! + spans[i]!);
		}

		// single days and times
		await expect(cell(app, day(20)).getByTestId('cal-event')).toHaveText('Launch');
		await expect(cell(app, day(12)).getByTestId('cal-event')).toContainText('Standup');
		await expect(cell(app, day(12)).getByTestId('cal-event')).toContainText(/9:30|09:30/);
		await expect(bars(app, ids.Standup!)).not.toHaveAttribute('data-range', '');

		// clicking an event opens the row; the server value is untouched
		await bars(app, ids.Launch!).click();
		await expect(app.getByTestId('db-row-peek')).toBeVisible();
		expect(await dueOf(dbId, ids.Sprint!)).toBe(`${day(10)}/${day(17)}`);

		await reload(app);
		await expect(bars(app, ids.Sprint!)).toHaveCount(2);
	});

	test('the "+" button and a double click on an empty day add a row with that date; today and past days are marked', async ({ app }) => {
		const { dbId } = await createCalDb([{ title: 'Existing', due: day(5) }]);
		await openCalendar(app, dbId);

		await app.getByTestId(`cal-add-${day(9)}`).click();
		await expect(cell(app, day(9)).getByTestId('cal-event')).toHaveCount(1);
		await expect.poll(async () => (await rowsOf(dbId)).filter((r) => r.props.due === day(9)).length).toBe(1);

		await cell(app, day(11)).dblclick({ position: { x: 6, y: 50 } });
		await expect.poll(async () => (await rowsOf(dbId)).filter((r) => r.props.due === day(11)).length).toBe(1);
		await reload(app);
		await expect(cell(app, day(11)).getByTestId('cal-event')).toHaveCount(1);

		// today has its marker, every earlier day is "past", no later day is
		const today = todayIso();
		const marks = await app.locator('[data-cal-day]').evaluateAll((els) =>
			els.map((el) => ({ date: (el as HTMLElement).dataset.calDay!, today: el.hasAttribute('data-today'), past: el.hasAttribute('data-past') }))
		);
		expect(marks.length).toBeGreaterThanOrEqual(35);
		for (const m of marks) {
			expect(m.today, `today marker on ${m.date}`).toBe(m.date === today);
			expect(m.past, `past marker on ${m.date}`).toBe(m.date < today);
		}
	});

	test('the view filter decides what is shown, on the grid and in the unscheduled list', async ({ app }) => {
		const filter = { id: 'g', op: 'and', items: [{ id: 'f1', prop: 'done', op: 'checked' }] };
		const { dbId, ids } = await createCalDb(
			[
				{ title: 'Shown', due: day(6), done: true },
				{ title: 'Filtered out', due: day(7) },
				{ title: 'Shown undated', done: true },
				{ title: 'Filtered undated' }
			],
			{ filter }
		);
		await openCalendar(app, dbId);
		await expect(bars(app, ids.Shown!)).toHaveCount(1);
		await expect(bars(app, ids['Filtered out']!)).toHaveCount(0);
		await expect(app.getByTestId('cal-unscheduled-row')).toHaveCount(1);
		await expect(app.getByTestId('cal-unscheduled-row')).toContainText('Shown undated');
	});
});

// ============================================================================================================ drag
test.describe('moving events', () => {
	test('dragging a single-day event to another day keeps its time, is saved, undoes and survives a reload', async ({ app }) => {
		const { dbId, ids } = await createCalDb([{ title: 'Standup', due: `${day(12)}T09:30` }]);
		await openCalendar(app, dbId);

		await dragTo(app, bars(app, ids.Standup!), cell(app, day(20)));
		await expect(cell(app, day(20)).getByTestId('cal-event')).toHaveCount(1);
		await expect(cell(app, day(12)).getByTestId('cal-event')).toHaveCount(0);
		await expect.poll(() => dueOf(dbId, ids.Standup!)).toBe(`${day(20)}T09:30`);
		await expect(app.getByTestId('db-row-peek')).toHaveCount(0); // a drag is not a click
		await expect(app.getByTestId('cal-status')).toContainText('Moved Standup');

		// the move is one undo step (and a redo)
		await app.getByTestId('calendar-view').click({ position: { x: 4, y: 4 } });
		await app.keyboard.press('Control+z');
		await expect.poll(() => dueOf(dbId, ids.Standup!)).toBe(`${day(12)}T09:30`);
		await expect(cell(app, day(12)).getByTestId('cal-event')).toHaveCount(1);
		await app.keyboard.press('Control+Shift+z');
		await expect.poll(() => dueOf(dbId, ids.Standup!)).toBe(`${day(20)}T09:30`);

		await reload(app);
		await expect(cell(app, day(20)).getByTestId('cal-event')).toHaveCount(1);
		await expect(cell(app, day(20)).getByTestId('cal-event')).toContainText(/9:30|09:30/);
	});

	test('dragging a range keeps its length, whichever week of the bar is grabbed; Escape cancels a drag', async ({ app }) => {
		const { dbId, ids } = await createCalDb([{ title: 'Trip', due: `${day(10)}/${day(17)}` }]); // 8 days, two bars
		await openCalendar(app, dbId);

		// grab the FIRST bar and drop it 9 days later: 19..26
		const first = bars(app, ids.Trip!).nth(0);
		const grabbed = await startDayOf(first);
		await dragTo(app, first, cell(app, day(19)));
		const delta = (new Date(`${day(19)}T00:00:00Z`).getTime() - new Date(`${grabbed}T00:00:00Z`).getTime()) / 86_400_000;
		const shift = (iso: string, n: number) => new Date(new Date(`${iso}T00:00:00Z`).getTime() + n * 86_400_000).toISOString().slice(0, 10);
		await expect.poll(() => dueOf(dbId, ids.Trip!)).toBe(`${shift(day(10), delta)}/${shift(day(17), delta)}`);

		// grab the LAST bar (the continuation in the next week): the grabbed day lands on the drop day
		const before = String(await dueOf(dbId, ids.Trip!));
		const [s, e] = before.split('/') as [string, string];
		await expect(bars(app, ids.Trip!)).toHaveCount(2);
		const last = bars(app, ids.Trip!).nth(1);
		const grabbed2 = await startDayOf(last);
		const target = grabbed2 >= day(15) ? day(8) : day(24);
		await dragTo(app, last, cell(app, target));
		const d2 = (new Date(`${target}T00:00:00Z`).getTime() - new Date(`${grabbed2}T00:00:00Z`).getTime()) / 86_400_000;
		await expect.poll(() => dueOf(dbId, ids.Trip!)).toBe(`${shift(s, d2)}/${shift(e, d2)}`);
		const finalValue = String(await dueOf(dbId, ids.Trip!));

		// Escape during a drag drops nothing (and does not open the row)
		const bar = bars(app, ids.Trip!).nth(0);
		const a = (await bar.boundingBox())!;
		await app.mouse.move(a.x + 12, a.y + a.height / 2);
		await app.mouse.down();
		await app.mouse.move(a.x + 40, a.y + 60, { steps: 4 });
		await expect(app.getByTestId('cal-drag-ghost')).toBeVisible();
		await app.keyboard.press('Escape');
		const t = (await cell(app, day(3)).boundingBox())!;
		await app.mouse.move(t.x + 20, t.y + 14, { steps: 4 });
		await app.mouse.up();
		await expect(app.getByTestId('cal-drag-ghost')).toHaveCount(0);
		await expect(app.getByTestId('db-row-peek')).toHaveCount(0);
		expect(await dueOf(dbId, ids.Trip!)).toBe(finalValue);

		await reload(app);
		await expect(bars(app, ids.Trip!).first()).toBeVisible();
	});

	test('Alt+Arrow keys move the focused event by a day or a week; the focus stays on it and the month follows it', async ({ app }) => {
		const { dbId, ids } = await createCalDb([
			{ title: 'Review', due: `${day(12)}T09:30` },
			{ title: 'Offsite', due: `${day(2)}/${day(4)}` }
		]);
		await openCalendar(app, dbId);
		const review = bars(app, ids.Review!);

		await review.focus();
		await app.keyboard.press('Alt+ArrowRight');
		await expect.poll(() => dueOf(dbId, ids.Review!)).toBe(`${day(13)}T09:30`);
		await expect(review).toBeFocused();
		await app.keyboard.press('Alt+ArrowDown');
		await expect.poll(() => dueOf(dbId, ids.Review!)).toBe(`${day(20)}T09:30`);
		await expect(review).toBeFocused();
		await app.keyboard.press('Alt+ArrowLeft');
		await expect.poll(() => dueOf(dbId, ids.Review!)).toBe(`${day(19)}T09:30`);
		await app.keyboard.press('Alt+ArrowUp');
		await expect.poll(() => dueOf(dbId, ids.Review!)).toBe(`${day(12)}T09:30`);
		await expect(review).toBeFocused();
		await expect(app.getByTestId('cal-status')).toContainText('Moved Review');

		// a range keeps its length
		const offsite = bars(app, ids.Offsite!).first();
		await offsite.focus();
		await app.keyboard.press('Alt+ArrowDown');
		await expect.poll(() => dueOf(dbId, ids.Offsite!)).toBe(`${day(9)}/${day(11)}`);
		await expect(bars(app, ids.Offsite!).first()).toBeFocused();

		// a plain arrow key does nothing; moving far into the next month turns the page to it
		await review.focus();
		await app.keyboard.press('ArrowRight');
		expect(await dueOf(dbId, ids.Review!)).toBe(`${day(12)}T09:30`);
		const label = await app.getByTestId('cal-month-label').textContent();
		await review.focus();
		for (let i = 0; i < 5; i++) await app.keyboard.press('Alt+ArrowDown'); // +35 days: past the 6 weeks of this month's grid
		await expect.poll(() => dueOf(dbId, ids.Review!)).toBe(`${shiftIso(day(12), 35)}T09:30`);
		await expect(app.getByTestId('cal-month-label')).not.toHaveText(label!);
		await expect(bars(app, ids.Review!).first()).toBeFocused();
	});
});

const shiftIso = (iso: string, n: number) => new Date(new Date(`${iso}T00:00:00Z`).getTime() + n * 86_400_000).toISOString().slice(0, 10);

// ====================================================================================================== unscheduled
test.describe('the unscheduled list', () => {
	test('"Set date" (a field or Today) and dragging a row onto a day give it that date', async ({ app }) => {
		const { dbId, ids } = await createCalDb([{ title: 'Dated', due: day(4) }, { title: 'Alpha' }, { title: 'Bravo' }, { title: 'Charlie' }, { title: 'Delta' }]);
		await openCalendar(app, dbId);

		const panel = app.getByTestId('cal-unscheduled');
		await expect(panel).toBeVisible(); // a side panel on a wide screen: nothing to expand
		await expect(app.getByTestId('cal-unscheduled-count')).toHaveText('4');
		await expect(app.getByTestId('cal-unscheduled-row')).toHaveCount(4);
		const row = (title: string) => app.getByTestId('cal-unscheduled-row').filter({ hasText: title });

		// a date from the field (keyboard path: the new event takes the focus)
		await row('Alpha').getByTestId('cal-set-date').click();
		await row('Alpha').getByTestId('cal-set-date-input').fill(day(15));
		await expect.poll(() => dueOf(dbId, ids.Alpha!)).toBe(day(15));
		await expect(cell(app, day(15)).getByTestId('cal-event')).toHaveText('Alpha');
		await expect(bars(app, ids.Alpha!)).toBeFocused();
		await expect(app.getByTestId('cal-unscheduled-count')).toHaveText('3');

		// today
		await row('Bravo').getByTestId('cal-set-date').click();
		await row('Bravo').getByTestId('cal-set-today').click();
		await expect.poll(() => dueOf(dbId, ids.Bravo!)).toBe(todayIso());
		await expect(app.getByTestId('cal-unscheduled-count')).toHaveText('2');

		// a date in another month turns the page to it
		const label = await app.getByTestId('cal-month-label').textContent();
		await row('Charlie').getByTestId('cal-set-date').click();
		await row('Charlie').getByTestId('cal-set-date-input').fill(nextMonthDay(25));
		await expect.poll(() => dueOf(dbId, ids.Charlie!)).toBe(nextMonthDay(25));
		await expect(app.getByTestId('cal-month-label')).not.toHaveText(label!);
		await expect(bars(app, ids.Charlie!)).toHaveCount(1);
		await app.getByTestId('cal-today').click();

		// drag onto a day
		await dragTo(app, row('Delta').getByTestId('cal-unscheduled-open'), cell(app, day(18)), 10);
		await expect.poll(() => dueOf(dbId, ids.Delta!)).toBe(day(18));
		await expect(cell(app, day(18)).getByTestId('cal-event')).toHaveText('Delta');
		await expect(app.getByTestId('cal-unscheduled-empty')).toHaveText('Every row has a date.');
		await expect(app.getByTestId('db-row-peek')).toHaveCount(0);

		await reload(app);
		await expect(cell(app, day(18)).getByTestId('cal-event')).toHaveCount(1);
		await expect(app.getByTestId('cal-unscheduled-row')).toHaveCount(0);

		// undo gives the row back to the list
		await app.getByTestId('calendar-view').click({ position: { x: 4, y: 4 } });
		await dragTo(app, bars(app, ids.Delta!), cell(app, day(21)));
		await expect.poll(() => dueOf(dbId, ids.Delta!)).toBe(day(21));
		await app.keyboard.press('Control+z');
		await expect.poll(() => dueOf(dbId, ids.Delta!)).toBe(day(18));
	});

	test('a row in the unscheduled list opens like any other row', async ({ app }) => {
		const { dbId, ids } = await createCalDb([{ title: 'No date' }]);
		await openCalendar(app, dbId);
		await app.getByTestId('cal-unscheduled-open').click();
		await expect(app.getByTestId('db-row-peek')).toBeVisible();
		expect(await dueOf(dbId, ids['No date']!)).toBeNull();
	});
});

// ====================================================================================================== +N more
test.describe('crowded days', () => {
	test('a day shows three events and "+N more", whose popover lists them all and opens a row', async ({ app }) => {
		const titles = ['One', 'Two', 'Three', 'Four', 'Five'];
		const { dbId, ids } = await createCalDb(titles.map((title) => ({ title, due: day(14) })));
		await openCalendar(app, dbId);

		await expect(cell(app, day(14)).getByTestId('cal-event')).toHaveCount(3);
		const more = app.getByTestId(`cal-more-${day(14)}`);
		await expect(more).toHaveText('+2 more');
		await more.click();
		const pop = app.getByTestId('cal-more-popover');
		await expect(pop).toBeVisible();
		await expect(pop.getByTestId('cal-more-event')).toHaveText(titles);
		await app.keyboard.press('Escape');
		await expect(pop).toHaveCount(0);

		await more.click();
		await pop.getByTestId('cal-more-event').nth(4).click();
		await expect(pop).toHaveCount(0);
		await expect(app.getByTestId('db-row-peek')).toBeVisible();
		await expect(app).toHaveURL(new RegExp(`row=${ids.Five}`));
	});

	test('a range crossing a crowded day keeps its bar and counts toward the popover', async ({ app }) => {
		// a middle day of the week, so the three-day range stays in one week
		const c = [10, 11, 12, 13, 14, 15, 16].find((d) => weekdayOf(day(d)) >= 1 && weekdayOf(day(d)) <= 5)!;
		const { dbId, ids } = await createCalDb([
			{ title: 'Long', due: `${day(c - 1)}/${day(c + 1)}` },
			{ title: 'A', due: day(c) },
			{ title: 'B', due: day(c) },
			{ title: 'C', due: day(c) }
		]);
		await openCalendar(app, dbId);
		await expect(bars(app, ids.Long!)).toHaveCount(1);
		await expect(cell(app, day(c - 1)).getByTestId('cal-event')).toHaveCount(1);
		// the day in the middle: the bar of Long passes through it (lane 1), A and B fit beside it, C is the "+1 more"
		await expect(cell(app, day(c)).getByTestId('cal-event')).toHaveCount(2);
		await expect(app.getByTestId(`cal-more-${day(c)}`)).toHaveText('+1 more');
		await app.getByTestId(`cal-more-${day(c)}`).click();
		await expect(app.getByTestId('cal-more-popover').getByTestId('cal-more-event')).toHaveText([/^\s*Long\b/, 'A', 'B', 'C']);
	});
});

// ================================================================================================ month navigation
test.describe('navigating months', () => {
	test('Prev / Next / Today change the month and the events shown, and Today comes back', async ({ app }) => {
		const { dbId, ids } = await createCalDb([
			{ title: 'This month', due: day(15) },
			{ title: 'Next month', due: nextMonthDay(15) }
		]);
		await openCalendar(app, dbId);
		const label = app.getByTestId('cal-month-label');
		const first = (await label.textContent())!;
		await expect(label).toContainText(String(YEAR));
		await expect(bars(app, ids['This month']!)).toHaveCount(1);

		await app.getByTestId('cal-next').click();
		await expect(label).not.toHaveText(first);
		await expect(bars(app, ids['Next month']!)).toHaveCount(1);
		await expect(bars(app, ids['This month']!)).toHaveCount(0);
		expect(await cell(app, nextMonthDay(15)).getAttribute('data-in-month')).toBe('');

		await app.getByTestId('cal-prev').click();
		await app.getByTestId('cal-prev').click();
		await expect(bars(app, ids['This month']!)).toHaveCount(0);
		await expect(bars(app, ids['Next month']!)).toHaveCount(0);
		await app.getByTestId('cal-today').click();
		await expect(label).toHaveText(first);
		await expect(bars(app, ids['This month']!)).toHaveCount(1);

		// a whole year forward crosses a December (and the label shows the next year), Today comes back
		for (let i = 0; i < 12; i++) await app.getByTestId('cal-next').click();
		await expect(label).toContainText(String(YEAR + 1));
		await app.getByTestId('cal-today').click();
		await expect(label).toHaveText(first);
	});
});

// ======================================================================================== first day and weekends
test.describe('first day of the week and weekends', () => {
	test('Monday first and no weekends: five columns, a weekend-only event is explained, and Layout changes it', async ({ app }) => {
		const sat = [1, 2, 3, 4, 5, 6, 7].map((d) => day(d)).find((d) => weekdayOf(d) === 6)!; // a Saturday of this month
		const mon = [8, 9, 10, 11, 12, 13, 14].map((d) => day(d)).find((d) => weekdayOf(d) === 1)!;
		const { dbId, ids } = await createCalDb(
			[
				{ title: 'Weekday', due: mon },
				{ title: 'Weekend', due: sat }
			],
			{ firstDay: 1, showWeekends: false }
		);
		await openCalendar(app, dbId);

		const header = app.getByTestId('cal-grid').locator(':scope > div > div').first().locator(':scope > div');
		await expect(header).toHaveCount(5);
		await expect(header.first()).toHaveText(/^Mon/);
		await expect(header.last()).toHaveText(/^Fri/);
		await expect(cell(app, sat)).toHaveCount(0);
		await expect(cell(app, mon)).toHaveCount(1);
		expect(await app.locator('[data-cal-day]').count() % 5).toBe(0);
		await expect(bars(app, ids.Weekday!)).toHaveCount(1);
		await expect(bars(app, ids.Weekend!)).toHaveCount(0);
		await expect(app.getByTestId('cal-hidden-note')).toContainText('1 event is on weekend days that are hidden');

		// Layout: show weekends, week starts on Sunday
		await app.getByTestId('db-layout').click();
		await app.getByTestId('db-layout-weekends').check();
		await app.getByTestId('db-layout-first-day').selectOption('0');
		await app.keyboard.press('Escape');
		await expect(header).toHaveCount(7);
		await expect(header.first()).toHaveText(/^Sun/);
		await expect(bars(app, ids.Weekend!)).toHaveCount(1);
		await expect(app.getByTestId('cal-hidden-note')).toHaveCount(0);
		await expect.poll(async () => {
			const s = await ok<{ schema: { views: { firstDay?: number; showWeekends?: boolean }[] } }>(await me.get(`/api/pages/${dbId}`));
			return [s.schema.views[0]!.firstDay, s.schema.views[0]!.showWeekends];
		}).toEqual([0, true]);

		await reload(app);
		await expect(header).toHaveCount(7);
	});

	test('a Saturday-first week starts its grid on a Saturday', async ({ app }) => {
		const { dbId } = await createCalDb([], { firstDay: 6 });
		await openCalendar(app, dbId);
		const header = app.getByTestId('cal-grid').locator(':scope > div > div').first().locator(':scope > div');
		await expect(header.first()).toHaveText(/^Sat/);
		const firstCell = await app.locator('[data-cal-day]').first().getAttribute('data-cal-day');
		expect(weekdayOf(firstCell!)).toBe(6);
	});
});

// ======================================================================================================= read-only
test.describe('a locked database', () => {
	test('can be looked at and opened but not changed: no add, no drag, no keyboard move, no set date', async ({ app }) => {
		const { dbId, ids } = await createCalDb([
			{ title: 'Fixed', due: `${day(12)}T09:30` },
			{ title: 'Loose' }
		]);
		await lock(dbId);
		await openCalendar(app, dbId);
		await expect(app.getByTestId('db-readonly')).toBeVisible();

		await expect(app.locator('[data-testid^="cal-add-"]')).toHaveCount(0);
		await expect(app.getByTestId('cal-set-date')).toHaveCount(0);
		await expect(bars(app, ids.Fixed!)).toHaveAttribute('data-movable', 'false');
		await expect(app.getByTestId('cal-unscheduled-row')).toHaveCount(1); // looking is allowed

		// a drag, a keyboard move and a double click change nothing
		await dragTo(app, bars(app, ids.Fixed!), cell(app, day(20)));
		await expect(app.getByTestId('cal-drag-ghost')).toHaveCount(0);
		await bars(app, ids.Fixed!).focus();
		await app.keyboard.press('Alt+ArrowRight');
		await dragTo(app, app.getByTestId('cal-unscheduled-open'), cell(app, day(21)), 10);
		await cell(app, day(22)).dblclick({ position: { x: 6, y: 50 } });
		await app.waitForTimeout(500);
		await expect(cell(app, day(12)).getByTestId('cal-event')).toHaveCount(1);
		const rows = await rowsOf(dbId);
		expect(rows).toHaveLength(2);
		expect(await dueOf(dbId, ids.Fixed!)).toBe(`${day(12)}T09:30`);
		expect(await dueOf(dbId, ids.Loose!)).toBeNull();

		// opening a row still works
		await bars(app, ids.Fixed!).click();
		await expect(app.getByTestId('db-row-peek')).toBeVisible();
		await lock(dbId, false);
	});
});

// ========================================================================================================= phone
test.describe('at 375 px', () => {
	test('a compact agenda replaces the grid, nothing overflows sideways, and every control is a touch target', async ({ app }) => {
		const { dbId, ids } = await createCalDb([
			{ title: 'Sprint', due: `${day(10)}/${day(17)}` },
			{ title: 'Standup', due: `${day(12)}T09:30` },
			{ title: 'Launch', due: day(20) },
			{ title: 'Launch party', due: day(20) },
			{ title: 'Someday' }
		]);
		await openCalendar(app, dbId, { width: 375, height: 812 });

		await expect(app.getByTestId('cal-grid')).toBeHidden();
		await expect(app.getByTestId('cal-agenda')).toBeVisible();
		await expect(app.getByTestId(`cal-agenda-day-${day(10)}`).getByTestId('cal-agenda-event')).toHaveText(/Sprint/);
		await expect(app.getByTestId(`cal-agenda-day-${day(12)}`)).toContainText(/Standup/);
		await expect(app.getByTestId(`cal-agenda-day-${day(20)}`).getByTestId('cal-agenda-event')).toHaveCount(2);
		const days = await app.locator('[data-testid^="cal-agenda-day-"]').evaluateAll((els) => els.map((el) => el.getAttribute('data-testid')!.slice('cal-agenda-day-'.length)));
		expect(days).toEqual([...days].sort());
		expect(days).toEqual([day(10), day(12), day(20)]);

		// the unscheduled list is a collapsed section
		const toggle = app.getByTestId('cal-unscheduled-toggle');
		await expect(toggle).toHaveAttribute('aria-expanded', 'false');
		await expect(app.getByTestId('cal-unscheduled-row')).toBeHidden();
		await toggle.click();
		await expect(toggle).toHaveAttribute('aria-expanded', 'true');
		await expect(app.getByTestId('cal-unscheduled-row')).toBeVisible();
		await app.getByTestId('cal-set-date').click();
		await app.getByTestId('cal-set-today').click();
		await expect.poll(() => dueOf(dbId, ids.Someday!)).toBe(todayIso());
		await expect(app.getByTestId(`cal-agenda-day-${todayIso()}`)).toContainText('Someday');

		// month navigation works on a phone too
		const label = await app.getByTestId('cal-month-label').textContent();
		await app.getByTestId('cal-next').click();
		await expect(app.getByTestId('cal-month-label')).not.toHaveText(label!);
		await expect(app.getByTestId('cal-agenda-empty')).toBeVisible();
		await app.getByTestId('cal-today').click();

		// add a row (today, which is in the month shown)
		const before = (await rowsOf(dbId)).length;
		await app.getByTestId('cal-agenda-add').click();
		await expect.poll(async () => (await rowsOf(dbId)).length).toBe(before + 1);

		// no sideways scrolling of the page
		const overflow = await app.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
		expect(overflow, 'horizontal overflow of the page').toBeLessThanOrEqual(0);

		// touch targets
		for (const id of ['cal-prev', 'cal-today', 'cal-next', 'cal-agenda-add', 'cal-unscheduled-toggle']) {
			const box = (await app.getByTestId(id).first().boundingBox())!;
			expect(box.height, `${id} is at least 40 px tall`).toBeGreaterThanOrEqual(39.5);
		}
		for (const b of await app.getByTestId('cal-agenda-event').all()) expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(39.5);

		// an agenda event opens the row
		await app.getByTestId('cal-agenda-event').filter({ hasText: 'Launch party' }).click();
		await expect(app.getByTestId('db-row-peek')).toBeVisible();
	});
});

// ============================================================================================ dark and light mode
for (const scheme of ['dark', 'light'] as const) {
	test.describe(`${scheme} mode`, () => {
		test.use({ colorScheme: scheme });

		test('the grid, the set-date field, the +N more popover, the drag ghost and the agenda are readable', async ({ app }) => {
			const { dbId, ids } = await createCalDb([
				{ title: 'Range event', due: `${day(10)}/${day(17)}` },
				{ title: 'Timed', due: `${day(3)}T14:00` },
				{ title: 'Past', due: day(1) },
				{ title: 'Alpha', due: day(14) },
				{ title: 'Beta', due: day(14) },
				{ title: 'Gamma', due: day(14) },
				{ title: 'Delta', due: day(14) },
				{ title: 'Epsilon', due: day(14) },
				{ title: 'Unplanned' }
			]);
			await openCalendar(app, dbId);
			await expectTextReadable(app, scheme, '[data-testid="calendar-view"]', 20);
			await expectReadable(app, scheme);
			expect((await app.evaluate(() => getComputedStyle(document.body).backgroundColor)) === 'rgb(10, 10, 10)' ? 'dark' : 'light').toBe(scheme);

			// the set-date field
			await app.getByTestId('cal-set-date').click();
			await expect(app.getByTestId('cal-set-date-input')).toBeVisible();
			await expectReadable(app, scheme);
			await expectTextReadable(app, scheme, '[data-testid="cal-unscheduled"]', 2);
			await app.getByTestId('cal-set-date').click();

			// the +N more popover
			await app.getByTestId(`cal-more-${day(14)}`).click();
			await expect(app.getByTestId('cal-more-popover')).toBeVisible();
			await expectTextReadable(app, scheme, '[data-testid="cal-more-popover"]', 3);
			await expectReadable(app, scheme);
			await app.keyboard.press('Escape');
			await expect(app.getByTestId('cal-more-popover')).toHaveCount(0);

			// the ghost that follows the pointer, and the highlighted drop days
			const bar = bars(app, ids['Range event']!).first();
			const a = (await bar.boundingBox())!;
			const t = (await cell(app, day(24)).boundingBox())!;
			await app.mouse.move(a.x + 12, a.y + a.height / 2);
			await app.mouse.down();
			await app.mouse.move(t.x + 20, t.y + 14, { steps: 8 });
			await expect(app.getByTestId('cal-drag-ghost')).toBeVisible();
			await expectTextReadable(app, scheme, '[data-testid="calendar-view"]', 20);
			await app.keyboard.press('Escape');
			await app.mouse.up();

			// the phone layout
			await app.setViewportSize({ width: 375, height: 812 });
			await expect(app.getByTestId('cal-agenda')).toBeVisible();
			await expectTextReadable(app, scheme, '[data-testid="cal-agenda"]', 5);
			await app.getByTestId('cal-unscheduled-toggle').click();
			await expectTextReadable(app, scheme, '[data-testid="cal-unscheduled"]', 2);
			await expectReadable(app, scheme);
		});
	});
}
