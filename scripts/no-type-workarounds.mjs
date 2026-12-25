/**
 * Fail when a TypeScript file silences the checker, unless that line is listed
 * in scripts/type-workarounds-allow.txt.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const patterns = ['@ts-nocheck', '@ts-ignore', '@ts-expect-error', 'as unknown as', 'as any'];
const allowPath = 'scripts/type-workarounds-allow.txt';
const allow = new Set(
	readFileSync(allowPath, 'utf8')
		.split('\n')
		.map((line) => line.trim())
		.filter((line) => line && !line.startsWith('#')),
);

const roots = ['packages', 'apps', 'adapters', 'src', 'scripts'];
const files = [];

function walk(dir) {
	for (const name of readdirSync(dir)) {
		if (name === 'node_modules' || name === 'dist') continue;
		const path = join(dir, name);
		const st = statSync(path);
		if (st.isDirectory()) walk(path);
		else if (/\.(ts|tsx|astro)$/.test(name)) files.push(path);
	}
}

for (const root of roots) walk(root);

const errors = [];
const seen = new Set();

for (const file of files) {
	const lines = readFileSync(file, 'utf8').split('\n');
	for (let i = 0; i < lines.length; i++) {
		const line = lines[i];
		for (const pattern of patterns) {
			if (!line.includes(pattern)) continue;
			if (pattern === '@ts-expect-error' && /@ts-expect-error\s+\S/.test(line)) continue;
			const key = `${file}:${i + 1} ${pattern}`;
			seen.add(key);
			if (!allow.has(key)) errors.push(key);
		}
	}
}

for (const key of allow) {
	if (!seen.has(key)) errors.push(`allowlist entry is stale: ${key}`);
}

if (errors.length) {
	for (const error of errors) console.error(error);
	process.exit(1);
}
console.log(`type workarounds: ${allow.size} listed, no new ones`);
