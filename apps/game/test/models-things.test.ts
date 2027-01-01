// The things of the model browser: the catalogue of them, the room that shows each and the states
// that it can be shown in.
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { type BurnableState, burnableOf, type DoorState, doorOf, step } from '@mastema/sim';
import { FakeWorld } from '@mastema/sim/testing';
import type { Room } from '@mastema/contracts';
import { Ajv } from 'ajv';
import { describe, expect, it } from 'vitest';

import { BURNABLES, entry, ITEMS, LIGHT_SOURCES, PIECES } from '../src/content';
import { createDuel, WOODEN_DOOR } from '../src/duel';
import { GROUPS, modelNamed, MODELS, type Thing } from '../src/models/catalogue';
import { DEFAULT_LAMP, LAMP, PRESETS } from '../src/models/lighting';
import { adaptOf, stageOf } from '../src/models/stage';
import { readsOf } from '../src/models/states';
import { poolsOf } from '../src/oil';
import { OWN_LIGHT, thingStage } from '../src/models/things';
import { thingWebStandings } from '../src/scene/thing-webs';
import { boxesOf, worldBoxesOf } from '../src/world/pieces';
import { DOORWAY_RULES, loosePairs, solid } from './room-rules';
import { ownFloating, piecesFloating, slitsOf, tooSteep } from './shape-rules';

const root = resolve(import.meta.dirname, '../../..');

const THINGS: readonly Thing[] = MODELS.filter((model) => model.kind === 'thing');

const isRoom = new Ajv({ strict: true }).compile<Room>(
  JSON.parse(readFileSync(resolve(root, 'contracts/schemas/room.schema.json'), 'utf8')) as object,
);

/** The models of assets/ that no entry shows, and why. */
const NOT_SHOWN: Readonly<Record<string, string>> = {};

const thingNamed = (id: string): Thing => {
  const found = THINGS.find((thing) => thing.id === id);
  if (!found) throw new Error(`There is no thing '${id}'`);
  return found;
};

/** The room of a thing under these lights and in this state, as a run. */
function show(thing: Thing, light = 'torch', clip = thing.states[0]?.id ?? 'idle') {
  const room = stageOf(thing);
  return createDuel({
    room,
    seed: 1,
    world: new FakeWorld(worldBoxesOf(room, PIECES, BURNABLES)),
    adapt: adaptOf(thing, { light, lamp: DEFAULT_LAMP, clip }),
  });
}

