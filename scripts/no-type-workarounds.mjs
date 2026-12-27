/**
 * Fail when a TypeScript file silences the checker, unless that line is listed
 * in scripts/type-workarounds-allow.txt.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const directives = ['@ts-nocheck', '@ts-ignore', '@ts-expect-error'];
const casts = ['as unknown as', 'as any'];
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

/**
 * Blank comments and string literals. Line breaks stay, so a hit keeps its line number.
 * A cast inside `${ ... }` is still visible. Directives are read from the raw text.
 */
function codeText(source) {
	let out = '';
	let i = 0;
	let mode = 'code';
	let depth = 0;
	const depths = [];
	while (i < source.length) {
		const c = source[i];
		const d = source[i + 1];
		if (mode === 'line') {
			if (c === '\n') {
				out += '\n';
				mode = 'code';
			} else out += ' ';
			i += 1;
			continue;
		}
		if (mode === 'block') {
			if (c === '*' && d === '/') {
				out += '  ';
				i += 2;
				mode = 'code';
				continue;
			}
			out += c === '\n' ? '\n' : ' ';
			i += 1;
			continue;
		}
		if (mode === 'sq' || mode === 'dq' || mode === 'tmpl') {
			const quote = mode === 'sq' ? "'" : mode === 'dq' ? '"' : '`';
			if (c === '\\') {
				out += '  ';
				i += 2;
				continue;
			}
			if (mode === 'tmpl' && c === '$' && d === '{') {
				out += '  ';
				i += 2;
				depths.push(depth);
				depth = 0;
				mode = 'code';
				continue;
			}
			if (c === quote) {
				out += ' ';
				i += 1;
				mode = 'code';
				continue;
			}
			out += c === '\n' ? '\n' : ' ';
			i += 1;
			continue;
		}
		if (c === '/' && d === '/') {
			out += '  ';
			i += 2;
			mode = 'line';
			continue;
		}
		if (c === '/' && d === '*') {
			out += '  ';
			i += 2;
			mode = 'block';
			continue;
		}
		if (c === "'") {
			out += ' ';
			i += 1;
			mode = 'sq';
			continue;
		}
		if (c === '"') {
			out += ' ';
			i += 1;
			mode = 'dq';
			continue;
		}
		if (c === '`') {
			out += ' ';
			i += 1;
			mode = 'tmpl';
			continue;
		}
		if (depths.length && c === '{') {
			depth += 1;
			out += c;
			i += 1;
			continue;
		}
		if (depths.length && c === '}') {
			if (depth === 0) {
				out += ' ';
				i += 1;
				mode = 'tmpl';
				depth = depths.pop();
				continue;
			}
			depth -= 1;
			out += c;
			i += 1;
			continue;
		}
		out += c;
		i += 1;
	}
	return out;
}

function note(file, lineNumber, pattern) {
	const key = `${file}:${lineNumber} ${pattern}`;
	seen.add(key);
	if (!allow.has(key)) errors.push(key);
}

for (const file of files) {
	const raw = readFileSync(file, 'utf8');
	const rawLines = raw.split('\n');
	const codeLines = codeText(raw).split('\n');
	for (let i = 0; i < rawLines.length; i++) {
		const rawLine = rawLines[i];
		const codeLine = codeLines[i] ?? '';
		for (const pattern of directives) {
			if (!rawLine.includes(pattern)) continue;
			if (pattern === '@ts-expect-error' && /@ts-expect-error\s+\S/.test(rawLine)) continue;
			note(file, i + 1, pattern);
		}
		for (const pattern of casts) {
			if (!codeLine.includes(pattern)) continue;
			note(file, i + 1, pattern);
		}
	}
}

for (const key of allow) {
	if (!seen.has(key)) errors.push(`allowlist entry is stale: ${key}`);
}

function assertCodeText() {
	const sample = [
		'// as any in a comment',
		'/* as unknown as */',
		'const prose = "the same as any other roll";',
		'const told = `as any ${value as any}`;',
		'const bad = value as any;',
	].join('\n');
	const lines = codeText(sample).split('\n');
	if (lines[0].includes('as any')) throw new Error('a line comment was scanned');
	if (lines[1].includes('as unknown as')) throw new Error('a block comment was scanned');
	if (lines[2].includes('as any')) throw new Error('a string was scanned');
	if (!lines[3].includes('as any')) throw new Error('a cast inside a template was hidden');
	if (!lines[4].includes('as any')) throw new Error('a cast was hidden');
}

assertCodeText();

if (errors.length) {
	for (const error of errors) console.error(error);
	process.exit(1);
}
console.log(`type workarounds: ${allow.size} listed, no new ones`);
