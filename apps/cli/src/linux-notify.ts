import { spawn } from 'node:child_process';

/** systemd Type=notify — no-op unless NOTIFY_SOCKET is set. */
export function notifySystemd(state: string): void {
  const path = process.env.NOTIFY_SOCKET;
  if (!path) return;
  try {
    const args: string[] = [];
    if (/\bREADY=1\b/.test(state)) args.push('--ready');
    args.push(`--pid=${process.pid}`);
    spawn('systemd-notify', args, { stdio: 'ignore' }).unref();
  } catch {
    /* no systemd */
  }
}
