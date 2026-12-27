/// <reference path="../worker-configuration.d.ts" />

declare global {
	namespace App {
		interface Locals {
			site?: Awaited<ReturnType<typeof import("#lib/server/flow-api").fetchFlowSite>>;
		}
		interface Platform {
			env: Env;
			ctx: ExecutionContext;
			caches: CacheStorage;
		}
	}
}

export {};
