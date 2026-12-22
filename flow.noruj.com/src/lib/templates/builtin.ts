import type { COLORS, Property, View } from '#lib/schemas.js';
import { bold, bullets, callout, code, codeBlock, doc, h, hr, italic, numbered, p, quote, table, tasks, text, toggle } from './blocks.js';
import type { BuiltinTemplate, TemplateRow } from './types.js';

// The templates that ship with the app. Original wording; each one is plain data that the server copies into new pages
// (it is never modified). Documents use only blocks the editor really has; databases use the app's property types, and
// date cells may be written as `+3d` (three days from the day the template is used).

const select = (id: string, name: string, options: [id: string, name: string, color: (typeof COLORS)[number]][]): Property => ({
	id,
	name,
	type: 'select',
	options: options.map(([oid, oname, color]) => ({ id: oid, name: oname, color }))
});
const table_ = (): View => ({ id: 'table', type: 'table', name: 'Table' });
const board = (groupBy: string): View => ({ id: 'board', type: 'board', name: 'Board', groupBy });
const row = (props: TemplateRow['props']): TemplateRow => ({ props });

// ------------------------------------------------------------------------------------------------ documents

const meetingNotes: BuiltinTemplate = {
	id: 'builtin-meeting-notes',
	name: 'Meeting notes',
	description: 'Agenda, notes, decisions and action items for one meeting.',
	category: 'Work',
	kind: 'doc',
	title: 'Meeting notes',
	icon: '📝',
	content: doc(
		p(bold('Date: '), italic('today'), '   ', bold('Attendees: '), italic('who was there')),
		callout('📌', p(bold('Goal. '), 'One sentence: what should be true when this meeting ends?')),
		h(2, 'Agenda'),
		numbered('Check-in and context', 'Main topic', 'Open questions', 'Wrap-up'),
		h(2, 'Notes'),
		bullets('Write what was said, not what was planned.', ['Use ', code('Tab'), ' to nest a point under another.']),
		h(2, 'Decisions'),
		bullets('What was decided, and by whom?'),
		h(2, 'Action items'),
		tasks('Name · what · by when', 'Name · what · by when', ['Send these notes to everyone who attended', false]),
		toggle('Parking lot', p('Ideas that came up but do not belong in this meeting.')),
		hr(),
		p(italic('Next meeting: '))
	)
};

const weeklyPlan: BuiltinTemplate = {
	id: 'builtin-weekly-plan',
	name: 'Weekly plan',
	description: 'Three outcomes, a day-by-day table and a Friday review.',
	category: 'Planning',
	kind: 'doc',
	title: 'Week of …',
	icon: '🗓️',
	content: doc(
		callout('💡', p(bold('Pick three outcomes, not thirty tasks.'), ' Anything else is a bonus.')),
		h(2, 'Top three outcomes'),
		tasks('Outcome one', 'Outcome two', 'Outcome three'),
		h(2, 'The week'),
		table(
			['Day', 'Focus', 'Fixed commitments', 'Notes'],
			['Monday', '', '', ''],
			['Tuesday', '', '', ''],
			['Wednesday', '', '', ''],
			['Thursday', '', '', ''],
			['Friday', '', '', '']
		),
		h(2, 'Not this week'),
		bullets('Things you are deliberately leaving for later'),
		h(2, 'Friday review'),
		bullets('What went well?', 'What got in the way?', 'What will I do differently next week?')
	)
};

const dailyJournal: BuiltinTemplate = {
	id: 'builtin-daily-journal',
	name: 'Daily journal',
	description: 'A calm page for the morning, the day and the evening.',
	category: 'Personal',
	kind: 'doc',
	title: 'Journal',
	icon: '📔',
	content: doc(
		quote('Write for ten minutes. Keep it honest and keep it short.'),
		h(2, 'Morning'),
		p(bold('I am grateful for: ')),
		p(bold('Today I want to: ')),
		h(2, 'Highlights'),
		bullets('Something small that went well', 'Something I learned'),
		h(2, 'Evening'),
		p('How did the day feel? What would I keep, and what would I change?'),
		toggle('Mood and energy', p('Mood (1–5): '), p('Energy (1–5): '), p('Sleep (hours): ')),
		h(2, 'Tomorrow'),
		tasks('The one thing that matters most', 'Something to look forward to')
	)
};

