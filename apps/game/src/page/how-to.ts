// What "How to play" says (how-to-panel.ts shows it): the keys as the page binds them, the skills of a
// class, and what a newcomer has to know. No DOM, so that tests run it in Node.
import { CLASSES } from '../classes';
import { CHARACTERS, entry, SKILLS } from '../content';
import type { Action, Bindings } from '../input/input';
import { byKey, labelOf } from '../input/keys';
import { titled } from '../level';
import { weaponsFor } from '../weapons';

export interface KeyRow {
  /** The codes of the keys of this row. */
  readonly codes: readonly string[];
  /** What is printed on them. */
  readonly keys: string;
  readonly does: string;
}

export interface SkillRow extends KeyRow {
  readonly name: string;
}

export interface HowTo {
  readonly playerClass: string;
  readonly keys: readonly KeyRow[];
  readonly skills: readonly SkillRow[];
  /** What a weapon that the class can change to puts at the keys of its skills. */
  readonly wielded: readonly SkillRow[];
  readonly rules: readonly string[];
}

/** An act by its name. The two ways to begin again differ; a skill's key has its own row. */
type Deed = Exclude<Action['act'], 'use' | 'restart'> | 'restart same' | 'restart new';

const DOES: Readonly<Record<Deed, string>> = {
  move: 'Walk up, left, down and right on the screen',
  run: 'Run, while it is held',
  sneak: 'Start or stop sneaking',
  guard: 'Guard: hold it to block, press it just before a hit to parry',
  dodge: 'Dodge the way you walk, or backwards as you stand. It also rolls out the flames on you',
  potion: 'Drink a healing potion. You stand still; a step, the guard or a dodge ends it',
  elixir: 'Drink the elixir that you carry. You stand still, as for a potion',
  oil: 'Hold it to see where a flask of oil would come down, let go to throw it there; a tap throws at once. With your torch lit it burns where it lands; else it takes a torch thrown beside it or held to it by your free hand, a burning arrow or the heat of a fire beside it. A brazier or a torch carried past will not do',
  weapon: 'Change to the weapon that you found, and back. You stand still, as for a potion',
  interact:
    'Your free hand: pick up, take, light, put out, open, shut, cut or burn a web, set a barrel or a crate alight with your torch, or a wooden door while you hold the guard key, light an arrow at a fire (the Hunter), leave. With nothing else to do and no flame, stand still: it strikes your flint at a dark torch or brazier, or at your own torch',
  swap: 'Put your torch away, which puts it out, and have your shield, bow or second dagger again; or take the torch, dark, and light it. You stand still, as for a potion',
  drop: 'Let your torch fall. It too sets alight a barrel, a crate or a shut door beside it',
  throw:
    'Throw your torch at the cursor. It sets alight a barrel or a crate that it lands beside, and a shut door',
  'restart same': 'This dungeon again from its start, giving the run up; a room, once it is over',
  'restart new': 'Another dungeon, giving the run up; a room, once it is over',
  halt: 'Pause, and go on',
  mute: 'Sound off and on',
  interface: 'Hide the interface and bring it back, paused too: for a picture',
  panel: 'A panel of numbers, for tuning the game',
};

/** A line for each skill that a class has, by its id: content has none. */
const SKILL_LINES: Readonly<Record<string, string>> = {
  cleave: 'A wide sweep in front of you.',
  'shield-bash': 'Strikes the foe by the cursor and stops his attack.',
  'overhead-smash': 'A heavy blow on the floor by the cursor.',
  whirlwind: 'Four strikes all round. You stand still; a step, the guard or a dodge ends it.',
  'hold-ground': 'For 4 s no blow staggers you, but a parry still does. You cannot dodge.',
  stab: 'A quick thrust in front of you.',
  backstab: 'Quiet, and far harder on a foe who has not noticed you.',
  'poisoned-blade': 'A cut whose venom goes on harming.',
  'throw-sand': 'Blinds the foes before you for a moment, and stops their attacks.',
  snuff:
    'Puts out a flame from afar, a barrel or a crate that burns too: put the cursor on it. It can be lit again.',
  'quick-shot':
    'A quick, quiet arrow along your aim. As you aim, a ring marks whom a shot would hit; broken, it may miss.',
  'aimed-shot': 'A stronger arrow, far harder on a foe who has not noticed you.',
  'crippling-bolt': 'A crossbow bolt that wounds the leg. Then you load for a while, slow.',
  kick: 'Stops the attack of the foe by the cursor and staggers him.',
  knife: 'A quick cut up close.',
  bandage: 'Stand still to take away bleeding and wounds. You carry only a few.',
  chop: 'A narrow, harder cut in front of you.',
  sunder: 'A blow straight ahead that breaks a guard. Every hit of it bleeds.',
  hamstring: 'A low cut that wounds the leg: the foe walks slower until it is treated.',
};

