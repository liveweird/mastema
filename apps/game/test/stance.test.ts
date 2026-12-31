import * as pc from 'playcanvas';
import { describe, expect, it } from 'vitest';

import { CHARACTERS, entry, SKILLS } from '../src/content';
import { light } from '../src/render/characters/glow';
import { partsOf } from '../src/render/characters/layout';
import {
  bladeMiddle,
  createStance,
  FALL_TICKS,
  MOTIONS,
  type Posed,
  type Stance,
  glowOf,
  stanceOf,
} from '../src/render/characters/stance';
import { BREATH, GUARDED } from '../src/render/characters/tired';

const warrior = entry(CHARACTERS, 'warrior');
const goblin = entry(CHARACTERS, 'goblin-skirmisher');

/** A character that stands free. */
const FREE: Posed = {
  kind: 'free',
  skill: null,
  elapsed: 0,
  left: 0,
  windup: 0,
  active: 0,
  recovery: 0,
  every: 0,
  fallen: 0,
  part: 1,
  own: true,
  sneaking: false,
  parrying: false,
  invulnerable: false,
  poisoned: false,
  alight: false,
  alongX: 0,
  alongZ: 0,
  tick: 100,
  jarred: null,
  torch: false,
  atDoor: false,
  drinking: false,
  wields: null,
  spent: 0,
};

const ticks = (id: string) => {
  const skill = entry(SKILLS, id);
  const [windup = 0, active = 0, recovery = 0] = [skill.windup, skill.active, skill.recovery].map(
    (seconds) => Math.round(seconds * 60),
  );
  return { windup, active, recovery };
};

const wielder = (id: string) => (id.startsWith('goblin') ? goblin : warrior);

const attack = (skill: string, elapsed: number, part = 1): Posed => ({
  ...FREE,
  kind: 'attack',
  skill,
  ...ticks(skill),
  elapsed,
  left: 0,
  part,
});

const stance = (id: string, doing: Posed): Stance => stanceOf(wielder(id), doing, createStance());

/** The end of the windup, the last tick that can hit, and the middle of the recovery. */
function keyStances(id: string) {
  const { windup, active, recovery } = ticks(id);
  return {
    wound: stance(id, attack(id, windup - 1)),
    struck: stance(id, attack(id, windup + active - 1)),
    recovering: stance(id, attack(id, windup + active + Math.round(recovery * 0.8))),
  };
}

/** How different two stances look: the metres the blade and shield have moved, and the lean. */
function apart(id: string, a: Stance, b: Stance): number {
  const one = bladeMiddle(wielder(id), a, { x: 0, y: 0, z: 0 });
  const two = bladeMiddle(wielder(id), b, { x: 0, y: 0, z: 0 });
  return (
    Math.hypot(one.x - two.x, one.y - two.y, one.z - two.z) +
    Math.hypot(a.shieldX - b.shieldX, a.shieldY - b.shieldY, a.shieldZ - b.shieldZ) +
    Math.abs(a.lean - b.lean) / 45
  );
}

// One that harms nobody itself, such as a shout or a shot, has no motion of its own yet.
const SKILL_IDS = Object.values(SKILLS)
  .filter(({ damage }) => damage > 0)
  .map(({ id }) => id);

