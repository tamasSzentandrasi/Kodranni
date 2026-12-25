import { readFileSync } from 'node:fs';

const file = process.argv[2];
if (!file) {
	console.error('usage: node scripts/commit-subject.mjs <message-file>');
	process.exit(1);
}

const types = 'feat|fix|impr|chore|docs|test|ci';
const subjectRe = new RegExp(`^(\\d+)-(${types})-[a-z0-9]+(?:-[a-z0-9]+)*$`);

const raw = readFileSync(file, 'utf8');
const lines = raw.split(/\r?\n/);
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
const bodyLines = lines.slice(2);
const body = bodyLines.join('\n');
const refsBody = bodyLines.filter((line) => !line.startsWith('#')).join('\n');
const refs = new RegExp(`(?:^|\\s)Refs #${issue}(?!\\d)`);
if (!refs.test(refsBody)) {
	console.error(`body must contain Refs #${issue} on a line that does not start with #`);
	process.exit(1);
}
const closing =
	/\b(?:closed|closes|close|fixed|fixes|fix|resolved|resolves|resolve)\b:?\s*(?:[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)?#\d+/i;
if (closing.test(body)) {
	console.error(
		'put a GitHub closing keyword on the pull request that finishes the issue, not on this commit',
	);
	process.exit(1);
}