const projectBrief: BuiltinTemplate = {
	id: 'builtin-project-brief',
	name: 'Project brief',
	description: 'Goals, scope, milestones and risks on a single page.',
	category: 'Work',
	kind: 'doc',
	title: 'Project brief',
	icon: '🎯',
	content: doc(
		h(2, 'Overview'),
		p('In two or three sentences: what are we making, for whom, and why now?'),
		h(2, 'Goals'),
		bullets('The outcome that tells us this worked', 'A second outcome, measurable if possible'),
		h(2, 'Not in scope'),
		bullets('What this project will deliberately not do'),
		h(2, 'Milestones'),
		table(['Milestone', 'Owner', 'Target date', 'Status'], ['Kick-off', '', '', 'Planned'], ['First usable version', '', '', 'Planned'], ['Launch', '', '', 'Planned']),
		h(2, 'Risks'),
		callout('⚠️', p(bold('What could stop this? '), 'List the top risks and what you will do about each.')),
		h(2, 'Open questions'),
		tasks('Question to answer before starting'),
		toggle('Background and links', p('Context, earlier decisions, related pages.'))
	)
};

const decisionLog: BuiltinTemplate = {
	id: 'builtin-decision-log',
	name: 'Decision log',
	description: 'Write down what you decided and why, so future you remembers.',
	category: 'Work',
	kind: 'doc',
	title: 'Decision log',
	icon: '⚖️',
	content: doc(
		callout('💡', p('Log a decision when it is made. The reasoning is worth more than the result: it is what you will want in six months.')),
		h(2, 'Log'),
		table(
			['Date', 'Decision', 'Why', 'Alternatives considered', 'Review on'],
			['', 'We will …', '', '', ''],
			['', '', '', '', ''],
			['', '', '', '', '']
		),
		h(2, 'How to write an entry'),
		toggle('A good entry answers four questions', numbered('What did we decide?', 'What problem does it solve?', 'What else did we consider, and why not?', 'When will we check that it worked?')),
		toggle('Reversing a decision', p('Add a new row that says so and link back to the original instead of editing history.'))
	)
};

const travelPlan: BuiltinTemplate = {
	id: 'builtin-travel-plan',
	name: 'Travel plan',
	description: 'Itinerary, bookings and a packing list for a trip.',
	category: 'Personal',
	kind: 'doc',
	title: 'Trip to …',
	icon: '✈️',
	content: doc(
		callout('📌', p(bold('Dates: '), '   ', bold('Where: '), '   ', bold('Budget: '))),
		h(2, 'Itinerary'),
		table(['Day', 'Morning', 'Afternoon', 'Evening'], ['Day 1', 'Arrive', '', ''], ['Day 2', '', '', ''], ['Day 3', '', '', ''], ['Last day', '', '', 'Travel home']),
		h(2, 'Bookings'),
		toggle('Flights and transport', p('Confirmation numbers, times, terminals.')),
		toggle('Places to stay', p('Address, check-in time, host contact.')),
		h(2, 'Packing list'),
		tasks('Passport / ID', 'Chargers and adapter', 'Medication', 'Weather-appropriate clothes'),
		h(2, 'Before you leave'),
		tasks('Tell the bank and download offline maps', 'Water the plants'),
		h(2, 'Ideas and notes'),
		bullets('Places that are worth a detour')
	)
};

const studyNotes: BuiltinTemplate = {
	id: 'builtin-study-notes',
	name: 'Study notes',
	description: 'Cues, key ideas, a summary and questions to test yourself.',
	category: 'Learning',
	kind: 'doc',
	title: 'Study notes',
	icon: '🎓',
	content: doc(
		p(bold('Topic: '), '   ', bold('Source: ')),
		h(2, 'Key ideas'),
		bullets('The central idea in your own words', 'A second idea, and how it connects to the first'),
		h(2, 'Cue and notes'),
		table(['Cue (a question or keyword)', 'Notes'], ['What is …?', ''], ['Why does … matter?', ''], ['How does … work?', '']),
		h(2, 'Worked example'),
		codeBlock('// write the example here\nconst total = [1, 2, 3].reduce((sum, n) => sum + n, 0);', 'js'),
		callout('✅', p(bold('Summary. '), 'Close the page and write three sentences from memory.')),
		h(2, 'Test yourself'),
		toggle('Question 1', p('Write the question here, then the answer inside this toggle.')),
		toggle('Question 2', p('Hide the answer and try to recall it before opening.')),
		h(2, 'To review next week'),
		tasks('Re-read the parts that felt shaky')
	)
};