describe('standing free', () => {
  // The reference picture of the duel room shows this stance.
  it('holds the weapon and the shield where they always were', () => {
    const rest = stanceOf(warrior, FREE, createStance());

    expect([rest.handX, rest.handY, rest.handZ]).toEqual([
      expect.closeTo(-0.52, 9),
      expect.closeTo(0.81, 9),
      expect.closeTo(0.16, 9),
    ]);
    expect([rest.pitch, rest.yaw]).toEqual([-30, -25]);
    expect([rest.shieldX, rest.shieldY, rest.shieldZ]).toEqual([
      expect.closeTo(0.54, 9),
      expect.closeTo(0.936, 9),
      expect.closeTo(0.4, 9),
    ]);
    expect([rest.shieldPitch, rest.shieldYaw, rest.lean, rest.sink, rest.gleam]).toEqual([
      0, 20, 0, 0, 0,
    ]);
  });

  it('is what the shapes are built as', () => {
    const rest = stanceOf(goblin, FREE, createStance());
    const parts = partsOf(goblin, 0);
    const weapon = parts.find(({ name }) => name === 'weapon');
    const shield = parts.find(({ name }) => name === 'shield');

    expect(weapon?.at).toEqual(bladeMiddle(goblin, rest, { x: 0, y: 0, z: 0 }));
    expect(weapon?.turn).toEqual({ pitch: rest.pitch, yaw: rest.yaw });
    expect(shield?.at).toEqual({ x: rest.shieldX, y: rest.shieldY, z: rest.shieldZ });
  });
});

describe.each(SKILL_IDS)('the stances of %s', (id) => {
  const { wound, struck, recovering } = keyStances(id);
  const rest = stance(id, FREE);

  it('have a motion of their own', () => {
    expect(Object.keys(MOTIONS)).toContain(id);
  });

  it('tell windup, blow and recovery apart at a glance', () => {
    expect(apart(id, rest, wound)).toBeGreaterThan(0.45);
    expect(apart(id, wound, struck)).toBeGreaterThan(0.8);
    expect(apart(id, struck, recovering)).toBeGreaterThan(0.3);
  });

  it('lean back to strike and forward into the blow', () => {
    expect(wound.lean).toBeLessThan(0);
    expect(struck.lean).toBeGreaterThan(5);
  });

  it('flow into each other with no jump, at any time between ticks, and back to standing', () => {
    const { windup, active, recovery } = ticks(id);
    const total = windup + active + recovery;
    const at = (tick: number, part: number): Stance => stance(id, attack(id, tick, part));
    let before = at(0, 1);
    let largest = 0;
    // Twenty frames to a tick: as fast as a blow is, no frame of it moves far.
    for (let elapsed = 1; elapsed < total; elapsed++) {
      for (let frame = 1; frame <= 20; frame++) {
        const now = at(elapsed, frame / 20);
        largest = Math.max(largest, apart(id, before, now));
        before = now;
      }
    }

    expect(largest).toBeLessThan(0.15);
    expect(apart(id, at(total - 1, 1), rest)).toBeLessThan(0.12);
    expect(apart(id, at(0, 1), rest)).toBeLessThan(1e-9);
  });

  it('gleam while they can hit, and not in the windup', () => {
    const { windup, active, recovery } = ticks(id);

    expect(stance(id, attack(id, windup - 1)).gleam).toBe(0);
    expect(stance(id, attack(id, windup)).gleam).toBe(1);
    expect(stance(id, attack(id, windup + active - 1)).gleam).toBe(1);
    expect(stance(id, attack(id, windup + active + recovery - 1)).gleam).toBe(0);
  });
});

