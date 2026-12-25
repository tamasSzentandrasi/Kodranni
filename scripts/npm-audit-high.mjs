/**
 * Fail when `npm audit --json` reports a high or critical advisory that is
 * not listed in scripts/npm-audit-allow.txt.
 *
 * A package is accepted when every high or critical advisory id reached
 * through its `via` entries is listed. `css-select` is high because its
 * `via` names `domutils`. The ids are on `domutils`, not on `css-select`.
 */
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const allowPath = join(here, 'npm-audit-allow.txt');
const ghsa = /GHSA-[0-9a-z]{4}-[0-9a-z]{4}-[0-9a-z]{4}/;
const ghsaLine = new RegExp(`^${ghsa.source}$`);

const allow = new Set(
	readFileSync(allowPath, 'utf8')
		.split('\n')
		.map((line) => line.trim())
		.filter((line) => line && !line.startsWith('#')),
);

for (const id of allow) {
	if (!ghsaLine.test(id)) {
		console.error(`allowlist entry is not a GHSA id: ${id}`);
		process.exit(1);
	}
}

function advisoryId(via) {
	const url = typeof via.url === 'string' ? via.url : '';
	const match = url.match(ghsa);
	return match ? match[0] : '';
}

function causingIds(name, vulns, stack) {
	const info = vulns[name];
	if (!info || stack.has(name)) return { ids: [], unexplained: !info };
	if (!Array.isArray(info.via)) return { ids: [], unexplained: true };
	stack.add(name);
	const ids = [];
	let unexplained = false;
	for (const via of info.via) {
		if (typeof via === 'string') {
			const child = vulns[via];
			if (!child) {
				unexplained = true;
				continue;
			}
			if (child.severity !== 'high' && child.severity !== 'critical') continue;
			const nested = causingIds(via, vulns, stack);
			ids.push(...nested.ids);
			unexplained = unexplained || nested.unexplained;
			continue;
		}
		if (!via || (via.severity !== 'high' && via.severity !== 'critical')) continue;
		const id = advisoryId(via);
		if (!id) unexplained = true;
		else ids.push(id);
	}
	stack.delete(name);
	return { ids, unexplained };
}

function highAuditErrors(report, allowed) {
	const vulns = report?.vulnerabilities;
	if (!vulns || typeof vulns !== 'object') return ['audit report has no vulnerabilities object'];
	const errors = [];
	const seen = new Set();
	for (const [name, info] of Object.entries(vulns)) {
		if (info.severity !== 'high' && info.severity !== 'critical') continue;
		const found = causingIds(name, vulns, new Set());
		if (found.unexplained || found.ids.length === 0) {
			errors.push(`${name} is ${info.severity} with no advisory id`);
			continue;
		}
		for (const id of found.ids) {
			seen.add(id);
			if (!allowed.has(id)) errors.push(`${name} is ${info.severity} via ${id}`);
		}
	}
	for (const id of allowed) {
		if (!seen.has(id)) errors.push(`allowlist entry is stale: ${id}`);
	}
	return errors;
}

function selfTest() {
	const report = {
		vulnerabilities: {
			'css-what': {
				severity: 'moderate',
				via: [{ severity: 'moderate', url: 'https://github.com/advisories/GHSA-4x64-245j-54h4' }],
			},
			domutils: {
				severity: 'high',
				via: [
					{ severity: 'high', url: 'https://github.com/advisories/GHSA-42h4-gpjh-8xhf' },
					{ severity: 'moderate', url: 'https://github.com/advisories/GHSA-qx47-vpjg-465w' },
					{ severity: 'high', url: 'https://github.com/advisories/GHSA-67qx-9g9r-35qr' },
				],
			},
			'css-select': { severity: 'high', via: ['css-what', 'domutils'] },
		},
	};
	const allowed = new Set(['GHSA-42h4-gpjh-8xhf', 'GHSA-67qx-9g9r-35qr']);
	const accepted = highAuditErrors(report, allowed);
	if (accepted.length !== 0) return accepted;
	const withCritical = {
		vulnerabilities: {
			...report.vulnerabilities,
			tinypool: {
				severity: 'critical',
				via: [{ severity: 'critical', url: 'https://github.com/advisories/GHSA-5gmw-xhrv-c9v3' }],
			},
		},
	};
	const rejected = highAuditErrors(withCritical, allowed);
	if (!rejected.some((line) => line.includes('GHSA-5gmw-xhrv-c9v3'))) {
		return ['self-test accepted a critical advisory'];
	}
	const unnamed = highAuditErrors(
		{ vulnerabilities: { mystery: { severity: 'high', via: [] } } },
		new Set(),
	);
	if (!unnamed.some((line) => line.includes('no advisory id'))) {
		return ['self-test accepted a high package with no advisory id'];
	}
	const stale = highAuditErrors(report, new Set([...allowed, 'GHSA-xxxx-xxxx-xxxx']));
	if (!stale.some((line) => line.includes('allowlist entry is stale'))) {
		return ['self-test kept a stale allowlist id'];
	}
	return [];
}

const selfErrors = selfTest();
if (selfErrors.length) {
	for (const error of selfErrors) console.error(error);
	process.exit(1);
}

const audit = spawnSync('npm', ['audit', '--json'], { cwd: root, encoding: 'utf8' });
if (audit.error) {
	console.error(audit.error.message);
	process.exit(1);
}
let report;
try {
	report = JSON.parse(audit.stdout);
} catch {
	console.error(audit.stderr || 'npm audit --json did not print a JSON report');
	process.exit(1);
}
if (audit.status !== 0 && audit.status !== 1) {
	console.error(report.error?.summary || audit.stderr || `npm audit exited ${audit.status}`);
	process.exit(1);
}

const errors = highAuditErrors(report, allow);
if (errors.length) {
	for (const error of errors) console.error(error);
	process.exit(1);
}
console.log(`npm audit high: ${allow.size} listed, no new ones`);
