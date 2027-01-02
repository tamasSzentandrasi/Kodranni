import { describe, expect, it, vi } from 'vitest';

vi.mock('@kodranni/adapter-fluxer', () => {
  throw new Error('Discord runtime loaded the Fluxer adapter');
});

describe('Discord runtime module', () => {
  it('does not load the Fluxer adapter', async () => {
    const runtime = await import('../src/runtime.js');
    expect(typeof runtime.startBotRuntime).toBe('function');
    expect('startFluxerRuntime' in runtime).toBe(false);
  });
});