describe('each motion', () => {
  const middle = (id: string, at: Stance) => bladeMiddle(wielder(id), at, { x: 0, y: 0, z: 0 });

  it('swings a Cleave from his right round to his left', () => {
    const { wound, struck } = keyStances('cleave');
    const { windup, active } = ticks('cleave');
    const halfway = stance('cleave', attack('cleave', windup + Math.floor(active / 2) - 2));

    // His right is −x.
    expect(middle('cleave', wound).x).toBeLessThan(-warrior.radius * 2);
    expect(middle('cleave', struck).x).toBeGreaterThan(warrior.radius);
    // Round the front, not through him.
    expect(middle('cleave', halfway).z).toBeGreaterThan(warrior.radius);
  });

  it('raises an Overhead Smash above his head and brings it down to the floor ahead', () => {
    const { wound, struck } = keyStances('overhead-smash');

    expect(middle('overhead-smash', wound).y).toBeGreaterThan(warrior.height);
    expect(middle('overhead-smash', struck).y).toBeLessThan(warrior.height * 0.4);
    expect(middle('overhead-smash', struck).z).toBeGreaterThan(1);
  });

  // The torch fills the shield hand (docs/design/combat.md).
  it('has the shield on his back while he holds a torch, whatever else he does', () => {
    for (const doing of [FREE, attack('cleave', 1)]) {
      const stance = stanceOf(warrior, { ...doing, torch: true }, createStance());

      expect(stance.shieldZ).toBeLessThan(-warrior.radius);
      expect(stance.shieldX).toBe(0);
      expect(stance.shieldYaw).toBe(180);
      expect(stance.shieldPitch).toBe(0);
    }
  });

  it('keeps the arm of one with no shield as it is, torch or none', () => {
    const bare = { ...warrior, shield: false };
    const held = stanceOf(bare, { ...FREE, torch: true }, createStance());

    expect(held).toEqual(stanceOf(bare, FREE, createStance()));
  });

  it('drives the shield out ahead for a Bash', () => {
    const { wound, struck } = keyStances('shield-bash');

    expect(struck.shieldZ).toBeGreaterThan(wound.shieldZ + 0.7);
    expect(Math.abs(struck.shieldX)).toBeLessThan(0.2);
  });

  it.each(['goblin-stab', 'goblin-lunge'])('thrusts a %s straight ahead', (id) => {
    const { wound, struck } = keyStances(id);

    expect(middle(id, struck).z).toBeGreaterThan(middle(id, wound).z + 0.5);
    expect(Math.abs(struck.yaw)).toBeLessThan(10);
  });

  it('crouches before a lunge', () => {
    expect(keyStances('goblin-lunge').wound.sink).toBeGreaterThan(0.1);
  });
});

describe('stagger', () => {
  const staggered = (elapsed: number, left: number): Stance =>
    stanceOf(warrior, { ...FREE, kind: 'stagger', elapsed, left }, createStance());

  it('throws him back with the weapon down, and lets him up at its end', () => {
    const rest = stanceOf(warrior, FREE, createStance());
    const reeling = staggered(12, 20);

    expect(reeling.lean).toBeLessThan(-15);
    expect(reeling.pitch).toBeGreaterThan(20);
    expect(Math.abs(staggered(30, 1).lean)).toBeLessThan(Math.abs(reeling.lean) / 3);
    expect(apart('cleave', rest, reeling)).toBeGreaterThan(0.5);
  });

  it('looks like no part of an attack', () => {
    for (const id of ['cleave', 'shield-bash', 'overhead-smash']) {
      for (const at of Object.values(keyStances(id))) {
        expect(apart(id, at, staggered(12, 20))).toBeGreaterThan(0.4);
      }
    }
  });
});

describe('a feint', () => {
  it('jerks the weapon back in close', () => {
    const feinting = stanceOf(
      warrior,
      { ...FREE, kind: 'feint', elapsed: 4, left: 5 },
      createStance(),
    );

    expect(apart('cleave', stanceOf(warrior, FREE, createStance()), feinting)).toBeGreaterThan(0.3);
    expect(feinting.pitch).toBeLessThan(-50);
  });
});

describe('death', () => {
  const dead = (fallen: number, part = 1): Stance =>
    stanceOf(warrior, { ...FREE, kind: 'dead', fallen, part }, createStance());

  it('lays him on his back, and there he stays', () => {
    // It starts from reeling, not yet down.
    expect(dead(0).lean).toBeGreaterThan(-35);
    expect(dead(FALL_TICKS / 2).lean).toBeLessThan(-20);
    expect(dead(FALL_TICKS / 2).lean).toBeGreaterThan(-70);
    expect(dead(FALL_TICKS).lean).toBe(-90);
    expect(dead(FALL_TICKS * 100)).toEqual(dead(FALL_TICKS));
    // Lifted by his radius, so that he lies on the floor and not half in it.
    expect(dead(FALL_TICKS).sink).toBeCloseTo(-warrior.radius, 9);
    expect(dead(FALL_TICKS).gleam).toBe(0);
  });

  it('leaves the weapon and the shield lying on the floor', () => {
    const lying = dead(FALL_TICKS);
    // On his back, what was behind him is under him: the height is radius + z.
    const blade = bladeMiddle(warrior, lying, { x: 0, y: 0, z: 0 });

    expect(warrior.radius + blade.z).toBeLessThan(0.2);
    expect(warrior.radius + lying.shieldZ).toBeLessThan(0.2);
  });
});

