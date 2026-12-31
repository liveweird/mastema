// The acts of the model browser: that they show every clip of a model, and pose it as a run does.
import { type Command, dodgeOf, refusalOf } from '@mastema/sim';
import { FakeWorld } from '@mastema/sim/testing';
import { describe, expect, it } from 'vitest';

import { BURNABLES, COMBAT_RULES, entry, ITEMS, PIECES, SKILLS } from '../src/content';
import { createDuel, type Duel } from '../src/duel';
import { type Act, actNamed, actsOf } from '../src/models/acts';
import { type Figure, MODELS, modelNamed } from '../src/models/catalogue';
import { createActClock } from '../src/models/clock';
import { stageOf } from '../src/models/stage';
import { createShown, shownOf } from '../src/render/characters/clips';
import type { Gait } from '../src/render/characters/gait';
import { createPosedReader } from '../src/render/characters/posed';
import { clipsOf } from '../src/render/characters/rig';
import type { Posed } from '../src/render/characters/stance';
import { boxesOf } from '../src/world/pieces';
import { withCarried } from './rooms';

const ID = 0;

const FIGURES = MODELS.filter((model) => model.kind === 'figure');

function figureNamed(id: string): Figure {
  const found = modelNamed(id);
  if (found.kind !== 'figure') throw new Error(`${id} is no figure`);
  return found;
}

const acts = ({ look, character }: Figure): readonly Act[] => actsOf(look, character);

function actOf(model: Figure, id: string): Act {
  const act = actNamed(acts(model), id);
  if (act.id !== id) throw new Error(`${model.id} has no act ${id}`);
  return act;
}

/** What the act makes of a figure at a moment: a clock of its own, run so far. */
function posedAt(act: Act, at: number, part = 1): { doing: Posed; gait: Gait } {
  const clock = createActClock(act);
  for (let tick = 0; tick < at; tick++) clock.ticked();
  return { doing: clock.posed(ID, part), gait: clock.gaitOf(ID, part) };
}

describe('the acts of a figure', () => {
  it.each(FIGURES)('of $id have each a name of its own, and last a while', (model) => {
    const ids = acts(model).map(({ id }) => id);

    expect(new Set(ids).size).toBe(ids.length);
    expect(ids[0]).toBe('idle');
    for (const { id, name, clip, ticks } of acts(model)) {
      expect(name, id).not.toBe('');
      expect(clip, id).not.toBe('');
      expect(Number.isInteger(ticks) && ticks > 0, id).toBe(true);
    }
  });

  it.each(FIGURES)('of $id have one for every blow of its look, by the skill’s name', (model) => {
    for (const { skill } of model.look.strikes) {
      expect(actOf(model, skill).name).toBe(entry(SKILLS, skill).name);
    }
  });

  it('are found by their ids, and the first stands for one that there is not', () => {
    const rogue = acts(figureNamed('rogue'));

    expect(actNamed(rogue, 'stab').id).toBe('stab');
    // Another's skill is no act of this one.
    for (const id of ['cleave', '', 'constructor']) expect(actNamed(rogue, id)).toBe(rogue[0]);
  });

  it('offer a parry and a drink to whoever can show one', () => {
    for (const model of FIGURES) {
      const ids = acts(model).map(({ id }) => id);
      // An enemy's parry is not announced.
      expect(ids.includes('parry'), model.id).toBe(model.own);
      expect(ids.includes('drink'), model.id).toBe(model.look.clips.drink !== null);
    }
  });

  it('put the axe in the hand for its blows alone', () => {
    const warrior = figureNamed('warrior');
    const axe = entry(ITEMS, 'axe').wield?.skills.map(({ skill }) => skill) ?? [];

    expect(axe).not.toEqual([]);
    for (const act of acts(warrior)) {
      expect(posedAt(act, 0).doing.wields, act.id).toBe(axe.includes(act.id) ? 'axe' : null);
    }
  });

  /** What of each look no act shows, and why. */
  const NOT_SHOWN = [
    {
      clip: 'Throw',
      of: ['warrior', 'hunter', 'goblin-skirmisher', 'goblin-archer', 'orc-warrior', 'orc-brute'],
      why: 'No deed shows a thrown torch: only a blow that names the clip does, as the Rogue’s.',
    },
    {
      clip: 'Block_Attack',
      of: ['goblin-skirmisher', 'goblin-archer', 'orc-brute'],
      why: 'The parry is shown to the player alone, and none of these has a blow with it.',
    },
  ];

  it.each(FIGURES)('of $id show every clip of its look but those named', (model) => {
    const shown = new Set<string>();
    const out = createShown();
    for (const act of acts(model)) {
      const clock = createActClock(act);
      for (let at = 0; at < act.ticks; at++) {
        for (const part of [0.5, 1]) {
          shownOf(model.look, clock.posed(ID, part), clock.gaitOf(ID, part), out);
          shown.add(out.clip);
        }
        clock.ticked();
      }
    }

    const missed = [...clipsOf(model.look)].filter((clip) => !shown.has(clip));
    const named = NOT_SHOWN.filter(({ of }) => of.includes(model.id)).map(({ clip }) => clip);
    expect(missed.sort()).toEqual(named.sort());
  });
});

