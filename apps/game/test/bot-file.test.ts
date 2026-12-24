// The bot is frozen: the goblin is tuned to it, never it to the goblin (decision 20 of
// docs/milestones/m1.md). Its numbers describe a person, and changing them needs the user's word.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { expect, it } from 'vitest';

const file = resolve(import.meta.dirname, '../../../content/personalities/average-player.json');

it('the bot is the one that the goblin was tuned to', () => {
  const hash = createHash('sha256').update(readFileSync(file)).digest('hex');

  expect(hash, 'Do not tune the bot. Tune the goblin, or ask the user.').toBe(
    '792c08f2e99daa4702724c19286ccd1449676fa578944303907c461773b62897',
  );
});