describe('a raised guard', () => {
  const guarding = (changes: Partial<Posed> = {}): Posed => ({
    ...FREE,
    kind: 'guard',
    elapsed: 20,
    ...changes,
  });
  const rest = (character: typeof warrior) => stanceOf(character, FREE, createStance());

  it.each([warrior, goblin])('brings the shield of $id up in front of him', (character) => {
    const up = stanceOf(character, guarding(), createStance());

    expect(Math.abs(up.shieldX)).toBeLessThan(0.05);
    // Clear of the body, and higher than it hangs.
    expect(up.shieldZ).toBeGreaterThan(character.radius * 1.6);
    expect(up.shieldY - rest(character).shieldY).toBeGreaterThan(character.height * 0.1);
    // It faces ahead, tipped back so that the camera above sees its face.
    expect(up.shieldYaw).toBe(0);
    expect(up.shieldPitch).toBeLessThan(-20);
  });

  it('is up almost at once, with no jump from standing', () => {
    const at = (elapsed: number, part: number): Stance =>
      stanceOf(warrior, guarding({ elapsed, part }), createStance());
    const full = at(20, 1);

    expect(apart('cleave', at(0, 0), rest(warrior))).toBeLessThan(1e-9);
    expect(apart('cleave', at(0, 1), full)).toBeLessThan(apart('cleave', rest(warrior), full) / 2);
    expect(apart('cleave', at(2, 1), full)).toBeLessThan(1e-9);
  });

  it('shows the parry window of the player: the shield further out, with a glint', () => {
    const block = stanceOf(warrior, guarding(), createStance());
    const parry = stanceOf(warrior, guarding({ elapsed: 5, parrying: true }), createStance());

    expect(parry.shieldZ).toBeGreaterThan(block.shieldZ + 0.1);
    expect(parry.glint).toBe(1);
    expect(block.glint).toBe(0);
  });

  it('does not announce the parry of an enemy: it looks like any block', () => {
    const block = stanceOf(goblin, guarding({ own: false, elapsed: 5 }), createStance());
    const parry = stanceOf(
      goblin,
      guarding({ own: false, elapsed: 5, parrying: true }),
      createStance(),
    );

    expect(parry).toEqual(block);
  });

  it('looks like no part of an attack, and no stagger', () => {
    const up = stanceOf(warrior, guarding(), createStance());
    const staggered = stanceOf(
      warrior,
      { ...FREE, kind: 'stagger', elapsed: 12, left: 20 },
      createStance(),
    );

    for (const id of ['cleave', 'shield-bash', 'overhead-smash']) {
      for (const at of Object.values(keyStances(id))) {
        expect(apart(id, at, up)).toBeGreaterThan(0.35);
      }
    }
    expect(apart('cleave', staggered, up)).toBeGreaterThan(0.5);
  });
});

