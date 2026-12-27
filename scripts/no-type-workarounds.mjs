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

function regexCanStart(out) {
	let j = out.length - 1;
	while (j >= 0 && (out[j] === ' ' || out[j] === '\t' || out[j] === '\n')) j -= 1;
	if (j < 0) return true;
	const ch = out[j];
	if (ch === '0') return false;
	if (ch === '+' && out[j - 1] === '+') return false;
	if (ch === '-' && out[j - 1] === '-') return false;
	if (ch === '.' && out[j - 1] === '.' && out[j - 2] === '.') return false;
	if ('([{:;,=!&|?~^'.includes(ch)) return true;
	if ('+-*%<>'.includes(ch)) return true;
	let start = j;
	while (start >= 0 && /[A-Za-z]/.test(out[start])) start -= 1;
	if (out[start] === '.') return false;
	const word = out.slice(start + 1, j + 1);
	return [
		'return',
		'throw',
		'case',
		'void',
		'typeof',
		'delete',
		'in',
		'of',
		'yield',
		'await',
		'else',
		'do',
		'instanceof',
		'default',
	].includes(word);
}

function keepNewline(source, i, out) {
	const escaped = source[i + 1];
	if (escaped === '\n') return { out: `${out}\n`, i: i + 2 };
	if (escaped === '\r' && source[i + 2] === '\n') return { out: `${out}\r\n`, i: i + 3 };
	if (escaped === undefined) return { out: `${out} `, i: i + 1 };
	return { out: `${out}  `, i: i + 2 };
}

/**
 * Blank comments, strings, and regex literals. Line breaks stay, so a hit keeps its line number.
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
				const kept = keepNewline(source, i, out);
				out = kept.out;
				i = kept.i;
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
				out += '0';
				i += 1;
				mode = 'code';
				continue;
			}
			out += c === '\n' ? '\n' : ' ';
			i += 1;
			continue;
		}
		if (mode === 'regex' || mode === 'class') {
			if (c === '\\') {
				const kept = keepNewline(source, i, out);
				out = kept.out;
				i = kept.i;
				continue;
			}
			if (c === '\n') {
				out += '\n';
				i += 1;
				continue;
			}
			if (mode === 'class') {
				if (c === ']') mode = 'regex';
				out += ' ';
				i += 1;
				continue;
			}
			if (c === '[') {
				mode = 'class';
				out += ' ';
				i += 1;
				continue;
			}
			if (c === '/') {
				out += ' ';
				i += 1;
				while (i < source.length && /[a-z]/i.test(source[i])) {
					out += ' ';
					i += 1;
				}
				mode = 'code';
				out += '0';
				continue;
			}
			out += ' ';
			i += 1;
			continue;
		}
		if (c === '/' && d !== '/' && d !== '*' && d !== '=' && regexCanStart(out)) {
			out += ' ';
			i += 1;
			mode = 'regex';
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
		'const wrapped = "as any\\',
		'";',
		'const afterWrap = value as any;',
		'const re = /"as any"/;',
		'const afterRe = value as any;',
		'const quoted = "a" / b as any;',
		'const inc = x++ / b as any;',
		'const prop = obj.in / b as any;',
		'export default /"as any"/;',
		'const afterDefault = value as any;',
	].join('\n');
	const lines = codeText(sample).split('\n');
	if (lines.length !== 15) throw new Error(`line count drifted to ${lines.length}`);
	if (lines[0].includes('as any')) throw new Error('a line comment was scanned');
	if (lines[1].includes('as unknown as')) throw new Error('a block comment was scanned');
	if (lines[2].includes('as any')) throw new Error('a string was scanned');
	if (!lines[3].includes('as any')) throw new Error('a cast inside a template was hidden');
	if (!lines[4].includes('as any')) throw new Error('a cast was hidden');
	if (lines[5].includes('as any')) throw new Error('a wrapped string was scanned');
	if (!lines[7].includes('as any')) throw new Error('a cast after a wrapped string moved');
	if (lines[8].includes('as any')) throw new Error('a regex was scanned');
	if (!lines[9].includes('as any')) throw new Error('a cast after a regex moved');
	if (!lines[10].includes('as any')) throw new Error('division after a string was blanked');
	if (!lines[11].includes('as any')) throw new Error('division after ++ was blanked');
	if (!lines[12].includes('as any')) throw new Error('division after a property was blanked');
	if (lines[13].includes('as any')) throw new Error('a regex after default was scanned');
	if (!lines[14].includes('as any')) throw new Error('a cast after default regex moved');
}

assertCodeText();

if (errors.length) {
	for (const error of errors) console.error(error);
	process.exit(1);
}
console.log(`type workarounds: ${allow.size} listed, no new ones`);
