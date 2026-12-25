/**
 * Four searches under src/content/docs.
 * A {#id} slug, the characters docs/plans/, a Markdown link on a line
 * that starts with <, and a missing Hungarian twin file.
 */
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join, relative } from 'node:path';

const docs = 'src/content/docs';
const errors = [];

function walk(dir, acc = []) {
	for (const name of readdirSync(dir, { withFileTypes: true })) {
		const path = join(dir, name.name);
		if (name.isDirectory()) walk(path, acc);
		else if (name.name.endsWith('.md')) acc.push(path);
	}
	return acc;
}

const files = walk(docs);
for (const file of files) {
	const text = readFileSync(file, 'utf8');
	if (/\{#[^}\s]+\}/.test(text)) {
		errors.push(`${file}: custom {#id} — Starlight prints it. Use the auto slug.`);
	}
	if (/docs\/plans\//.test(text)) {
		errors.push(`${file}: player-facing path to docs/plans/.`);
	}
	for (const [i, line] of text.split('\n').entries()) {
		if (/^\s*</.test(line) && /\[[^\]]+\]\(\/[^)]+\)/.test(line)) {
			errors.push(
				`${file}:${i + 1}: Markdown link inside HTML — Starlight prints it. Use <a href>.`,
			);
		}
	}
}

const english = files
	.filter((file) => !relative(docs, file).startsWith('hu' + (relative(docs, file).includes('\\') ? '\\' : '/')))
	.filter((file) => !relative(docs, file).startsWith('hu/'));

for (const file of english) {
	const rel = relative(docs, file);
	if (rel.startsWith('hu')) continue;
	const twin = join(docs, 'hu', rel);
	if (!existsSync(twin)) {
		errors.push(`${rel}: missing Hungarian twin at hu/${rel}`);
	}
}

if (errors.length) {
	console.error('guidebook-integrity failed:\n' + errors.map((e) => '  - ' + e).join('\n'));
	process.exit(1);
}
console.log(`guidebook-integrity: ${files.length} chapters ok`);
