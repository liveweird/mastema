// The look that a character is drawn with: its own, or one that it borrows.
import type { Character, Look } from '@mastema/contracts';

import { CHARACTERS, entry, LOOKS } from '../../content';
import { STAND_INS } from './stand-ins';

/**
 * A borrowed look is made as tall as the borrower's body, keeps a shield only for one who has one,
 * and swings the lender's first blow for every skill.
 */
export function lookOf({ id, height, shield, skills }: Character): Look {
  const lender = Object.hasOwn(STAND_INS, id) ? STAND_INS[id] : undefined;
  if (lender === undefined) return entry(LOOKS, id);
  const look = entry(LOOKS, lender);
  const [blow] = look.strikes;
  const [first, ...rest] = skills;
  if (first === undefined) throw new Error(`'${id}' has no skill`);
  return {
    ...look,
    id,
    scale: (look.scale * height) / entry(CHARACTERS, lender).height,
    shield: shield ? look.shield : null,
    strikes: [{ ...blow, skill: first }, ...rest.map((skill) => ({ ...blow, skill }))],
  };
}
