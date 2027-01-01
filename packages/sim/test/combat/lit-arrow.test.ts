// The hand of an archer at a fire (docs/design/combat.md#the-free-hand): he lights his next arrow at
// it, and the arrow loosed with it burns (docs/design/combat.md#arrows).
import type { Skill } from '@mastema/contracts';
import { describe, expect, it } from 'vitest';

import { arrowFlame, type Command, effectsOf, handOf, type Sim, step, workOf } from '../../src';
import { ignite, putOut } from '../../src/burnables';
import { give } from '../../src/effects';
import type { SimRules } from '../../src/sim';
import { source } from '../fixtures';
import { arrowsIn, CROSSBOW, quiver, SHOT } from '../projectiles/fixtures';
import {
  ARCHERY_BY_FIRE,
  AWAY,
  bowman,
  DRAW,
  flameOf,
  foe,
  hasLit,
  light,
  LIGHTING,
  LIT_FOR,
  loosed,
  range,
  type Range,
  running,
} from '../projectiles/lit';
import { barrel, burns as isBurning, lightOn, PYRE, pyre } from './fire';
import { dodge, guard, move, ofKind, type Placed, run, STAB, use } from './fixtures';

const interact = (character = 0): Command => ({ kind: 'interact', character });

const at = (x: number, z = 0) => ({ x, y: 1.5, z });
const brazier = (x = 1, z = 0, lit = true) => ({
  source: source({
    id: 'brazier',
    burns: { radius: 0.5, edge: 0, effect: 'scorched' },
    kindle: null,
  }),
  position: at(x, z),
  lit,
});
const wallTorch = (x = 1, z = 0, lit = true) => ({ source: source(), position: at(x, z), lit });
const rune = {
  source: source({ id: 'rune', putOut: null, kindle: null }),
  position: at(1),
};
/** A torch in the hand of the character at this place. */
const held = (carriedBy: number, lit: boolean) => ({
  source: source(),
  position: at(0),
  lit,
  carriedBy,
});

/**
 * An archer at the origin facing +x, before these lights. A barrel stands far off, so that the run
 * has its flames also where no light burns.
 */
const hand = (
  lights: NonNullable<Range['lights']>,
  archer: Placed = {},
  options: Range = {},
): Sim => range([bowman(0, 0, archer), AWAY], { lights, burnables: [barrel(-20)], ...options });

/** Lights his arrow at what stands before him, from the next tick on. */
function lightAtTheFire(sim: Sim, character = 0) {
  return run(sim, 1 + LIGHTING, interact(character));
}

const lit = (sim: Sim, character = 0) =>
  effectsOf(sim, character).find(({ effect }) => effect === 'lit-arrow');

