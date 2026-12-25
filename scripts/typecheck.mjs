/**
 * Run tsc --noEmit for the Guidebook and every workspace that has a tsconfig.json.
 * packages/design has no TypeScript sources and no tsconfig.json.
 * Astro projects need astro sync first. .astro/ is gitignored, so a clean checkout has no astro:middleware types until then.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const rootDir = process.cwd();
const tsc = join(rootDir, 'node_modules', '.bin', 'tsc');
const astroBin = join(rootDir, 'node_modules', '.bin', 'astro');
const failed = [];

function run(cmd, args, cwd) {
	return spawnSync(cmd, args, { cwd, stdio: 'inherit' });
}

for (const dir of ['.', 'apps/campaign-ui']) {
	if (!existsSync(join(dir, 'astro.config.mjs'))) continue;
	console.log(`astro sync ${dir}`);
	const result = run(astroBin, ['sync'], dir === '.' ? rootDir : join(rootDir, dir));
	if (result.status !== 0) failed.push(`${dir} astro sync`);
}

const configs = ['tsconfig.json'];
for (const root of ['packages', 'apps', 'adapters']) {
	for (const name of readdirSync(root)) {
		const dir = join(root, name);
		const config = join(dir, 'tsconfig.json');
		if (!existsSync(config)) {
			console.log(`skip ${dir}`);
			continue;
		}
		configs.push(config);
	}
}

for (const config of configs) {
	console.log(`tsc -p ${config}`);
	const result = run(tsc, ['-p', config, '--pretty', 'false', '--noEmit']);
	if (result.status !== 0) failed.push(config);
}

const scan = spawnSync(process.execPath, ['scripts/no-type-workarounds.mjs'], { stdio: 'inherit' });
if (scan.status !== 0) failed.push('scripts/no-type-workarounds.mjs');

if (failed.length) {
	console.error(`typecheck failed: ${failed.join(', ')}`);
	process.exit(1);
}
console.log('typecheck ok');