const gettingStarted: BuiltinTemplate = {
	id: 'builtin-getting-started',
	name: 'Getting started',
	description: 'A short tour of pages, blocks, databases, search and the trash.',
	category: 'Learning',
	kind: 'doc',
	title: 'Getting started',
	icon: '👋',
	content: doc(
		p('Welcome. This page is yours: edit it, move it, or delete it whenever you like.'),
		h(2, 'Write with blocks'),
		p('Type ', code('/'), ' on an empty line to insert a block: headings, lists, a checklist, a table, a callout, a code block or an image.'),
		bullets(['Select text and press ', code('Ctrl+B'), ' for ', bold('bold'), ' or ', code('Ctrl+I'), ' for ', italic('italic'), '.'], 'Start a line with "- " for a bullet, "1. " for a numbered list or "[ ] " for a checklist.'),
		tasks(['Open this page', true], 'Tick this box', 'Add a new page from the sidebar'),
		callout('💡', p(bold('Tip. '), 'Callouts are good for things you do not want to miss. Click the icon to change it.')),
		toggle('A toggle hides detail until you need it', p('Anything can go inside: text, lists, even another toggle.')),
		h(2, 'Organise'),
		numbered('Drag pages in the sidebar to reorder or nest them.', 'Mark the ones you use most as favorites.', 'Press Ctrl+K to search every page, document text and database row.'),
		table(['You want to…', 'Do this'], ['Plan a project or track tasks', 'Create a database and switch to the board view'], ['Start from a ready-made page', 'Open Templates in the sidebar'], ['Get your data out', 'Settings → Export']),
		h(2, 'Code and dividers'),
		codeBlock('npm run dev', 'bash'),
		hr(),
		p(text('Deleted something by mistake? It waits in the Trash until you remove it for good.', 'italic'))
	)
};

// ------------------------------------------------------------------------------------------------ databases

const readingList: BuiltinTemplate = {
	id: 'builtin-reading-list',
	name: 'Reading list',
	description: 'Books and articles with status, rating and a link.',
	category: 'Personal',
	kind: 'database',
	title: 'Reading list',
	icon: '📚',
	schema: {
		properties: [
			{ id: 'title', name: 'Title', type: 'title' },
			{ id: 'author', name: 'Author', type: 'text' },
			select('status', 'Status', [
				['want', 'Want to read', 'gray'],
				['reading', 'Reading', 'blue'],
				['finished', 'Finished', 'green']
			]),
			{ id: 'rating', name: 'Rating (1–5)', type: 'number' },
			{ id: 'finished_on', name: 'Finished on', type: 'date' },
			{ id: 'link', name: 'Link', type: 'url' }
		],
		views: [table_(), board('status')]
	},
	rows: [
		row({ title: 'Meditations', author: 'Marcus Aurelius', status: 'finished', rating: 5, finished_on: '+0d' }),
		row({ title: 'Walden', author: 'Henry David Thoreau', status: 'reading' }),
		row({ title: 'Pride and Prejudice', author: 'Jane Austen', status: 'want' }),
		row({ title: 'The Art of War', author: 'Sun Tzu', status: 'want' }),
		row({ title: 'A short essay worth saving', status: 'want', link: 'https://example.com/essay' })
	]
};