describe('the hand of an archer at a fire', () => {
  it.each([
    ['a brazier', [brazier()]],
    ['a wall torch', [wallTorch()]],
    ['a pyre', [pyre(1)]],
  ])('is offered to light an arrow at %s', (_what, lights) => {
    expect(handOf(hand(lights), 0)).toEqual({ work: 'lightArrow', thing: 0 });
  });

  it('is offered to light one at a thing that burns', () => {
    const sim = range([bowman(0), AWAY], { burnables: [barrel(1.2)] });
    ignite(running(sim), 0, -1);
    step(sim);

    expect(handOf(sim, 0)).toEqual({ work: 'lightArrowAt', thing: 0 });
    lightAtTheFire(sim);
    expect(hasLit(sim)).toBe(true);
  });

  it('is offered no arrow at a light that is out, nor at a rune: the dark one he strikes', () => {
    expect(handOf(hand([brazier(1, 0, false)]), 0).work).toBe('none');
    expect(handOf(hand([wallTorch(1, 0, false)]), 0).work).toBe('flint');
    expect(handOf(hand([rune]), 0).work).toBe('none');
  });

  it('is offered nothing of it at a torch that lies, nor at one in a hand', () => {
    const lies = hand([wallTorch()]);
    const torch = running(lies).lights[0] ?? expect.fail();
    // It was let fall by the other, who is not of his side.
    torch.lastCarrier = 1;

    expect(handOf(lies, 0).work).not.toBe('lightArrow');

    const carried = range([bowman(0), foe(1)], { lights: [held(1, true)] });
    expect(handOf(carried, 0).work).toBe('none');
  });

  it('is offered nothing of it at a light that is lent', () => {
    // One who burns carries a light, and it is all that there is to reach.
    const sim = range([bowman(0), foe(1)], { burnables: [barrel(20)] });
    const { flames, rules, characters } = running(sim);
    const other = characters[1] ?? expect.fail();
    if (!flames || !rules) expect.fail();
    flames.used = true;
    give(running(sim), rules, other, 'burning', null);
    step(sim);

    expect(lightOn(sim, 1)?.lit).toBe(true);
    expect(handOf(sim, 0).work).toBe('none');
  });

  it('needs an arrow in the quiver of a kind that one of his skills looses', () => {
    const empty = hand([brazier()]);
    for (const arrow of arrowsIn(empty)) arrow.state = 'broken';
    expect(handOf(empty, 0).work).toBe('quench');

    const other = hand([brazier()]);
    for (const arrow of arrowsIn(other)) Object.assign(arrow, { ammunition: 'bolt' });
    expect(handOf(other, 0).work).toBe('quench');

    const swordsman = hand([brazier()], { stats: quiver(['arrow', 0, 10]), skills: [STAB] });
    expect(handOf(swordsman, 0).work).toBe('quench');
  });

  it('needs a free hand: with a torch in it he does as ever', () => {
    const lit = range([bowman(0), AWAY], { lights: [held(0, true), brazier()] });
    expect(handOf(lit, 0)).toEqual({ work: 'quench', thing: 1 });

    const dark = range([bowman(0), AWAY], { lights: [held(0, false), brazier()] });
    expect(handOf(dark, 0)).toEqual({ work: 'relight', thing: 1 });
  });

  it('is nothing for the hand of a brain', () => {
    const sim = hand([brazier()], { control: 'brain' });

    expect(handOf(sim, 0).work).toBe('quench');
  });

  it('takes the time of the rules and is heard as far, and then his arrow is lit for 10 s', () => {
    const sim = hand([brazier()]);
    run(sim, 1, interact());

    expect(workOf(sim, 0)).toBe('lightArrow');
    expect(sim.characters[0]?.noise).toBe(2);
    run(sim, LIGHTING - 1);
    expect(hasLit(sim)).toBe(false);
    const events = run(sim, 1);

    expect(ofKind(events, 'afflicted')).toMatchObject([{ character: 0, by: 0 }]);
    expect(lit(sim)?.left).toBe(LIT_FOR);
    // The fire is as it was.
    expect(sim.lights[0]?.lit).toBe(true);
  });

  it('goes before putting the fire out, and with an arrow lit the hand puts it out as before', () => {
    const sim = hand([brazier()]);
    lightAtTheFire(sim);

    expect(handOf(sim, 0)).toEqual({ work: 'quench', thing: 0 });
    run(sim, 120, interact());
    expect(sim.lights[0]?.lit).toBe(false);
  });

  it('takes a thing that burns before a brazier behind it', () => {
    const sim = range([bowman(0), AWAY], { burnables: [barrel(1.1)], lights: [brazier(1.4)] });
    ignite(running(sim), 0, -1);
    step(sim);

    expect(handOf(sim, 0)).toEqual({ work: 'lightArrowAt', thing: 0 });
  });

  it('comes to nothing where the fire is out before he is done', () => {
    const sim = hand([brazier()]);
    run(sim, 10, interact());
    const fire = running(sim).lights[0] ?? expect.fail();
    fire.lit = false;

    run(sim, LIGHTING);

    expect(hasLit(sim)).toBe(false);
    expect(fire.lit).toBe(false);

    const thing = range([bowman(0), AWAY], { burnables: [barrel(1.2)] });
    ignite(running(thing), 0, -1);
    step(thing);
    run(thing, 10, interact());
    putOut(running(thing), 0);
    run(thing, LIGHTING);
    expect(hasLit(thing)).toBe(false);
  });

  it('comes to nothing where he walks away', () => {
    const sim = hand([brazier()]);
    run(sim, 10, interact());

    run(sim, LIGHTING, move(0, -1, 0));

    expect(hasLit(sim)).toBe(false);
    expect(sim.lights[0]?.lit).toBe(true);
  });

  it('lets two light theirs at one fire on one tick, whoever is listed first', () => {
    for (const order of [
      [0.5, -0.5],
      [-0.5, 0.5],
    ]) {
      const sim = range(
        order.map((z) => bowman(0, z)),
        { lights: [brazier()] },
      );

      run(sim, 1 + LIGHTING, interact(0), interact(1));

      expect([hasLit(sim, 0), hasLit(sim, 1)]).toEqual([true, true]);
    }
  });

  it('is in no run without the rules of fire: at a brazier there he puts it out', () => {
    const rules: SimRules = { ...ARCHERY_BY_FIRE, combat: { ...ARCHERY_BY_FIRE.combat } };
    delete rules.combat.fire;
    const sim = hand([brazier()], {}, { rules, burnables: [] });

    expect(handOf(sim, 0)).toEqual({ work: 'quench', thing: 0 });
  });

  it('lights one again at a thing that was put out and lit again, which burns for what is left', () => {
    const sim = range([bowman(0), AWAY], { burnables: [barrel(1.2)] });
    ignite(running(sim), 0, -1);
    run(sim, 30);
    putOut(running(sim), 0);
    expect(handOf(sim, 0).work).toBe('none');
    ignite(running(sim), 0, -1);
    step(sim);

    lightAtTheFire(sim);

    expect(hasLit(sim)).toBe(true);
  });
});

