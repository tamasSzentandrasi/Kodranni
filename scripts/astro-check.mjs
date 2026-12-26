/**
 * Typecheck .astro files. tsc does not parse them.
 * The Guidebook and apps/campaign-ui each have an astro.config.mjs.
 * Hints do not fail the command. The public scripts under apps/campaign-ui/public/ produce hints.
 */
import { check } from '@astrojs/check';
import { spawnSync } from 'node:child_process';
import { join, resolve } from 'node:path';

const rootDir = process.cwd();
const astroBin = join(rootDir, 'node_modules', '.bin', 'astro');
const roots = ['.', 'apps/campaign-ui'];
const failed = [];

for (const root of roots) {
	const cwd = root === '.' ? rootDir : join(rootDir, root);
	console.log(`astro sync ${root}`);
	const synced = spawnSync(astroBin, ['sync'], { cwd, stdio: 'inherit' });
	if (synced.status !== 0) {
		failed.push(`${root} astro sync`);
		continue;
	}
	console.log(`astro check ${root}`);
	const hasError = await check({
		root: resolve(cwd),
		watch: false,
		minimumFailingSeverity: 'error',
		minimumSeverity: 'warning',
	});
	if (hasError) failed.push(root);
}

if (failed.length) {
	console.error(`astro check failed: ${failed.join(', ')}`);
	process.exit(1);
}
console.log('astro check ok');