const taskTracker: BuiltinTemplate = {
	id: 'builtin-task-tracker',
	name: 'Task tracker',
	description: 'A to-do board with status, due date and priority.',
	category: 'Work',
	kind: 'database',
	title: 'Tasks',
	icon: '✅',
	schema: {
		properties: [
			{ id: 'title', name: 'Task', type: 'title' },
			select('status', 'Status', [
				['todo', 'To do', 'gray'],
				['doing', 'In progress', 'blue'],
				['done', 'Done', 'green']
			]),
			{ id: 'due', name: 'Due', type: 'date' },
			select('priority', 'Priority', [
				['high', 'High', 'red'],
				['medium', 'Medium', 'orange'],
				['low', 'Low', 'gray']
			]),
			{ id: 'notes', name: 'Notes', type: 'text' }
		],
		views: [board('status'), table_()]
	},
	rows: [
		row({ title: 'Plan the week', status: 'done', due: '+0d', priority: 'high' }),
		row({ title: 'Write the project outline', status: 'doing', due: '+2d', priority: 'high', notes: 'Start with the goals section' }),
		row({ title: 'Reply to pending emails', status: 'todo', due: '+1d', priority: 'medium' }),
		row({ title: 'Book the dentist', status: 'todo', due: '+7d', priority: 'low' }),
		row({ title: 'Tidy the desk', status: 'todo', priority: 'low' }),
		row({ title: 'Review the budget', status: 'doing', due: '+4d', priority: 'medium' })
	]
};

const habitTracker: BuiltinTemplate = {
	id: 'builtin-habit-tracker',
	name: 'Habit tracker',
	description: 'One row per day and a checkbox per habit.',
	category: 'Personal',
	kind: 'database',
	title: 'Habits this week',
	icon: '🔁',
	schema: {
		properties: [
			{ id: 'title', name: 'Day', type: 'title' },
			{ id: 'water', name: 'Water', type: 'checkbox' },
			{ id: 'move', name: 'Move', type: 'checkbox' },
			{ id: 'read', name: 'Read', type: 'checkbox' },
			{ id: 'sleep', name: 'In bed by 11', type: 'checkbox' },
			{ id: 'notes', name: 'Notes', type: 'text' }
		],
		views: [table_()]
	},
	rows: [
		row({ title: 'Monday', water: true, move: true, read: false, sleep: true }),
		row({ title: 'Tuesday', water: true, move: false, read: true, sleep: false }),
		row({ title: 'Wednesday', water: false, move: false, read: false, sleep: false }),
		row({ title: 'Thursday', water: false, move: false, read: false, sleep: false }),
		row({ title: 'Friday', water: false, move: false, read: false, sleep: false }),
		row({ title: 'Saturday', water: false, move: false, read: false, sleep: false }),
		row({ title: 'Sunday', water: false, move: false, read: false, sleep: false, notes: 'Plan next week' })
	]
};

const personalCrm: BuiltinTemplate = {
	id: 'builtin-personal-crm',
	name: 'Personal CRM',
	description: 'Keep in touch with people: relationship, last contact and next follow-up.',
	category: 'Personal',
	kind: 'database',
	title: 'People',
	icon: '🤝',
	schema: {
		properties: [
			{ id: 'title', name: 'Name', type: 'title' },
			{ id: 'company', name: 'Company', type: 'text' },
			select('relationship', 'Relationship', [
				['friend', 'Friend', 'green'],
				['colleague', 'Colleague', 'blue'],
				['mentor', 'Mentor', 'purple'],
				['client', 'Client', 'orange']
			]),
			{ id: 'email', name: 'Email', type: 'text' },
			{ id: 'last_contact', name: 'Last contact', type: 'date' },
			{ id: 'follow_up', name: 'Follow up', type: 'date' },
			{ id: 'notes', name: 'Notes', type: 'text' }
		],
		views: [table_(), board('relationship')]
	},
	rows: [
		row({ title: 'Alex Rivera', company: 'Northwind Studio', relationship: 'colleague', email: 'alex@example.com', last_contact: '+0d', follow_up: '+14d', notes: 'Met at the design meetup' }),
		row({ title: 'Sam Okafor', relationship: 'friend', follow_up: '+7d', notes: 'Ask how the move went' }),
		row({ title: 'Dr. Lin Chen', company: 'City University', relationship: 'mentor', follow_up: '+30d' }),
		row({ title: 'Priya Nair', company: 'Harbor & Co', relationship: 'client', email: 'priya@example.com', follow_up: '+3d' })
	]
};

