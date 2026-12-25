/**
 * Run tsc --noEmit in every workspace that has a tsconfig.json.
 * packages/design has no TypeScript sources and no tsconfig.json.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const tsc = join('node_modules', '.bin', 'tsc');
const failed = [];

for (const root of ['packages', 'apps', 'adapters']) {
	for (const name of readdirSync(root)) {
		const dir = join(root, name);
		const config = join(dir, 'tsconfig.json');
		if (!existsSync(config)) {
			console.log(`skip ${dir}`);
			continue;
		}
		console.log(`tsc -p ${config}`);
		const result = spawnSync(tsc, ['-p', config, '--pretty', 'false', '--noEmit'], {
			stdio: 'inherit',
		});
		if (result.status !== 0) failed.push(config);
	}
}

const scan = spawnSync(process.execPath, ['scripts/no-type-workarounds.mjs'], { stdio: 'inherit' });
if (scan.status !== 0) failed.push('scripts/no-type-workarounds.mjs');

if (failed.length) {
	console.error(`typecheck failed: ${failed.join(', ')}`);
	process.exit(1);
}
console.log('typecheck ok');
