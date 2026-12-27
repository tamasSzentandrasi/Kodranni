import { describe, expect, it } from 'vitest';
import { buildRollConfirmCard, buildRollResultCard } from '../../../packages/chat-ui/src/index.ts';
import { mapCardToFluxerPayload, resolveFluxerReaction } from '../src/index.js';

describe('care roll and Ready card on Fluxer', () => {
  it('turns Lift Dying into a Storyteller reaction', () => {
    const card = buildRollResultCard({
      characterName: 'Tomaso Fero',
      intentLine: 'Resolve + Herbalism · d8',
      poolFormula: '2+1 = 3d8',
      dieTier: 8,
      faces: [6],
      marks: 1,
      omen: 4,
      omenHit: null,
      rollId: 'r1',
      showOppose: true,
      showStPalette: true,
      liftDying: true,
    });
    const mapped = mapCardToFluxerPayload(card);
    expect(mapped.reactions).toEqual(expect.arrayContaining([{ emoji: '🩹', id: 'stab-accept:r1' }]));
    expect(mapped.components?.length).toBeGreaterThan(0);
    expect(resolveFluxerReaction({ customId: 'stab-accept:r1', actorIsStoryteller: false })).toEqual({
      allowed: false,
      remove: true,
      once: false,
    });
    expect(resolveFluxerReaction({ customId: 'stab-accept:r1', actorIsStoryteller: true })).toEqual({
      allowed: true,
      remove: false,
      once: true,
    });
  });

  it('steps the Echo list because Fluxer has no menu', () => {
    const card = buildRollConfirmCard({
      confirmId: 'c1',
      characterName: 'Tomaso Fero',
      foundation: 'Resolve',
      foundations: ['Resolve'],
      dieTier: 8,
      exertion: 0,
      exertionCurrent: 4,
      poolFormula: '2 = 2d8',
      menus: false,
      echoes: [{ title: 'Hold the spring' }],
    });
    const mapped = mapCardToFluxerPayload(card);
    expect(mapped.reactions).toEqual(
      expect.arrayContaining([
        { emoji: '🎲', id: 'roll-cast:c1' },
        { emoji: '📜', id: 'roll-echo-step:c1' },
        { emoji: '💪', id: 'roll-exert:c1' },
        { emoji: '♦️', id: 'roll-tier-cycle:c1' },
        { emoji: '✖️', id: 'roll-cancel:c1' },
      ]),
    );
    expect(JSON.stringify(mapped.components)).not.toContain('roll-echo:c1');
  });
});
