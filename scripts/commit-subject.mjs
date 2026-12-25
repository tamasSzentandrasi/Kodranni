/**
 * Exit 0 when a commit message matches docs/standards/commits.md.
 * Usage: node scripts/commit-subject.mjs <message-file>
 */
import { readFileSync } from 'node:fs';

const file = process.argv[2];
if (!file) {
	console.error('usage: node scripts/commit-subject.mjs <message-file>');
	process.exit(1);
}

const types = 'feat|fix|impr|chore|docs|test|ci';
const subjectRe = new RegExp(`^(\\d+)-(${types})-[a-z0-9]+(?:-[a-z0-9]+)*$`);

const raw = readFileSync(file, 'utf8');
const lines = raw.split(/\r?\n/).filter((line) => !line.startsWith('#'));
const subject = lines[0] ?? '';
const match = subject.match(subjectRe);

if (!match) {
	console.error(
		`subject must be <issue>-<type>-<slug> with type one of ${types.replaceAll('|', ', ')}`,
	);
	process.exit(1);
}
if (subject.length > 72) {
	console.error(`subject is ${subject.length} characters; the maximum is 72`);
	process.exit(1);
}
if (lines.length > 1 && lines[1] !== '') {
	console.error('leave a blank line between the subject and the body');
	process.exit(1);
}

const issue = match[1];
const body = lines.slice(2).join('\n');
if (!body.includes(`Refs #${issue}`)) {
	console.error(`body must contain Refs #${issue}`);
	process.exit(1);
}
if (/Fixes #\d+/.test(body)) {
	console.error('put Fixes # on the pull request that finishes the issue, not on this commit');
	process.exit(1);
}
