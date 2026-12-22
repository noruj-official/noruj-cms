import { spawn } from 'node:child_process';

const apps = [
	{ name: 'flow', color: '\x1b[36m', cwd: 'flow.noruj.com', args: ['run', 'dev', '--', '--port', '5173'] },
	{ name: 'site', color: '\x1b[33m', cwd: 'noruj.com', args: ['run', 'dev', '--', '--port', '5174'] }
];

const reset = '\x1b[0m';
const children = [];

function prefix(label, color, stream, target) {
	let buf = '';
	stream.on('data', (chunk) => {
		buf += chunk.toString();
		const lines = buf.split(/\r?\n/);
		buf = lines.pop() ?? '';
		for (const line of lines) {
			target.write(`${color}[${label}]${reset} ${line}\n`);
		}
	});
	stream.on('end', () => {
		if (buf) target.write(`${color}[${label}]${reset} ${buf}\n`);
	});
}

for (const app of apps) {
	const child = spawn('npm', app.args, {
		cwd: app.cwd,
		env: { ...process.env, FLOW_API_URL: 'http://localhost:5173' },
		stdio: ['ignore', 'pipe', 'pipe']
	});
	prefix(app.name, app.color, child.stdout, process.stdout);
	prefix(app.name, app.color, child.stderr, process.stderr);
	child.on('exit', (code) => {
		if (code !== 0 && code !== null) {
			console.error(`${app.color}[${app.name}]${reset} exited with code ${code}`);
		}
	});
	children.push(child);
}

console.log('Starting both apps in parallel:');
console.log('  flow.noruj.com -> http://localhost:5173');
console.log('  noruj.com      -> http://localhost:5174 (syncs Lab from http://localhost:5173)');

const shutdown = () => {
	for (const child of children) {
		try {
			child.kill('SIGINT');
		} catch {}
	}
	process.exit(0);
};

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