const RULES: readonly string[] = [
  'Light gives you away: in the dark a foe sees you only from near, and a torch shows you from far off. The flames of a pyre, a barrel, a crate or a door set alight whoever touches them, your foes as well: 5 health a second in them and for 5 s after. A dodge rolls it out. A dark torch or brazier you light with your flint: 3 s, standing still, and not quietly. A wooden door burns for 15 s and is then open for good: nobody opens it meanwhile, and its fire shows on both sides. A blow scatters a barrel or a crate that burns: it is burnt out, and everyone within 2 m burns, you too. A barrel or a crate that is burnt out falls to a low heap, and you walk over it. The Hunter lights an arrow at any fire. For 10 s his next shot burns: it sets alight what it hits, and whom.',
  'The guard stops blows from the front. With a torch in your hand you have none.',
  'Sneaking is nearly silent: from behind a goblin notices a Warrior at 1.8 m, a Hunter at 1.4 m, a Rogue at 1 m. It does not help with a lit torch in your hand: put it away or let it fall first.',
  'Skills, blocks and dodges take energy, and so does a guard held up. It comes back once you lower the guard and stop spending. Foes tire too: one that stoops and pants is low, so press on.',
  'Foes hear you run and fight. A “?” over one says that it suspects or seeks you, a “!” that it hunts you. Goblins keep away from a fire that they see, orcs only step out of it. A goblin with a torch lights again a wall torch or a brazier that you put out, if he sees it dark.',
  'The way out is a grate in the last hall: open it with your free hand. Death ends a run for good. In the side rooms, a harder guard keeps the richer treasure.',
];

const deedOf = (action: Exclude<Action, { act: 'use' }>): Deed =>
  action.act === 'restart' ? `restart ${action.seed}` : action.act;

/** The codes, and what is printed on them: each name once, as for two keys that are called alike. */
const rowOf = (codes: readonly string[]): Pick<KeyRow, 'codes' | 'keys'> => ({
  codes,
  keys: [...new Set(codes.map(labelOf))].join(' '),
});

export function howToOf(bindings: Bindings, playerClass: string): HowTo {
  const classes: Readonly<Record<string, (typeof CLASSES)[keyof typeof CLASSES]>> = CLASSES;
  const played = entry(classes, playerClass);
  const places = byKey(entry(CHARACTERS, played.character).skills);
  const acts = new Map<Deed, string[]>();
  const used: string[][] = places.map(() => []);
  for (const [code, action] of Object.entries(bindings)) {
    if (action.act === 'use') used[action.place]?.push(code);
    else acts.set(deedOf(action), [...(acts.get(deedOf(action)) ?? []), code]);
  }
  /** The row of a skill at the keys of a place. */
  const rowAt = (place: number, id: string, before = ''): SkillRow => ({
    ...rowOf(used[place] ?? []),
    name: entry(SKILLS, id).name,
    does: `${before}${SKILL_LINES[id] ?? ''}`,
  });
  return {
    playerClass: titled(playerClass),
    keys: [...acts].map(([deed, codes]) => ({ ...rowOf(codes), does: DOES[deed] })),
    skills: places.flatMap((id, place) => (id === undefined ? [] : [rowAt(place, id)])),
    wielded: weaponsFor(entry(CHARACTERS, played.character).skills).flatMap(({ name, wield }) =>
      wield.skills.map((swap) =>
        rowAt(places.indexOf(swap.for), swap.skill, `With the ${name.toLowerCase()}. `),
      ),
    ),
    rules: RULES,
  };
}
