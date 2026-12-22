import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const ROOT = process.cwd();
const WRANGLER_CONFIG = resolve(ROOT, "wrangler.jsonc");
const CF_CONFIG = resolve(ROOT, "cloudflare.config.ts");
const ENV_PROD = resolve(ROOT, ".env.production");
const DB_NAME = "noruj-lab";

function spawnNpx(args, opts = {}) {
	const baseOpts = {
		cwd: ROOT,
		stdio: opts.stdio ?? "inherit",
		input: opts.input,
		encoding: "utf8",
	};
	return process.platform === "win32"
		? spawnSync(["npx", ...args].join(" "), { ...baseOpts, shell: true })
		: spawnSync("npx", args, baseOpts);
}

function run(args, opts = {}) {
	const result = spawnNpx(args, opts);
	if (result.status !== 0) {
		throw new Error(`Command failed: npx ${args.join(" ")}`);
	}
	return result.stdout ?? "";
}

function parseDotEnv(filePath) {
	const raw = readFileSync(filePath, "utf8");
	const vars = {};
	for (const line of raw.split(/\r?\n/)) {
		const trimmed = line.trim();
		if (!trimmed || trimmed.startsWith("#")) continue;
		const eq = trimmed.indexOf("=");
		if (eq <= 0) continue;
		const key = trimmed.slice(0, eq).trim();
		let value = trimmed.slice(eq + 1).trim();
		if (
			(value.startsWith('"') && value.endsWith('"')) ||
			(value.startsWith("'") && value.endsWith("'"))
		) {
			value = value.slice(1, -1);
		}
		if (value !== "") {
			vars[key] = value;
		}
	}
	return vars;
}

function syncAccountConfig(accountId) {
	if (existsSync(WRANGLER_CONFIG)) {
		const raw = readFileSync(WRANGLER_CONFIG, "utf8");
		const updated = raw.replace(
			/"account_id"\s*:\s*"[^"]+"/,
			`"account_id": "${accountId}"`,
		);
		if (updated !== raw) {
			writeFileSync(WRANGLER_CONFIG, updated, "utf8");
			console.log(`   Updated wrangler.jsonc with account_id ${accountId}`);
		}
	}
	if (existsSync(CF_CONFIG)) {
		const raw = readFileSync(CF_CONFIG, "utf8");
		const updated = raw.replace(
			/accountId:\s*"[^"]+"/,
			`accountId: "${accountId}"`,
		);
		if (updated !== raw) {
			writeFileSync(CF_CONFIG, updated, "utf8");
			console.log(`   Updated cloudflare.config.ts with accountId ${accountId}`);
		}
	}
}

function ensureAuth() {
	console.log("1/5 Checking Cloudflare authentication...");
	const cfCheck = spawnNpx(["cf", "auth", "whoami"], { stdio: "pipe" });
	if (cfCheck.status !== 0) {
		console.error("Not logged in to Cloudflare CLI (cf). Run: npx cf auth login");
		process.exit(1);
	}
	const check = spawnNpx(["wrangler", "whoami", "--json"], { stdio: "pipe" });
	if (check.status !== 0) {
		console.error("Not logged in to Cloudflare. Run: npx wrangler login");
		process.exit(1);
	}
	try {
		const info = JSON.parse(check.stdout);
		const accounts = Array.isArray(info.accounts) ? info.accounts : [];
		if (accounts.length > 0) {
			let currentId = null;
			if (existsSync(WRANGLER_CONFIG)) {
				const m = readFileSync(WRANGLER_CONFIG, "utf8").match(
					/"account_id"\s*:\s*"([^"]+)"/,
				);
				currentId = m?.[1] ?? null;
			}
			const selected =
				accounts.length > 1 && currentId
					? (accounts.find((a) => a.id === currentId) ?? accounts[0])
					: accounts[0];
			console.log(`   Logged in as ${info.email ?? "Cloudflare user"} (${selected.name}: ${selected.id})`);
			syncAccountConfig(selected.id);
		}
	} catch {
		// Non-fatal if whoami output isn't JSON
	}
}

function ensureD1Database() {
	console.log(`2/5 Checking D1 database '${DB_NAME}'...`);
	const out = run(["wrangler", "d1", "list", "--json"], { stdio: "pipe" });
	const list = JSON.parse(out);
	const existing = Array.isArray(list)
		? list.find((db) => db.name === DB_NAME)
		: undefined;

	if (existing) {
		console.log(`   Found D1 '${DB_NAME}' (${existing.uuid})`);
		return existing.uuid;
	}

	console.log(`   Creating D1 database '${DB_NAME}'...`);
	run(["wrangler", "d1", "create", DB_NAME]);
	const afterOut = run(["wrangler", "d1", "list", "--json"], { stdio: "pipe" });
	const afterList = JSON.parse(afterOut);
	const created = Array.isArray(afterList)
		? afterList.find((db) => db.name === DB_NAME)
		: undefined;
	if (created?.uuid && existsSync(WRANGLER_CONFIG)) {
		const cfg = readFileSync(WRANGLER_CONFIG, "utf8").replace(
			/"database_id"\s*:\s*"[^"]+"/,
			`"database_id": "${created.uuid}"`,
		);
		writeFileSync(WRANGLER_CONFIG, cfg, "utf8");
		console.log(`   Updated wrangler.jsonc with database_id ${created.uuid}`);
	}
	return created?.uuid;
}

function migrateRemoteD1() {
	console.log(`3/5 Applying remote D1 migrations for '${DB_NAME}'...`);
	run(["wrangler", "d1", "migrations", "apply", DB_NAME, "--remote"], {
		input: "y\n",
		stdio: ["pipe", "inherit", "inherit"],
	});
}

function buildAndDeploy() {
	console.log("4/5 Building production bundle and deploying Worker via cf...");
	run(["vite", "build", "--mode", "production"]);
	const deployArgs = existsSync(ENV_PROD)
		? ["cf", "deploy", "--secrets-file", ENV_PROD]
		: ["cf", "deploy"];
	run(deployArgs);
}

function pushSecrets() {
	if (!existsSync(ENV_PROD)) {
		console.warn("5/5 Skipping secrets: .env.production not found.");
		return;
	}
	const vars = parseDotEnv(ENV_PROD);
	const keys = Object.keys(vars);
	if (keys.length === 0) {
		console.warn("5/5 Skipping secrets: .env.production is empty.");
		return;
	}
	console.log(`5/5 Syncing ${keys.length} production variables to Cloudflare Worker secrets...`);
	run(["wrangler", "secret", "bulk"], {
		input: JSON.stringify(vars),
		stdio: ["pipe", "inherit", "inherit"],
	});
}

try {
	ensureAuth();
	ensureD1Database();
	migrateRemoteD1();
	buildAndDeploy();
	console.log("\nDeployment complete!");
} catch (err) {
	console.error("\nDeploy failed:", err instanceof Error ? err.message : err);
	process.exit(1);
}
