import { describe, expect, it } from 'vitest';
import { echoRollLoss } from '../src/echoes.js';
import { computePoolSize, effectiveFoundation } from '../src/pool.js';

describe('computePoolSize', () => {
  it('Foundation + Skill (Tomas pool: 2+2 = 4)', () => {
    expect(
      computePoolSize({
        foundation: 2,
        skill: 2,
        exertionDice: 0,
        emptyExertion: false,
        decadence: false,
        overCapEchoInvolved: false,
      }),
    ).toBe(4);
  });

  it('Primitive uses Foundation only', () => {
    expect(
      computePoolSize({
        foundation: 3,
        skill: 0,
        exertionDice: 0,
        emptyExertion: false,
        decadence: false,
        overCapEchoInvolved: false,
      }),
    ).toBe(3);
  });

  it('empty Exertion applies −2 with floor 1', () => {
    expect(
      computePoolSize({
        foundation: 1,
        skill: 0,
        exertionDice: 0,
        emptyExertion: true,
        decadence: false,
        overCapEchoInvolved: false,
      }),
    ).toBe(1);
  });

  it('Decadence −1', () => {
    expect(
      computePoolSize({
        foundation: 2,
        skill: 1,
        exertionDice: 0,
        emptyExertion: false,
        decadence: true,
        overCapEchoInvolved: false,
      }),
    ).toBe(2);
  });

  it('over-cap Echo involved −1', () => {
    expect(
      computePoolSize({
        foundation: 2,
        skill: 2,
        exertionDice: 1,
        emptyExertion: false,
        decadence: false,
        overCapEchoInvolved: true,
      }),
    ).toBe(4);
  });

  it('never below 1 even when all penalties stack', () => {
    expect(
      computePoolSize({
        foundation: 1,
        skill: 0,
        exertionDice: 0,
        emptyExertion: true,
        decadence: true,
        overCapEchoInvolved: true,
      }),
    ).toBe(1);
  });
});

describe('echoRollLoss', () => {
  it('R069 no Echoes costs a die, and over-capacity costs a die only when one is named', () => {
    expect(echoRollLoss({ echoCount: 0, echoWeight: 0, capacity: 6, echoNamed: false })).toEqual({
      decadence: true,
      overCapEchoInvolved: false,
    });
    expect(echoRollLoss({ echoCount: 1, echoWeight: 7, capacity: 6, echoNamed: false })).toEqual({
      decadence: false,
      overCapEchoInvolved: false,
    });
    expect(echoRollLoss({ echoCount: 1, echoWeight: 7, capacity: 6, echoNamed: true })).toEqual({
      decadence: false,
      overCapEchoInvolved: true,
    });
    expect(
      computePoolSize({
        foundation: 2,
        skill: 2,
        exertionDice: 0,
        emptyExertion: false,
        ...echoRollLoss({ echoCount: 0, echoWeight: 0, capacity: 6, echoNamed: false }),
      }),
    ).toBe(3);
  });
});

describe('effectiveFoundation', () => {
  it('subtracts Harm and floors at 0', () => {
    expect(effectiveFoundation(2, 1)).toBe(1);
    expect(effectiveFoundation(2, 5)).toBe(0);
  });
});