describe('an act against a run', () => {
  function stage(model: Figure): Duel {
    const room = stageOf(model);
    return createDuel({ room, seed: 1, world: new FakeWorld(boxesOf(room, PIECES, BURNABLES)) });
  }

  /** What a run says of the figure, without what only the clock and the drawing know. */
  const deed = (posed: Posed): Posed => ({ ...posed, tick: 0, part: 1, own: false });

  /**
   * Gives the commands and takes the ticks of one deed of this kind: each must be as the act has it,
   * and there must be as many as the act lasts.
   */
  function agrees(duel: Duel, act: Act, kind: Posed['kind'], ...commands: Command[]): void {
    const read = createPosedReader(duel, () => true);
    duel.play(commands);
    let at = 0;
    duel.tick();
    while (read(ID, 1).kind === kind) {
      expect({ at, ...deed(read(ID, 1)) }).toEqual({ at, ...deed(posedAt(act, at).doing) });
      duel.tick();
      at++;
    }
    expect(at).toBe(act.ticks);
  }

  const use = (skill: string): Command => ({ kind: 'use', character: ID, skill });

  /** What the simulation refuses to one who stands alone and unhurt. */
  const NOT_ALONE: Readonly<Record<string, string>> = {
    'shield-bash': 'target',
    backstab: 'target',
    kick: 'target',
    'orc-shield-punch': 'target',
    bandage: 'unhurt',
  };

  const uses = FIGURES.flatMap((model) =>
    model.character.skills.map((skill) => [model.id, skill] as const),
  );

  it('is refused to a figure on its own for these skills alone', () => {
    const refused = uses.flatMap(([id, skill]) => {
      const reason = refusalOf(stage(figureNamed(id)).sim, ID, skill);
      return reason === null ? [] : [[skill, reason] as const];
    });

    expect(Object.fromEntries(refused)).toEqual(NOT_ALONE);
  });

  it.each(uses.filter(([, skill]) => !(skill in NOT_ALONE)))(
    'is as %s uses %s, tick by tick',
    (id, skill) => {
      const model = figureNamed(id);
      agrees(stage(model), actOf(model, skill), 'attack', use(skill));
    },
  );

  /** A stage on which it has this item on it. */
  function stageWith(model: Figure, item: string): Duel {
    const room = stageOf(model);
    const world = new FakeWorld(boxesOf(room, PIECES, BURNABLES));
    return createDuel({ room, seed: 1, world, adapt: withCarried([item]) });
  }

  it.each(entry(ITEMS, 'axe').wield?.skills.map(({ skill }) => skill) ?? [])(
    'is as the Warrior uses %s with the axe, tick by tick',
    (skill) => {
      const model = figureNamed('warrior');
      const duel = stageWith(model, 'axe');
      duel.play([use('axe')]);
      for (let tick = 0; tick < 120; tick++) duel.tick();

      agrees(duel, actOf(model, skill), 'attack', use(skill));
    },
  );

  /** Each dodge, and the way of it, as an x and a z, for one who faces this way. */
  const DODGES: readonly {
    readonly id: string;
    readonly way: (x: number, z: number) => readonly [x: number, z: number];
  }[] = [
    { id: 'dodge-ahead', way: (x, z) => [x, z] },
    { id: 'dodge-back', way: (x, z) => [-x, -z] },
    { id: 'dodge-left', way: (x, z) => [z, -x] },
    { id: 'dodge-right', way: (x, z) => [-z, x] },
  ];

  it.each(FIGURES.flatMap((model) => DODGES.map((dodge) => ({ ...dodge, model: model.id }))))(
    'is as $model does a $id, tick by tick',
    ({ model: name, id, way }) => {
      const model = figureNamed(name);
      const act = actOf(model, id);
      const duel = stage(model);
      const facing = duel.sim.characters[ID]?.facing;
      if (!facing) throw new Error('Nobody stands there');
      const [x, z] = way(facing.x, facing.z);
      const read = createPosedReader(duel, () => true);
      duel.play([
        { kind: 'move', character: ID, x, z, pace: 'walk' },
        { kind: 'dodge', character: ID },
      ]);
      let at = 0;
      duel.tick();
      while (dodgeOf(duel.sim, ID)) {
        const sim = dodgeOf(duel.sim, ID);
        const { doing } = posedAt(act, at);
        const { alongX, alongZ, ...rest } = deed(read(ID, 1));
        expect({ at, ...rest }).toMatchObject({
          at,
          kind: 'dodge',
          elapsed: sim?.elapsed,
          active: sim?.ticks.move,
          recovery: sim?.ticks.recovery,
          invulnerable: sim?.invulnerable,
        });
        expect({ at, ...deed(doing), alongX: 0, alongZ: 0 }).toEqual({
          at,
          ...rest,
          alongX: 0,
          alongZ: 0,
        });
        expect(doing.alongX).toBeCloseTo(alongX, 9);
        expect(doing.alongZ).toBeCloseTo(alongZ, 9);
        duel.tick();
        at++;
      }
      expect(at).toBe(act.ticks);
    },
  );

  it('is as a feint goes', () => {
    const model = figureNamed('warrior');
    const duel = stage(model);
    duel.play([use('cleave')]);
    duel.tick();
    const act = actOf(model, 'feint');
    const read = createPosedReader(duel, () => true);
    duel.play([{ kind: 'guard', character: ID, up: true }]);
    let at = 0;
    duel.tick();
    while (read(ID, 1).kind === 'feint') {
      const { doing } = posedAt(act, at);
      expect({ at, elapsed: doing.elapsed, left: doing.left }).toEqual({
        at,
        elapsed: read(ID, 1).elapsed,
        left: read(ID, 1).left,
      });
      duel.tick();
      at++;
    }
    expect(at).toBe(act.ticks);
  });

  it('is as a drink goes, tick by tick', () => {
    const model = figureNamed('warrior');
    // An elixir, for a potion that only heals is refused to one who is not hurt.
    const elixir = 'elixir-of-swiftness';

    agrees(stageWith(model, elixir), actOf(model, 'drink'), 'interact', use(elixir));
  });

  it('lasts as long as the content has each work of a hand', () => {
    const { door, hand } = entry(COMBAT_RULES, 'rules');
    const warrior = figureNamed('warrior');

    expect(actOf(warrior, 'door').ticks).toBe(door.seconds * 60);
    expect(actOf(warrior, 'pick-up').ticks).toBe(Math.round(hand.pickUp * 60));
    expect(posedAt(actOf(warrior, 'door'), 0).doing).toMatchObject({ atDoor: true });
    expect(posedAt(actOf(warrior, 'pick-up'), 0).doing).toMatchObject({ atDoor: false });
  });
});

