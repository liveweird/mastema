// The bot is frozen: the goblin is tuned to it, never it to the goblin (decision 20 of
// docs/milestones/m1.md). Its numbers describe a person, and changing them needs the user's word.
// It was given once: M3 added nine keys beside the eighteen below (decision A of
// docs/milestones/m3.md).
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { expect, it } from 'vitest';

const file = resolve(import.meta.dirname, '../../../content/personalities/average-player.json');

/** The eighteen values that the goblin was tuned to in M1: its weights and the rest. */
const WEIGHTS = {
  approach: 1,
  circle: 1,
  retreat: 1,
  attack: 1,
  heavyAttack: 1,
  interrupt: 1,
  feint: 0.7,
  block: 1,
  dodge: 1,
};
const REST = {
  reaction: 0.28,
  decideEvery: 0.2,
  randomness: 0.1,
  parryShare: 0.25,
  timingError: 0.06,
  lapses: 0.1,
  courage: 0.4,
  keepDistance: 2.6,
  roams: true,
};

const ASK = 'Do not tune the bot. Tune the goblin, or ask the user.';

it('the bot keeps the eighteen values that the goblin was tuned to', () => {
  const { weights, ...rest } = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;

  expect(weights, ASK).toMatchObject(WEIGHTS);
  expect(rest, ASK).toMatchObject(REST);
});

it('the bot is the one that the goblin was tuned to', () => {
  const hash = createHash('sha256').update(readFileSync(file)).digest('hex');

  expect(hash, ASK).toBe('3838cdb4142cbb1d74b09378f8c9a2855be8495b9e4123a3aab67f491b94867d');
});
