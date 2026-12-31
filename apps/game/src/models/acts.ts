// What the model browser can have a figure do: an act for each thing that its look shows, posed by
// the ticks of the act in place of the fight (render/characters/posed.ts). Each lasts as long as in a
// run, but for the walks, which go at the pace of their clips. No engine, so that tests run it in Node.
import type { Character, Look, Part, Skill, Stride } from '@mastema/contracts';
import { secondsToTicks, TICKS_PER_SECOND } from '@mastema/sim';

import { COMBAT_RULES, entry, ITEMS, POTION, SKILLS } from '../content';
import { isEnemy } from '../level-factors';
import type { Gait } from '../render/characters/gait';
import { createPosed } from '../render/characters/posed';
import { GUARD_SET, type Posed } from '../render/characters/stance';

/** Fills in what a figure does `at` ticks into an act, `part` of the way through the last tick. */
type Pose = (at: number, part: number, doing: Posed, gait: Gait) => void;

export interface Act {
  /** As the address names it (`clip=`). */
  readonly id: string;
  /** As the list names it. */
  readonly name: string;
  /** The clips of the model's file that it shows, for small print. */
  readonly clip: string;
  /** How long it takes, in ticks. It then begins anew. */
  readonly ticks: number;
  /** All that was in `doing` and `gait` is written over. */
  readonly pose: Pose;
}

/** One who stands: an act says only how it differs. */
const STANDING: Readonly<Posed> = createPosed();

/** For how long a guard stays up, and for how long the dead lie before they fall anew, in ticks. */
const HELD_UP = 60;
const LIES = 60;

/** The act of this id (`clip=`), or the first where there is none, as for another's skill. */
export function actNamed(acts: readonly Act[], id: string): Act {
  const found = acts.find((act) => act.id === id) ?? acts[0];
  if (!found) throw new Error('A figure has no act');
  return found;
}