describe('a dodge', () => {
  const dodging = (changes: Partial<Posed>): Posed => ({
    ...FREE,
    kind: 'dodge',
    active: 18,
    recovery: 9,
    elapsed: 8,
    alongZ: 1,
    ...changes,
  });
  const dodge = (changes: Partial<Posed> = {}): Stance =>
    stanceOf(warrior, dodging(changes), createStance());

  it('leans and moves low the way it goes', () => {
    expect(dodge().lean).toBeGreaterThan(25);
    expect(dodge().roll).toBeCloseTo(0, 9);
    expect(dodge({ alongZ: -1 }).lean).toBeLessThan(-25);
    // +x is his left.
    expect(dodge({ alongX: 1, alongZ: 0 }).roll).toBeGreaterThan(25);
    expect(dodge({ alongX: -1, alongZ: 0 }).roll).toBeLessThan(-25);
    expect(dodge({ alongX: 1, alongZ: 0 }).lean).toBeCloseTo(0, 9);
    for (const each of [dodge(), dodge({ alongZ: -1 }), dodge({ alongX: 1, alongZ: 0 })]) {
      expect(each.sink).toBeGreaterThan(warrior.height * 0.15);
    }
  });

  it('gets up again over its recovery, with no jump at any time', () => {
    const at = (elapsed: number, part: number): Stance => dodge({ elapsed, part });
    const tilt = (a: Stance, b: Stance): number =>
      Math.max(Math.abs(a.lean - b.lean), Math.abs(a.roll - b.roll));
    let before = at(0, 0);
    let largest = 0;
    for (let elapsed = 0; elapsed < 27; elapsed++) {
      for (let frame = 1; frame <= 20; frame++) {
        const now = at(elapsed, frame / 20);
        largest = Math.max(largest, tilt(before, now));
        before = now;
      }
    }

    expect(at(0, 0).lean).toBe(0);
    expect(largest).toBeLessThan(2);
    expect(at(22, 1).lean).toBeGreaterThan(5);
    expect(at(22, 1).lean).toBeLessThan(dodge().lean - 5);
    expect(at(26, 1).lean).toBeCloseTo(0, 9);
  });

  it('pales the player while no hit lands, and never an enemy', () => {
    expect(dodge({ invulnerable: true }).ghost).toBe(1);
    expect(dodge().ghost).toBe(0);
    expect(dodge({ invulnerable: true, own: false }).ghost).toBe(0);
    expect(stanceOf(warrior, FREE, createStance()).ghost).toBe(0);
  });
});

describe('poison in the face of a figure', () => {
  const pale = (more: Partial<Posed>): number =>
    stanceOf(warrior, { ...FREE, poisoned: true, ...more }, createStance()).pale;

  it('pales the player’s own, whatever he does, and never an enemy', () => {
    expect(pale({})).toBe(1);
    expect(pale({ kind: 'guard', elapsed: 4 })).toBe(1);
    expect(pale({ own: false })).toBe(0);
    expect(pale({ poisoned: false })).toBe(0);
    // The dead are drawn as they are.
    expect(pale({ kind: 'dead', fallen: 4 })).toBe(0);
  });

  it('changes what his material gives off, and gives it back', () => {
    const material = new pc.StandardMaterial();
    const colour = new pc.Color(0.1, 0.2, 0.3);
    const glowing = [{ name: 'body' as const, material, colour, glow: 0.2, dark: 1 }];
    const stance = createStance();

    light(glowing, { ...stance, pale: 1 });
    const sick = material.emissive.clone();
    light(glowing, stance);

    expect(sick.equals(colour)).toBe(false);
    expect(sick.g).toBeGreaterThan(sick.b);
    expect(material.emissive.equals(colour)).toBe(true);
    expect(material.emissiveIntensity).toBe(0.2);
  });
});

it('writes into what it is given, so that a frame allocates nothing', () => {
  const out = createStance();

  expect(stanceOf(warrior, FREE, out)).toBe(out);
});

// Every figure that is seen may give off a little. Nothing of what it does may show in that.
describe('what an enemy gives away', () => {
  const secrets = { parrying: true, invulnerable: true } as const;
  const doing = [
    { kind: 'free' },
    { kind: 'guard', elapsed: 2 },
    { kind: 'dodge', elapsed: 4, active: 18, recovery: 9, alongZ: 1 },
    { kind: 'feint', elapsed: 2, left: 8 },
    { kind: 'stagger', elapsed: 2, left: 8 },
    ...SKILL_IDS.flatMap((skill) => {
      const { windup, active, recovery } = ticks(skill);
      return Array.from({ length: windup + active + recovery }, (_, elapsed) => {
        return { kind: 'attack', skill, windup, active, recovery, elapsed } as const;
      });
    }),
  ] as const;

  it('is no gleam, no glint and no pale look, whatever it does', () => {
    for (const each of doing) {
      const wielding = 'skill' in each ? wielder(each.skill) : goblin;
      const { gleam, glint, ghost, pale } = stanceOf(
        wielding,
        { ...FREE, ...each, ...secrets, poisoned: true, own: false },
        createStance(),
      );
      expect([gleam, glint, ghost, pale], JSON.stringify(each)).toEqual([0, 0, 0, 0]);
    }
  });
});