describe('the catalogue of things', () => {
  it('has every piece of content once', () => {
    // A pool is shown by the piece of the flask that spills it, which has an entry of its own.
    const shown = THINGS.filter(({ stand }) => stand.as !== 'pool');

    expect(shown.map(({ piece }) => piece).sort()).toEqual(Object.keys(PIECES).sort());
  });

  it('has every item and every thing that burns once', () => {
    const items = THINGS.flatMap(({ stand }) => (stand.as === 'find' ? [stand.item] : []));
    // A door stands there as a door: its kind is of no piece that stands by itself.
    const burnables = THINGS.flatMap(({ stand }) => {
      if (stand.as === 'door') return [WOODEN_DOOR];
      return stand.as === 'burnable' || stand.as === 'pool' ? [stand.burnable] : [];
    });

    expect(items.sort()).toEqual(Object.keys(ITEMS).sort());
    expect(burnables.sort()).toEqual(Object.keys(BURNABLES).sort());
    for (const { piece, stand } of THINGS) {
      if (stand.as === 'find') expect(entry(ITEMS, stand.item).piece).toBe(piece);
      if (stand.as === 'burnable') expect(entry(BURNABLES, stand.burnable).piece).toBe(piece);
      if (stand.as === 'door') expect(entry(BURNABLES, WOODEN_DOOR).piece).toBe(piece);
    }
  });

  it('shows every model of the rooms, or says why not', () => {
    const files = ['pieces', 'props'].flatMap((folder) =>
      readdirSync(resolve(root, 'assets', folder))
        .filter((file) => file.endsWith('.glb'))
        .map((file) => `${folder}/${file}`),
    );
    const shown = new Set(THINGS.map(({ piece }) => entry(PIECES, piece).model));

    expect(files.filter((file) => !shown.has(file)).sort()).toEqual(Object.keys(NOT_SHOWN).sort());
  });

  it('gives each a name of its own and an id of its own', () => {
    expect(new Set(MODELS.map(({ id }) => id)).size).toBe(MODELS.length);
    expect(new Set(MODELS.map(({ name }) => name)).size).toBe(MODELS.length);
    for (const { name } of MODELS) expect(name).toMatch(/^[A-Z]/);
    expect(modelNamed('healing-potion').name).toBe('Healing potion');
    expect(modelNamed('barrel').name).toBe('Barrel');
  });

  it('lists them by their groups, each of which has some', () => {
    const order = GROUPS.map(({ id }) => id);
    const listed = MODELS.map(({ group }) => order.indexOf(group));

    expect(listed).toEqual(listed.toSorted((a, b) => a - b));
    expect(new Set(listed).size).toBe(order.length);
    expect(GROUPS.slice(0, 5).map(({ name }) => name)).toEqual([
      'Classes',
      'Enemies',
      'Finds and weapons',
      'Things that burn',
      'Doors and webs',
    ]);
    expect(GROUPS.at(-1)?.id).toBe('kaykit');
  });
});

describe.each(THINGS)('the room of $id', (thing) => {
  const room = stageOf(thing);
  const boxes = solid(room);
  const floors = room.boxes.filter(({ stone }) => stone === 'floor');

  it('is a room by the schema, with nobody in it', () => {
    expect(isRoom(room), JSON.stringify(isRoom.errors)).toBe(true);
    expect(room.spawns).toEqual([]);
  });

  it('keeps the rules of a room', () => {
    for (const [rule, broken] of Object.entries(DOORWAY_RULES)) {
      expect(broken(room, []), rule).toEqual([]);
    }
    expect(loosePairs(boxes)).toEqual([]);
    expect(ownFloating(room, floors)).toEqual([]);
    expect(piecesFloating(room, floors)).toEqual([]);
    expect(tooSteep(boxes)).toEqual([]);
    expect(slitsOf(boxes, [0])).toEqual([]);
  });

  // By the room's own lists, as the game draws it.
  it('has the thing in the list that the game draws it from', () => {
    const { stand, piece } = thing;
    const pieces = room.pieces.map((placed) => placed.piece);

    if (stand.as === 'piece') expect(pieces).toContain(piece);
    if (stand.as === 'find') expect(room.finds.map(({ item }) => item)).toEqual([stand.item]);
    if (stand.as === 'treasure') expect(room.treasures).toHaveLength(1);
    if (stand.as === 'burnable') {
      expect(room.burnables.map(({ kind }) => kind)).toEqual([stand.burnable]);
    }
    if (stand.as === 'door') expect(room.doorways.map(({ door }) => door)).toEqual(['shut']);
    if (stand.as === 'web') expect(room.doorways.map(({ door }) => door)).toEqual(['web']);
    if (stand.as === 'web-over') {
      const webs = thingWebStandings(room, boxesOf(room, PIECES, BURNABLES));
      expect(webs.map((web) => web.piece)).toEqual([piece]);
    }
  });

  it.each(PRESETS.map((preset) => preset.id))('builds a run under %s, in every state', (light) => {
    const preset = PRESETS.find(({ id }) => id === light);
    for (const { id } of thing.states.length > 0 ? thing.states : [{ id: 'idle' }]) {
      const { sim } = show(thing, light, id);
      const own = sim.lights.slice(0, 7).map(({ lit }) => lit);
      const lit = own.map((_, at) => at === LAMP.at || preset?.lit.includes(at) === true);

      expect(own, id).toEqual(lit);
    }
  });

  it('has at most 7 lights that cast', () => {
    const casters = room.lights.filter(({ source }) => entry(LIGHT_SOURCES, source).castsShadows);

    expect(casters.length).toBeLessThanOrEqual(7);
  });

  // Neither a flame nor the stand under it: each light of a preset and the lamp stand clear of it.
  it('has no light in the thing', () => {
    const { bounds } = thingStage(thing);
    for (const { id } of PRESETS) {
      const { sim } = show(thing, id);
      for (const { lit, position } of sim.lights.slice(0, 7)) {
        if (!lit) continue;
        const out = (['x', 'y', 'z'] as const).map((axis) =>
          Math.max(bounds.min[axis] - position[axis], 0, position[axis] - bounds.max[axis]),
        );
        expect(Math.hypot(...out), id).toBeGreaterThan(0.2);
      }
    }
  });
});