/** An archer who has lit his next arrow, and looks down an empty floor. */
function armed(skills: readonly Skill[] = [SHOT, STAB], lights: Range['lights'] = []): Sim {
  const sim = range([bowman(0, 0, { skills }), AWAY], { lights, burnables: [barrel(-20)] });
  light(sim);
  return sim;
}

const shoot = (skill: Skill = SHOT): Command => use(0, skill);
const burnsInFlight = (sim: Sim): boolean => flameOf(sim) === Infinity;

describe('a lit arrow', () => {
  it('is the next one loosed, which burns, and the effect is gone with it', () => {
    const sim = armed();

    const events = run(sim, DRAW + 1, shoot());

    expect(ofKind(events, 'loosed')).toHaveLength(1);
    expect(ofKind(events, 'relieved')).toMatchObject([{ character: 0, effect: 'lit-arrow' }]);
    expect(hasLit(sim)).toBe(false);
    expect(loosed(sim).state).toBe('flight');
    expect(burnsInFlight(sim)).toBe(true);
  });

  it('and no other: the one after flies dark', () => {
    const sim = armed();
    run(sim, 200, shoot());
    const first = arrowsIn(sim).indexOf(loosed(sim));
    run(sim, DRAW + 1, shoot());
    const second = arrowsIn(sim).findIndex(
      ({ state }, place) => place !== first && state !== 'quiver',
    );

    expect(second).toBeGreaterThanOrEqual(0);
    expect(arrowFlame(sim, second)).toBe(0);
  });

  it('is a bolt too', () => {
    const archer = { stats: quiver(['bolt', 5, 10]), skills: [CROSSBOW] };
    const sim = range([bowman(0, 0, archer), AWAY], { burnables: [barrel(-20)] });
    light(sim);

    run(sim, DRAW + 1, shoot(CROSSBOW));

    expect(loosed(sim).ammunition).toBe('bolt');
    expect(burnsInFlight(sim)).toBe(true);
  });

  it('burns when loosed on the last tick of the 10 s, and not on the tick after', () => {
    for (const [after, flame] of [
      [LIT_FOR, Infinity],
      [LIT_FOR + 1, 0],
    ] as const) {
      const sim = range([bowman(0), AWAY], { lights: [brazier()] });
      lightAtTheFire(sim);
      const lighted = sim.tick;
      run(sim, lighted + after - DRAW - 1 - sim.tick);

      const events = run(sim, DRAW + 1, shoot());

      expect(ofKind(events, 'loosed').map(({ tick }) => tick)).toEqual([lighted + after]);
      expect(flameOf(sim)).toBe(flame);
    }
  });

  it('stays lit through a dropped draw, a feint, a stagger and a dodge', () => {
    const feint = armed();
    run(feint, 10, shoot());
    run(feint, 60, guard(0));
    expect(arrowsIn(feint).every(({ state }) => state === 'quiver')).toBe(true);
    expect(hasLit(feint)).toBe(true);

    const rolled = armed();
    run(rolled, 10, shoot());
    run(rolled, 60, dodge(0));
    expect(hasLit(rolled)).toBe(true);

    const struck = range([bowman(0), foe(1.2)]);
    light(struck);
    const events = run(struck, 90, use(1, STAB));
    expect(ofKind(events, 'staggered').map(({ character }) => character)).toContain(0);
    expect(hasLit(struck)).toBe(true);
  });

  it('stays lit while a torch fills his hand, which refuses the shot as ever', () => {
    const sim = range([bowman(0), AWAY], { lights: [held(0, true)], burnables: [barrel(-20)] });
    light(sim);

    const events = run(sim, DRAW + 1, shoot());

    expect(ofKind(events, 'refused')).toMatchObject([{ reason: 'hands' }]);
    expect(hasLit(sim)).toBe(true);
    // He lets it go, and shoots.
    run(sim, 60, { kind: 'drop', character: 0 });
    run(sim, DRAW + 1, shoot());
    expect(burnsInFlight(sim)).toBe(true);
  });

  it('ends with his death, and the arrow in the air burns on', () => {
    const sim = armed();
    const fighter = running(sim).combat[0] ?? expect.fail();
    fighter.health = 0;
    step(sim);
    expect(effectsOf(sim, 0)).toEqual([]);

    const dies = armed();
    run(dies, DRAW + 1, shoot());
    const other = running(dies).combat[0] ?? expect.fail();
    other.health = 0;
    step(dies);

    expect(dies.characters[0]?.dead).toBe(true);
    expect(burnsInFlight(dies)).toBe(true);
    run(dies, 80);
    expect(loosed(dies).state).toBe('broken');
    expect(flameOf(dies)).toBeGreaterThan(0);
  });

  it('is nothing that sets him alight', () => {
    const sim = armed();
    run(sim, 300);

    expect(isBurning(sim)).toBe(false);
  });

  it('leaves the pyre that it was lit at as it was', () => {
    const sim = hand([pyre(1.2)]);
    lightAtTheFire(sim);

    expect(sim.lights[0]).toMatchObject({ lit: true, source: { id: PYRE.id } });
  });
});