const labBuildLog: BuiltinTemplate = {
	id: 'builtin-lab-build-log',
	name: 'Lab Build Log',
	description: 'Problem, components / BOM, build steps, results and links for a lab project.',
	category: 'Work',
	kind: 'doc',
	title: 'Lab Build Log',
	icon: '🔬',
	content: doc(
		callout('🧪', p(bold('Summary. '), 'One sentence: what are you building or testing, and what defines success?')),
		h(2, 'Problem'),
		p('Describe the problem, bottleneck, or curiosity that sparked this build.'),
		h(2, 'Components / BOM'),
		table(
			['Component', 'Spec / Version', 'Qty', 'Notes'],
			['', '', '1', ''],
			['', '', '1', ''],
			['', '', '1', '']
		),
		h(2, 'Build Steps'),
		numbered('Set up the environment and baseline measurements.', 'Assemble or implement the core change.', 'Run smoke checks and document any surprises.'),
		h(2, 'Results'),
		bullets('What worked as expected?', 'Measured output or benchmarks', 'Follow-up improvements'),
		h(2, 'Links'),
		bullets('Source repository: ', 'Published lab note: ', 'References: ')
	)
};

const architectureSpec: BuiltinTemplate = {
	id: 'builtin-architecture-spec',
	name: 'Architecture Spec (ADR)',
	description: 'Context, decision, trade-offs and verification plan for a technical change.',
	category: 'Work',
	kind: 'doc',
	title: 'ADR: ',
	icon: '🏛️',
	content: doc(
		p(bold('Status: '), italic('Proposed'), '   ', bold('Date: '), italic('today')),
		h(2, 'Context'),
		p('What forces, constraints, or pain points make a decision necessary right now?'),
		h(2, 'Decision'),
		callout('📌', p(bold('Decision. '), 'State clearly what we are choosing to do.')),
		p('Outline the key components, boundaries, and interfaces affected by this change.'),
		h(2, 'Trade-offs'),
		table(
			['Option', 'Pros', 'Cons'],
			['Chosen approach', '', ''],
			['Alternative considered', '', '']
		),
		h(2, 'Verification'),
		tasks('Automated tests pass', 'Manual smoke test completed', 'Rollback path documented')
	)
};

const projectIssueBoard: BuiltinTemplate = {
	id: 'builtin-project-issue-board',
	name: 'Project / Issue Board',
	description: 'Kanban board for tracking issues by status, priority, due date and link.',
	category: 'Work',
	kind: 'database',
	title: 'Project Issues',
	icon: '📋',
	schema: {
		properties: [
			{ id: 'title', name: 'Title', type: 'title' },
			select('status', 'Status', [
				['backlog', 'Backlog', 'gray'],
				['in_progress', 'In Progress', 'blue'],
				['review', 'Review', 'orange'],
				['done', 'Done', 'green']
			]),
			select('priority', 'Priority', [
				['high', 'High', 'red'],
				['medium', 'Medium', 'orange'],
				['low', 'Low', 'gray']
			]),
			{ id: 'due', name: 'Due date', type: 'date' },
			{ id: 'link', name: 'Link', type: 'url' }
		],
		views: [board('status'), table_()]
	},
	rows: [
		row({ title: 'Draft lab post outline', status: 'backlog', priority: 'medium', due: '+7d' }),
		row({ title: 'Polish templates gallery tokens', status: 'in_progress', priority: 'high', due: '+2d' }),
		row({ title: 'Review ADR for D1 schema change', status: 'review', priority: 'high', due: '+1d', link: 'https://noruj.com/lab' }),
		row({ title: 'Publish initial workspace checklist', status: 'done', priority: 'low', due: '+0d' })
	]
};

/** Every template that ships with the app, in gallery order. */
export const BUILTIN_TEMPLATES: readonly BuiltinTemplate[] = [
	gettingStarted,
	labBuildLog,
	architectureSpec,
	projectIssueBoard,
	meetingNotes,
	weeklyPlan,
	dailyJournal,
	projectBrief,
	decisionLog,
	travelPlan,
	studyNotes,
	taskTracker,
	readingList,
	habitTracker,
	personalCrm
];

export const builtinById = (id: string): BuiltinTemplate | undefined => BUILTIN_TEMPLATES.find((t) => t.id === id);
