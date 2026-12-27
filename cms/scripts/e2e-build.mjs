// Runs the Playwright suite against the compiled production bundle (see playwright.config.ts, TARGET=build).
// usage: npm run test:e2e:build [-- playwright args]
import { spawn } from 'node:child_process';

const child = spawn(process.execPath, ['node_modules/@playwright/test/cli.js', 'test', ...process.argv.slice(2)], {
	stdio: 'inherit',
	env: { ...process.env, TARGET: 'build' }
});
child.on('exit', (code, signal) => process.exit(code ?? (signal ? 1 : 0)));
