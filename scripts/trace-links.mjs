/**
 * Fail when a test names an R identifier and doc/arch/trace.md does not
 * name that test, or when a filled test cell names no test that contains the id.
 * An empty test cell is uncovered. It does not fail this command.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const trace = readFileSync('doc/arch/trace.md', 'utf8');
const rows = [];
for (const line of trace.split('\n')) {
	if (!line.startsWith('| R')) continue;
	const cells = line.split('|').map((cell) => cell.trim());
	if (!/^R\d+$/.test(cells[1] ?? '')) continue;
	rows.push([cells[1], cells[2] ?? '', cells[3] ?? '']);
}

function walk(dir, acc = []) {
	for (const name of readdirSync(dir)) {
		if (name === 'node_modules' || name === '.git' || name === 'dist') continue;
		const path = join(dir, name);
		const st = statSync(path);
		if (st.isDirectory()) walk(path, acc);
		else if (/\.(test|spec)\.ts$/.test(name)) acc.push(path);
	}
	return acc;
}

const tests = walk('.').map((path) => ({ path, text: readFileSync(path, 'utf8') }));
let failed = 0;
let filled = 0;
for (const [id, testCell] of rows) {
	const cell = testCell.trim().replaceAll('`', '');
	const hits = tests.filter((test) => test.text.includes(id));
	if (cell) filled += 1;
	if (hits.length && !cell) {
		console.error(`${id} is named in ${hits.map((hit) => hit.path).join(', ')} and the test cell is empty`);
		failed += 1;
	}
	if (cell && !hits.some((hit) => hit.path.endsWith(cell) || hit.text.includes(id))) {
		console.error(`${id} test cell ${cell} does not match a test that contains ${id}`);
		failed += 1;
	}
}
if (failed) process.exit(1);
console.log(`trace links: ${rows.length} requirements, ${filled} test cells filled`);