/** The acts of a figure with this look. The first is standing idle. */
export function actsOf(look: Look, character: Character): readonly Act[] {
  const { clips, strikes } = look;
  /** Only the player's own figure shows some things, as his parry. */
  const own = !isEnemy(character);

  const act = (id: string, name: string, clip: string, ticks: number, deed: Pose): Act => ({
    id,
    name,
    clip,
    ticks,
    pose: (at, part, doing, gait) => {
      Object.assign(doing, STANDING);
      doing.own = own;
      doing.tick = at;
      doing.part = part;
      gait.stride = null;
      gait.time = 0;
      gait.twist = 0;
      deed(at, part, doing, gait);
    },
  });

  /** A walk in place: a whole clip in the time that it takes by itself. */
  const going = (id: string, name: string, stride: Stride, sneaking = false): Act => {
    const ticks = secondsToTicks(stride.seconds);
    return act(id, name, stride.clip, ticks, (at, part, doing, gait) => {
      doing.sneaking = sneaking;
      gait.stride = stride;
      // Between the last tick of one round and the first of the next it is not before the clip.
      gait.time = (((at - 1 + part + ticks) % ticks) / ticks) * stride.seconds;
    });
  };

  const attack = (skill: Skill, clip: string): Act => {
    const windup = secondsToTicks(skill.windup);
    const active = secondsToTicks(skill.active);
    const recovery = secondsToTicks(skill.recovery);
    const every = skill.channel ? secondsToTicks(skill.channel.every) : 0;
    const ticks = windup + active + recovery;
    const wields =
      Object.values(ITEMS).find(({ wield }) => wield?.skills.some((one) => one.skill === skill.id))
        ?.id ?? null;
    return act(skill.id, skill.name, clip, ticks, (at, _part, doing) => {
      doing.kind = 'attack';
      doing.skill = skill.id;
      doing.elapsed = at;
      doing.left = ticks - at;
      doing.windup = windup;
      doing.active = active;
      doing.recovery = recovery;
      doing.every = every;
      doing.wields = wields;
    });
  };

  const guard = (id: string, name: string, { clip }: Part, window: number): Act =>
    act(id, name, clip, HELD_UP, (at, _part, doing) => {
      doing.kind = 'guard';
      doing.elapsed = at;
      doing.parrying = at < window;
    });

  /** A blow meets a guard that is up, for as long as its clip is (posed.ts). */
  const jarred = act(
    'jarred',
    'Jarred',
    clips.jarred.clip,
    Math.ceil((clips.jarred.to - clips.jarred.from) * TICKS_PER_SECOND),
    (at, _part, doing) => {
      doing.kind = 'guard';
      doing.elapsed = GUARD_SET + at;
      doing.jarred = at;
    },
  );

  const move = secondsToTicks(character.dodge.duration);
  const recovery = secondsToTicks(character.dodge.recovery);
  const safe = secondsToTicks(character.dodge.invulnerable);
  const dodge = (id: string, name: string, { clip }: Part, alongX: number, alongZ: number): Act =>
    act(id, name, clip, move + recovery, (at, _part, doing) => {
      doing.kind = 'dodge';
      doing.elapsed = at;
      doing.left = move + recovery - at;
      doing.active = move;
      doing.recovery = recovery;
      doing.invulnerable = at < safe;
      doing.alongX = alongX;
      doing.alongZ = alongZ;
    });

  /** Something that lasts a while and is over: it counts what has gone and what is left. */
  const spell = (
    id: string,
    name: string,
    { clip }: Part,
    ticks: number,
    kind: 'interact' | 'feint' | 'stagger',
    hand: Partial<Pick<Posed, 'atDoor' | 'drinking'>> = {},
  ): Act =>
    act(id, name, clip, ticks, (at, _part, doing) => {
      Object.assign(doing, hand);
      doing.kind = kind;
      doing.elapsed = at;
      doing.left = ticks - at;
    });

  const { door, hand, feint, parry } = entry(COMBAT_RULES, 'rules');
  const { drink } = entry(ITEMS, POTION);

  return [
    act('idle', 'Idle', clips.idle.clip, secondsToTicks(clips.idle.seconds), () => undefined),
    going('walk', 'Walk', clips.walk),
    going('run', 'Run', clips.run),
    going('sneak', 'Sneak', clips.sneak, true),
    going('left', 'To the left', clips.left),
    going('right', 'To the right', clips.right),
    ...strikes.map(({ skill, clip, recovery: after }) =>
      attack(entry(SKILLS, skill), after ? `${clip}, ${after.clip}` : clip),
    ),
    guard('guard', 'Guard', clips.guard, 0),
    ...(own ? [guard('parry', 'Parry', clips.parry, secondsToTicks(parry.window))] : []),
    jarred,
    dodge('dodge-ahead', 'Dodge forward', clips.dodge.ahead, 0, 1),
    dodge('dodge-back', 'Dodge back', clips.dodge.back, 0, -1),
    // Its left is +x, as it sees it.
    dodge('dodge-left', 'Dodge left', clips.dodge.left, 1, 0),
    dodge('dodge-right', 'Dodge right', clips.dodge.right, -1, 0),
    spell('door', 'Work at a door', clips.interact, secondsToTicks(door.seconds), 'interact', {
      atDoor: true,
    }),
    spell('pick-up', 'Pick up', clips.pickUp, secondsToTicks(hand.pickUp), 'interact'),
    ...(clips.drink && drink
      ? [
          spell('drink', 'Drink', clips.drink, secondsToTicks(drink.seconds), 'interact', {
            drinking: true,
          }),
        ]
      : []),
    spell('feint', 'Feint', clips.feint, secondsToTicks(feint.recovery), 'feint'),
    // A stagger no longer than the clip of a flinch shows as one, and a longer one as a reel.
    spell(
      'flinch',
      'Flinch',
      clips.flinch,
      Math.floor(clips.flinch.to * TICKS_PER_SECOND),
      'stagger',
    ),
    spell('reel', 'Reel', clips.reel, secondsToTicks(clips.reel.to), 'stagger'),
    act(
      'death',
      'Death',
      clips.death.clip,
      secondsToTicks(clips.death.to - clips.death.from) + LIES,
      (at, _part, doing) => {
        doing.kind = 'dead';
        doing.fallen = at;
      },
    ),
  ];
}