describe('the glow of a weapon', () => {
  it('grows with the gleam for one that glows, and is nothing for one that does not', () => {
    expect(glowOf(0.2, 0)).toBe(0.2);
    expect(glowOf(0.2, 1)).toBeGreaterThan(1);
    // An enemy's, which must not show in the dark.
    expect(glowOf(0, 1)).toBe(0);
  });
});

describe('a hand at a door', () => {
  it('leaves him upright, where one that picks up ducks', () => {
    const work = { ...FREE, kind: 'interact', elapsed: 16, left: 14 } as const;
    const standing = stance('warrior', FREE);
    const picking = stance('warrior', work);
    const atDoor = stance('warrior', { ...work, atDoor: true });

    expect(picking).not.toEqual(standing);
    expect(atDoor).toEqual(standing);
    // And so does a draught.
    expect(stance('warrior', { ...work, drinking: true })).toEqual(standing);
  });
});

describe('one who is out of breath, drawn with shapes', () => {
  const goblinAt = (changes: Partial<Posed>): Stance =>
    stanceOf(goblin, { ...FREE, own: false, ...changes }, createStance());
  const rest = goblinAt({});
  /** The frame at a quarter and at three quarters of a breath: in and out. */
  const IN = { tick: 1 + BREATH / 4, part: 0 };
  const OUT = { tick: 1 + (3 * BREATH) / 4, part: 0 };

  it('leans over and sinks, with its hands down and the point of its blade with them', () => {
    for (const at of [IN, OUT]) {
      const spent = goblinAt({ ...at, spent: 1 });
      expect(spent.lean).toBeGreaterThan(rest.lean + 10);
      expect(spent.sink).toBeGreaterThan(rest.sink);
      expect(spent.handY).toBeLessThan(rest.handY - 0.1 * goblin.height);
      expect(spent.shieldY).toBeLessThan(rest.shieldY);
      // The body tips the blade too.
      expect(spent.pitch + spent.lean).toBeGreaterThan(rest.pitch + rest.lean + 20);
    }
  });

  // Its blade is what a player reads of it, so it droops and is still to be seen.
  it('keeps the point of its blade off the floor', () => {
    const spent = goblinAt({ ...OUT, spent: 1 });
    const { y } = bladeMiddle(goblin, spent, { x: 0, y: 0, z: 0 });
    const tip = 2 * y - spent.handY;
    const lean = (spent.lean * Math.PI) / 180;
    const ahead = 2 * bladeMiddle(goblin, spent, { x: 0, y: 0, z: 0 }).z - spent.handZ;

    expect(tip * Math.cos(lean) - ahead * Math.sin(lean) - spent.sink).toBeGreaterThan(0);
  });

  it('heaves with each breath', () => {
    const [full, empty] = [goblinAt({ ...IN, spent: 1 }), goblinAt({ ...OUT, spent: 1 })];
    expect(empty.lean - full.lean).toBeGreaterThan(8);
    expect(empty.sink - full.sink).toBeGreaterThan(0.02 * goblin.height);
  });

  it('keeps its shield and its blade where its guard has them', () => {
    const guarding = { kind: 'guard', elapsed: 60, ...IN } as const;
    const [up, spent] = [goblinAt(guarding), goblinAt({ ...guarding, spent: GUARDED })];

    expect(spent.lean).toBeGreaterThan(up.lean);
    for (const key of ['handY', 'pitch', 'shieldY', 'shieldPitch'] as const) {
      expect(spent[key], key).toBe(up[key]);
    }
  });
});
