/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
	forbidden: [
		{
			name: 'no-circular',
			severity: 'error',
			comment:
				'A cycle between modules. .dependency-cruiser-known-violations.json lists none.',
			from: {},
			to: { circular: true },
		},
		{
			name: 'not-to-unresolvable',
			severity: 'error',
			comment:
				'The import could not be resolved. astro: modules are virtual and are not on disk.',
			from: {},
			to: { couldNotResolve: true, pathNot: '^astro:' },
		},
		{
			name: 'domain-not-to-app-store-or-ui',
			severity: 'error',
			comment:
				'packages/domain does not import the app, the store, a UI package, an app, or an adapter.',
			from: { path: '^packages/domain/' },
			to: {
				path: '^(packages/(app|store|hall-render|chat-ui|chat-port|publish)|apps|adapters)/',
			},
		},
		{
			name: 'edge-src-not-to-store-barrel',
			severity: 'error',
			comment:
				'apps/edge/src does not import the @kodranni/store barrel. That barrel loads node:sqlite. A subpath import is a different module.',
			from: { path: '^apps/edge/src/' },
			to: { path: '^packages/store/src/index\\.ts$' },
		},
		{
			name: 'edge-src-not-to-node-fs-or-sqlite',
			severity: 'error',
			comment: 'apps/edge/src does not import node:fs or node:sqlite.',
			from: { path: '^apps/edge/src/' },
			to: { path: '^(node:(fs|sqlite)|fs)(/|$)' },
		},
		{
			name: 'store-leaves-not-to-barrel-or-node-fs-sqlite',
			severity: 'error',
			comment:
				'These store modules are safe for the edge worker to import. They do not import the store barrel, node:fs, or node:sqlite.',
			from: {
				path: '^packages/store/src/(demo-icons|relation-map|labels|table)\\.ts$',
			},
			to: {
				path: '^packages/store/src/index\\.ts$|^(node:(fs|sqlite)|fs)(/|$)',
			},
		},
		{
			name: 'fluxer-only-from-bot-runtime',
			severity: 'error',
			comment:
				'adapters/fluxer is imported from apps/bot-runtime. Nothing else reaches it.',
			from: { pathNot: '^(apps/bot-runtime|adapters/fluxer)/' },
			to: { path: '^adapters/fluxer/' },
		},
		{
			name: 'discord-boot-not-to-fluxer',
			severity: 'error',
			comment:
				'startBotRuntime and the Discord desk boot do not reach adapters/fluxer. The Fluxer gateway is fluxer-runtime.ts.',
			from: {
				path: '^apps/(bot-runtime/src/runtime\\.ts|campaign-ui/src/lib/discord-boot\\.ts)$',
			},
			to: { path: '^adapters/fluxer/', reachable: true },
		},
		{
			name: 'sqlite-only-from-node-hosts',
			severity: 'error',
			comment:
				'node:sqlite and packages/store/src/sqlite.ts are reachable only from the Node hosts. packages/hall-render/tests imports the store barrel. The hall-render source does not.',
			from: {
				pathNot:
					'^(packages/(store|app|publish)|apps/(cli|campaign-ui|bot-runtime)|packages/hall-render/tests)/',
			},
			to: {
				path: '^node:sqlite$|^packages/store/src/sqlite\\.ts$',
				reachable: true,
			},
		},
	],
	options: {
		doNotFollow: { path: 'node_modules' },
		exclude: { path: '(^|/)(dist|\\.astro)(/|$)' },
		tsPreCompilationDeps: true,
		enhancedResolveOptions: {
			exportsFields: ['exports'],
			conditionNames: ['import', 'require', 'node', 'default'],
			mainFields: ['module', 'main'],
		},
		baseline: { staleEntriesSeverity: 'error' },
	},
};