describe('the states of a thing', () => {
  it('are those of the doors, the webs, what burns and the pool, and no others', () => {
    const states = Object.fromEntries(
      THINGS.flatMap(({ id, states: of }) =>
        of.length > 0 ? [[id, of.map((state) => state.id)]] : [],
      ),
    );

    expect(states).toEqual({
      barrel: ['whole', 'burning', 'charred', 'burnt'],
      crate: ['whole', 'burning', 'charred', 'burnt'],
      oil: ['dark', 'burning', 'burnt'],
      door: ['shut', 'open', 'burning', 'charred', 'burnt'],
      web: ['whole', 'cut', 'burnt'],
      'web-chest': ['whole', 'cut', 'burnt'],
      'web-brazier': ['whole', 'cut', 'burnt'],
      'web-wall': ['whole', 'cut', 'burnt'],
    });
  });

  it('has the door open in the run when it is to be', () => {
    const state: DoorState = { shut: false, since: 0, web: false, burned: false, thing: -1 };
    const shut = (clip: string): boolean => {
      doorOf(show(thingNamed('door'), 'torch', clip).sim, 0, state);
      return state.shut;
    };

    expect([shut('shut'), shut('open')]).toEqual([true, false]);
  });

  /** The first thing that burns, or web over a thing, as the picture reads it in this state. */
  function read(id: string, clip: string) {
    const thing = thingNamed(id);
    const { sim } = show(thing, 'torch', clip);
    const reads = readsOf(() => clip, stageOf(thing).lights.length - 1);
    return { sim, reads };
  }

  const burnable = (): BurnableState => ({
    kind: '',
    flame: { x: 0, y: 0, z: 0 },
    stage: 'whole',
    since: 0,
    fuel: 0,
    burned: 0,
    light: -1,
    scattered: false,
    warmth: 0,
    from: null,
  });

  it('has a barrel burn by a light of its own, which warms nothing', () => {
    const { sim, reads } = read('barrel', 'burning');
    for (let i = 0; i < 600; i++) step(sim);
    const state = burnable();

    expect(reads.burnableOf(sim, 0, state)).toBe(state);
    expect(state).toMatchObject({ kind: 'barrel', stage: 'burning', warmth: 0 });
    expect(state.fuel).toBeGreaterThan(0);
    // Charred as far as it is shown to have burnt.
    expect(state.burned).toBe(sim.tick - state.since);
    expect(state.since).toBeLessThan(sim.tick);
    const light = sim.lights[state.light];
    expect(light?.lit).toBe(true);
    expect(light?.position).toEqual(state.flame);
    expect(light?.source).toMatchObject({
      colour: entry(LIGHT_SOURCES, 'wood-fire').colour,
      burns: null,
    });
    // The run itself has it whole for good: only the picture is told that it burns.
    const own = burnable();
    burnableOf(sim, 0, own);
    expect(own).toMatchObject({ stage: 'whole', warmth: 0 });
  });

  it('has no fire at a barrel that is whole, charred or burnt out', () => {
    for (const [clip, stage] of [
      ['whole', 'whole'],
      // As one that was put out: it stands.
      ['charred', 'whole'],
      ['burnt', 'burnt'],
    ] as const) {
      const { sim, reads } = read('barrel', clip);
      const state = burnable();
      reads.burnableOf(sim, 0, state);

      expect(state.stage).toBe(stage);
      expect([clip, state.burned > 0]).toEqual([clip, clip === 'charred']);
      expect(state.light).toBe(-1);
      // Its own, for the last of the run are the spare ones.
      expect(sim.lights[OWN_LIGHT]?.lit).toBe(false);
    }
  });

  it('has a web across a way cut or burnt', () => {
    for (const [clip, burned] of [
      ['cut', false],
      ['burnt', true],
    ] as const) {
      const { sim, reads } = read('web', clip);
      const state: DoorState = { shut: true, since: 0, web: false, burned: false, thing: -1 };

      expect(reads.doorOf(sim, 0, state)).toBe(state);
      expect(state).toMatchObject({ shut: false, web: true, burned });
    }
  });

  it('has a door burn by a light of its own, stand charred once put out, or be burnt through', () => {
    for (const [clip, stage, shut] of [
      ['shut', 'whole', true],
      ['burning', 'burning', true],
      ['charred', 'whole', true],
      ['burnt', 'burnt', false],
    ] as const) {
      const { sim, reads } = read('door', clip);
      const state = burnable();
      reads.burnableOf(sim, 0, state);
      const door: DoorState = { shut: true, since: 0, web: false, burned: false, thing: -1 };
      reads.doorOf(sim, 0, door);

      expect([clip, state.stage, door.shut, door.burned]).toEqual([clip, stage, shut, !shut]);
      expect([clip, state.light >= 0]).toEqual([clip, clip === 'burning']);
      expect([clip, state.burned > 0]).toEqual([clip, clip === 'burning' || clip === 'charred']);
      if (clip === 'burning') expect(sim.lights[OWN_LIGHT]?.lit).toBe(true);
    }
  });

  it('has a web over a thing whole, cut or burnt', () => {
    for (const [clip, whole, burned] of [
      ['whole', true, false],
      ['cut', false, false],
      ['burnt', false, true],
    ] as const) {
      const { sim, reads } = read('web-chest', clip);
      const state = { whole: true, burned: false, since: 0 };

      expect(reads.webOf(sim, 0, state)).toBe(state);
      expect(state).toMatchObject({ whole, burned });
    }
  });
});

describe('the pool of oil', () => {
  it('is dark, alight and burnt, as the state that is named says', () => {
    const pool = thingNamed('oil');
    let clip = 'dark';
    const reads = readsOf(() => clip, OWN_LIGHT);
    const { sim } = show(pool);
    const thing = poolsOf(sim)[0] ?? -1;

    for (const [named, stage] of [
      ['dark', 'whole'],
      ['burning', 'burning'],
      ['burnt', 'burnt'],
    ] as const) {
      clip = named;
      expect(reads.flaskOf(sim, 0)).toMatchObject({ flying: false, thing });
      expect(reads.burnableOf(sim, thing)).toMatchObject({
        kind: 'oil',
        stage,
        flame: { x: 0, y: 1.1, z: 0 },
      });
    }
  });

  it('is told of its place in the middle without a word to the run', () => {
    const pool = thingNamed('oil');
    const reads = readsOf(() => 'dark', OWN_LIGHT);
    const { sim } = show(pool);
    const thing = poolsOf(sim)[0] ?? -1;
    const own = burnableOf(sim, thing)?.flame as { x: number };
    // A flame of the run that is not where the browser shows it.
    own.x = 5;

    reads.burnableOf(sim, thing);

    expect(own.x).toBe(5);
  });
});