describe('a stagger and a fall', () => {
  it.each(FIGURES)('of $id show as a flinch and as a reel', (model) => {
    const out = createShown();
    for (const id of ['flinch', 'reel'] as const) {
      const { doing, gait } = posedAt(actOf(model, id), 0);
      expect(shownOf(model.look, doing, gait, out).clip).toBe(model.look.clips[id].clip);
    }
  });

  it('lies a while at its end before it falls anew', () => {
    const act = actOf(figureNamed('warrior'), 'death');
    const { from, to } = figureNamed('warrior').look.clips.death;
    const out = createShown();
    const { doing, gait } = posedAt(act, act.ticks - 1);

    expect(act.ticks).toBeGreaterThan((to - from) * 60 + 30);
    expect(shownOf(figureNamed('warrior').look, doing, gait, out).time).toBe(to);
  });
});

describe('the clock of an act', () => {
  const act = actOf(figureNamed('warrior'), 'walk');

  it('counts the ticks of the run, round and round', () => {
    const clock = createActClock(act);
    expect(clock).toMatchObject({ act, at: 0, playing: true });

    for (let tick = 0; tick < act.ticks + 3; tick++) clock.ticked();

    expect(clock.at).toBe(3);
    expect(clock.posed(ID, 1)).toMatchObject({ elapsed: 0, tick: 3 });
  });

  it('stands still while paused, on the tick itself', () => {
    const clock = createActClock(act);
    clock.ticked();
    clock.pause();
    clock.ticked();

    expect(clock).toMatchObject({ at: 1, playing: false });
    expect(clock.posed(ID, 0.3).part).toBe(1);
    expect(clock.gaitOf(ID, 0.3).time).toBe(clock.gaitOf(ID, 1).time);
    clock.play();
    clock.ticked();
    expect(clock).toMatchObject({ at: 2, playing: true });
    expect(clock.posed(ID, 0.3).part).toBe(0.3);
  });

  it('steps on and back, which stops it, round both ends', () => {
    const clock = createActClock(act);
    clock.step(-1);
    expect(clock).toMatchObject({ at: act.ticks - 1, playing: false });
    clock.step(2);
    expect(clock.at).toBe(1);
  });

  it('begins anew with another act, and plays or stands as before', () => {
    const clock = createActClock(act);
    clock.ticked();
    clock.pause();
    const other = actOf(figureNamed('warrior'), 'cleave');

    clock.pick(other);

    expect(clock).toMatchObject({ act: other, at: 0, playing: false });
    expect(clock.posed(ID, 1)).toMatchObject({ kind: 'attack', skill: 'cleave' });
  });

  it('walks in place, a whole clip in as long as the clip is', () => {
    const { stride } = posedAt(act, 1).gait;
    expect(stride).toBe(figureNamed('warrior').look.clips.walk);
    expect(posedAt(act, 0).gait.time).toBe(0);
    expect(posedAt(act, 32).gait.time).toBeCloseTo((stride?.seconds ?? 0) / 2, 3);
    // Between the last tick of one round and the first of the next.
    expect(posedAt(act, 0, 0.5).gait.time).toBeGreaterThan((stride?.seconds ?? 0) * 0.9);
  });

  it('gives the same two objects filled again, for it is asked on every frame', () => {
    const clock = createActClock(act);

    expect(clock.posed(ID, 1)).toBe(clock.posed(ID, 0.5));
    expect(clock.gaitOf(ID, 1)).toBe(clock.gaitOf(ID, 0.5));
  });
});
