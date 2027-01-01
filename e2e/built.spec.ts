// Nothing is built once a run has begun (apps/game/src/render/built.ts): every shader and pipeline
// that the picture can need is there by `ready`, so that no first blow or first wound stalls a frame.
import { expect, type JSHandle, type Page } from '@playwright/test';

import { SHOTS } from '../apps/game/src/debug/shots';
import type { DebugHook } from '../apps/game/src/debug-hook';
import { QUALITY } from '../apps/game/src/render/quality';
import type { Command } from '../packages/sim/src/index';
import { countBuilds } from './builds';
import { openGame } from './game';
import { test } from './test';

// Hard and small shadows: which pipelines there are does not turn on them, and software is slow.
const QUERY = 'width=640&height=360&atlas=2048&off=soft&seed=1';
const PAUSED = `${QUERY}&paused=1`;
// Low quality leaves out occlusion and fog, and then the depth pass before the picture comes only
// with the blur of a head wound.
const LOW = `width=640&height=360&seed=1&paused=1&atlas=${String(QUALITY.low.atlas)}&off=${QUALITY.low.off.join(',')}`;

/** The player, of whatever class. */
const WARRIOR = 0;

interface Play {
  /** What the player is told, and after how many ticks. */
  readonly script: readonly { readonly at: number; readonly command: Command }[];
  readonly until: number;
  /** A frame is drawn every so many ticks, and on that of a blow that landed and the 5 after it. */
  readonly every: number;
  /** The tick to go on from, where a run has been played so far already. */
  readonly from?: number;
}

interface Played {
  /** A line for each thing built after `ready`, with the tick and what happened before it. */
  readonly late: string[];
  /** The kinds of all that happened, to hold that the fight did what it was to show. */
  readonly happened: string[];
}

/** Plays a paused run through, frame by frame, and says what was built for those frames. */
const play = (game: JSHandle<DebugHook>, plan: Play): Promise<Played> =>
  game.evaluate(
    async (hook, { script, until, every, from = 1, shows }) => {
      const readyAt = await hook.ready;
      const builds = window.__builds;
      if (!builds) throw new Error('The page does not count: call countBuilds first');
      const late: string[] = [];
      let told = 0;
      let seen = 0;
      let dense = 0;
      let before = from - 1;
      for (let tick = from; tick <= until; tick += 1) {
        // A command acts on the tick after it is given, as in a shot.
        for (let next = script[told]; next && next.at < tick; next = script[++told]) {
          await hook.play([next.command]);
          dense = Math.max(dense, tick);
        }
        // Tick by tick, for a flash or a spark is gone before the next frame that is due anyway.
        await hook.run(tick);
        const events = hook.events().filter((event) => event.tick > before);
        if (events.some((event) => event.tick === tick && shows.includes(event.kind))) {
          dense = tick + 5;
        }
        if (tick % every !== 0 && tick > dense && tick !== until) continue;
        await hook.frame(tick);
        before = tick;
        const made = builds.slice(seen).filter(({ at }) => at > readyAt);
        seen = builds.length;
        const counts = new Map<string, number>();
        for (const { what } of made) counts.set(what, (counts.get(what) ?? 0) + 1);
        const kinds = [...new Set(events.map(({ kind }) => kind))].join(', ');
        for (const [what, times] of counts) {
          late.push(`tick ${String(tick)} (${kinds}): ${String(times)} x ${what}`);
        }
      }
      return { late, happened: [...new Set(hook.events().map(({ kind }) => kind))] };
    },
    {
      ...plan,
      shows: [
        'hit',
        'blocked',
        'parried',
        'dropped',
        'kindled',
        'opened',
        'cut',
        'burned',
        'bared',
        'ignited',
        'putOut',
        'burntThrough',
        'fellApart',
        'loosed',
      ],
    },
  );

const open = async (page: Page, query: string): Promise<JSHandle<DebugHook>> => {
  await countBuilds(page);
  const game = await openGame(page, query);
  // A counter that saw nothing would find nothing late.
  expect(await page.evaluate(() => window.__builds?.length ?? 0)).toBeGreaterThan(0);
  return game;
};

const move = (x: number, z: number, pace: 'walk' | 'run' = 'walk'): Command => ({
  kind: 'move',
  character: WARRIOR,
  x,
  z,
  pace,
});
const interact: Command = { kind: 'interact', character: WARRIOR };
const guard: Command = { kind: 'guard', character: WARRIOR, up: true };

const report = (late: readonly string[]): void => {
  if (late.length > 0) console.log(late.join('\n'));
};

test('builds nothing in a fight, from the first mark to a flash and sparks', async ({ page }) => {
  test.setTimeout(900_000);
  const game = await open(page, `fight=warband&${PAUSED}`);

  // He takes the first blows where he stands, then puts up his guard.
  const { late, happened } = await play(game, {
    script: [{ at: 420, command: guard }],
    until: 600,
    every: 20,
  });

  report(late);
  expect(happened).toEqual(expect.arrayContaining(['noticed', 'skillStarted', 'hit', 'blocked']));
  expect(late).toEqual([]);
});

test('builds nothing as an archer looses', async ({ page }) => {
  test.setTimeout(600_000);
  const game = await open(page, `fight=ambush&${PAUSED.replace('seed=1', 'seed=14')}`);

  // He stands where he is, and the archer comes to shoot. With this seed it soon has a clear line.
  const { late, happened } = await play(game, { script: [], until: 600, every: 60 });

  report(late);
  expect(happened).toEqual(expect.arrayContaining(['hit', 'loosed']));
  expect(late).toEqual([]);
});

for (const [quality, query] of [
  ['high', PAUSED],
  ['low', LOW],
] as const) {
  test(`builds nothing as a blow wounds his head and blurs the picture, ${quality} quality`, async ({
    page,
  }) => {
    test.setTimeout(600_000);
    const game = await open(page, `fight=orc-brute&${query}`);

    // He runs towards the brute, which hears him, and stands to take its Slam.
    const { late, happened } = await play(game, {
      script: [
        { at: 0, command: move(-1, 0, 'run') },
        { at: 90, command: move(0, 0) },
      ],
      until: 300,
      every: 10,
    });

    report(late);
    expect(happened).toEqual(expect.arrayContaining(['hit', 'afflicted']));
    expect(
      await game.evaluate((hook) =>
        hook.state().characters[0]?.effects.map(({ effect }) => effect),
      ),
    ).toContain('head-wound');
    expect(await game.evaluate((hook) => hook.blurred())).toBe(true);
    expect(late).toEqual([]);
  });
}

test('builds nothing as a door opens, a wall fades and a torch is dropped', async ({ page }) => {
  test.setTimeout(600_000);
  const game = await open(page, `room=doors&${PAUSED}`);

  // He opens the door in his hand, goes through it, and lets the torch fall.
  const { late, happened } = await play(game, {
    script: [
      { at: 0, command: interact },
      { at: 60, command: move(-1, 0) },
      { at: 130, command: move(0, 0) },
      { at: 140, command: { kind: 'drop', character: WARRIOR } },
    ],
    until: 210,
    every: 10,
  });

  report(late);
  expect(happened).toEqual(expect.arrayContaining(['opened', 'dropped']));
  expect(late).toEqual([]);
});

// A goblin holds a lit torch, his buckler on his back. The Warrior walks up to him, and as he is
// alerted he lets the torch fall and takes the buckler on his arm.
test('builds nothing as a goblin lets his torch fall', async ({ page }) => {
  test.setTimeout(600_000);
  const game = await open(page, `fight=torch-one-goblin&${PAUSED}`);

  const { late, happened } = await play(game, {
    script: [{ at: 0, command: move(-1, 0) }],
    until: 200,
    every: 10,
  });

  report(late);
  expect(happened).toContain('dropped');
  // It was the goblin's.
  expect(
    await game.evaluate((hook) =>
      hook.events().flatMap((e) => (e.kind === 'dropped' ? [e.character] : [])),
    ),
  ).toEqual([1]);
  expect(late).toEqual([]);
});

test('builds nothing as a web is burnt and hangs in tatters', async ({ page }) => {
  test.setTimeout(600_000);
  const game = await open(page, `room=web&${PAUSED}`);

  // He burns the web in his hand with his torch and walks through the tatters.
  const { late, happened } = await play(game, {
    script: [
      { at: 0, command: interact },
      { at: 60, command: move(-1, 0) },
      { at: 130, command: move(0, 0) },
    ],
    until: 160,
    every: 10,
  });

  report(late);
  expect(happened).toContain('burned');
  expect(late).toEqual([]);
});

test('builds nothing as webs over things are burnt and cut', async ({ page }) => {
  test.setTimeout(600_000);
  const game = await open(page, `room=web&${PAUSED}`);

  // As in the shot: the brazier's web burns, and then he lets his torch fall and cuts the
  // reliquary's.
  const shot = SHOTS['web-bared'];
  if (!shot) throw new Error('There is no shot of the bared things');
  const { late, happened } = await play(game, {
    script: shot.script,
    until: shot.tick,
    every: 10,
  });

  report(late);
  expect(happened).toEqual(expect.arrayContaining(['bared', 'dropped']));
  expect(late).toEqual([]);
});

// Three are set alight by hand and a torch is thrown into the pile: things smoulder and catch by the
// heat, lights are shared and go on from one thing to another, and all that caught burns out and falls
// apart into its remains.
for (const [quality, query] of [
  ['high', PAUSED],
  ['low', LOW],
] as const) {
  test(`builds nothing as things catch, spread and burn out, ${quality} quality`, async ({
    page,
  }) => {
    test.setTimeout(900_000);
    const shot = SHOTS['fire-three'];
    if (!shot) throw new Error('There is no shot fire-three');
    const game = await open(page, `room=fire&${query}`);

    const { late, happened } = await play(game, {
      script: shot.script,
      // Long enough for the last of the pile to be burnt.
      until: shot.tick + 900,
      every: 20,
    });

    report(late);
    // The goblin beside the lone barrel stabs it, so a blow scatters one here too.
    expect(happened).toEqual(expect.arrayContaining(['ignited', 'scattered', 'fellApart']));
    const stages = await game.evaluate((hook) => hook.burnables()?.map(({ stage }) => stage));
    expect(stages?.filter((stage) => stage === 'burnt')).toHaveLength(7);
    expect(stages).not.toContain('burning');
    expect(late).toEqual([]);
  });
}

// He takes a flask of oil and throws it: with his torch out it lies, and he comes to it with light;
// with it lit it burns where it lands, and is burnt out.
for (const [quality, query] of [
  ['high', PAUSED],
  ['low', LOW],
] as const) {
  for (const name of ['oil-dark', 'oil-burnt']) {
    test(`builds nothing as a flask is thrown, ${name}, ${quality} quality`, async ({ page }) => {
      test.setTimeout(900_000);
      const shot = SHOTS[name];
      if (!shot) throw new Error(`There is no shot ${name}`);
      const game = await open(page, `room=fire&hud=1&${query}`);

      const { late, happened } = await play(game, {
        script: shot.script,
        until: shot.tick,
        every: 20,
      });

      report(late);
      expect(happened).toEqual(expect.arrayContaining(['took', 'threw', 'spilt']));
      expect(await game.evaluate((hook) => hook.pools()?.[0]?.pool)).toBe(name.slice(4));
      expect(late).toEqual([]);
    });
  }
}

// He holds his torch to the door in his hand, and it burns until it is open for good.
for (const [quality, query] of [
  ['high', PAUSED],
  ['low', LOW],
] as const) {
  test(`builds nothing as a door catches and burns through, ${quality} quality`, async ({
    page,
  }) => {
    test.setTimeout(900_000);
    const shot = SHOTS['doors-burnt'];
    if (!shot) throw new Error('There is no shot doors-burnt');
    const game = await open(page, `room=doors&hud=1&${query}`);

    const { late, happened } = await play(game, {
      script: shot.script,
      until: shot.tick,
      every: 30,
    });

    report(late);
    expect(happened).toEqual(expect.arrayContaining(['ignited', 'burntThrough']));
    expect(await game.evaluate((hook) => hook.doors()?.[0]?.fire?.stage)).toBe('burnt');
    expect(late).toEqual([]);
  });
}

// The Hunter lights an arrow at the torch and shoots a crate with it: its flame at his hand, in the
// air and in the crate, which catches, until the arrow is burnt out.
for (const [quality, query] of [
  ['high', PAUSED],
  ['low', LOW],
] as const) {
  test(`builds nothing as an arrow is lit, flies and burns, ${quality} quality`, async ({
    page,
  }) => {
    test.setTimeout(900_000);
    const shot = SHOTS['fire-arrow-struck'];
    if (!shot) throw new Error('There is no shot fire-arrow-struck');
    const game = await open(page, `room=fire&class=hunter&hud=1&${query}`);

    const { late, happened } = await play(game, {
      script: shot.script,
      until: shot.tick + 300,
      every: 20,
    });

    report(late);
    expect(happened).toEqual(expect.arrayContaining(['afflicted', 'loosed', 'struck']));
    // The crate that the arrow flew at.
    expect(await game.evaluate((hook) => hook.burnables()?.[13]?.stage)).toBe('burning');
    expect(late).toEqual([]);
  });
}

// The Rogue's shot of the pile: he puts its barrel out, which stands charred, and the crate beside it
// warms it until it catches again.
for (const [quality, query] of [
  ['high', PAUSED],
  ['low', LOW],
] as const) {
  test(`builds nothing as a thing is put out and catches again, ${quality} quality`, async ({
    page,
  }) => {
    test.setTimeout(900_000);
    const shot = SHOTS['fire-snuffed'];
    if (!shot) throw new Error('There is no shot fire-snuffed');
    const game = await open(page, `room=fire&class=rogue&${query}`);
    const barrel = () => game.evaluate((hook) => hook.burnables()?.[10]?.stage);

    const out = await play(game, { script: shot.script, until: shot.tick, every: 20 });
    expect(await barrel()).toBe('whole');
    const again = await play(game, {
      script: [],
      from: shot.tick + 1,
      until: shot.tick + 240,
      every: 10,
    });

    const late = [...out.late, ...again.late];
    report(late);
    expect(again.happened).toContain('putOut');
    expect(await barrel()).toBe('burning');
    expect(late).toEqual([]);
  });
}

// He is in the picture as he catches, as his light is lit, as he rolls and as he burns again.
for (const [quality, query] of [
  ['high', PAUSED],
  ['low', LOW],
] as const) {
  test(`builds nothing as the Warrior catches fire and rolls it out, ${quality} quality`, async ({
    page,
  }) => {
    test.setTimeout(900_000);
    const shot = SHOTS['burning-warrior'];
    if (!shot) throw new Error('There is no shot burning-warrior');
    const game = await open(page, `room=fire&hud=1&${query}`);

    const { late, happened } = await play(game, {
      script: [...shot.script, { at: shot.tick, command: { kind: 'dodge', character: WARRIOR } }],
      until: shot.tick + 30,
      every: 10,
    });

    report(late);
    expect(happened).toEqual(expect.arrayContaining(['afflicted', 'relieved', 'dodged']));
    expect(late).toEqual([]);
  });
}

test('builds nothing as an unlit torch is lit', async ({ page }) => {
  test.setTimeout(600_000);
  const game = await open(page, `room=catacomb&${PAUSED}`);

  // South of the slab, past the open tomb, and on to the dead torch in the middle of the room, as
  // the paths lead. He lights it between two blows of the goblin, which has come by then.
  const { late, happened } = await play(game, {
    script: [
      { at: 0, command: move(-0.514, 0.857) },
      { at: 13, command: move(-1, 0.002) },
      { at: 122, command: move(-0.801, -0.599) },
      { at: 159, command: move(0, 0) },
      { at: 162, command: { kind: 'aim', character: WARRIOR, x: 0, z: -1.55 } },
      { at: 265, command: interact },
    ],
    until: 375,
    every: 15,
  });

  report(late);
  expect(happened).toContain('kindled');
  expect(late).toEqual([]);
});

test('builds nothing as the Hunter draws on an enemy, sure of him and not', async ({ page }) => {
  test.setTimeout(600_000);
  const game = await open(page, `class=hunter&room=practice&${PAUSED}`);
  const aimAt = (z: number): Command => ({ kind: 'aim', character: WARRIOR, x: -1, z });
  const shoot: Command = { kind: 'use', character: WARRIOR, skill: 'quick-shot' };

  // The dummy stands 2 m before him: the ring under it is closed, and then, aimed at its edge,
  // in parts.
  const { late, happened } = await play(game, {
    script: [
      { at: 0, command: aimAt(0) },
      { at: 1, command: shoot },
      { at: 130, command: aimAt(0.28) },
      { at: 131, command: shoot },
    ],
    until: 190,
    every: 10,
  });

  report(late);
  expect(happened).toContain('loosed');
  expect(late).toEqual([]);
});

test('builds nothing as the Warrior takes the axe and strikes with it', async ({ page }) => {
  test.setTimeout(600_000);
  const game = await open(page, `room=practice&${PAUSED}`);
  const use = (skill: string): Command => ({ kind: 'use', character: WARRIOR, skill });

  // To the axe and back before the dummy, where each of its three skills reaches.
  const { late, happened } = await play(game, {
    script: [
      { at: 0, command: move(0, -1) },
      { at: 36, command: move(0, 0) },
      { at: 50, command: interact },
      { at: 90, command: use('axe') },
      { at: 150, command: move(0, 1) },
      { at: 184, command: move(-1, 0) },
      { at: 204, command: move(0, 0) },
      { at: 206, command: { kind: 'aim', character: WARRIOR, x: -1, z: 0 } },
      { at: 210, command: use('chop') },
      { at: 290, command: use('hamstring') },
      // After the dummy's stab of tick 384, which staggers him.
      { at: 420, command: use('sunder') },
    ],
    until: 500,
    every: 20,
  });

  report(late);
  expect(happened).toEqual(expect.arrayContaining(['took', 'wielded']));
  // The dummy strikes too, so a hit alone does not say that the axe was drawn striking.
  const struck = await game.evaluate(
    (hook, by) => hook.events().flatMap((e) => (e.kind === 'hit' && e.by === by ? [e.skill] : [])),
    WARRIOR,
  );
  expect(struck).toEqual(expect.arrayContaining(['chop', 'hamstring', 'sunder']));
  expect(late).toEqual([]);
});

test('builds nothing as the Rogue stabs, throws sand and poisons', async ({ page }) => {
  test.setTimeout(600_000);
  const game = await open(page, `class=rogue&room=practice&${PAUSED}`);
  const use = (skill: string): Command => ({ kind: 'use', character: WARRIOR, skill });

  // Up to the goblin, and then one skill after another.
  const { late, happened } = await play(game, {
    script: [
      { at: 0, command: move(-1, 0) },
      { at: 14, command: move(0, 0) },
      { at: 30, command: use('stab') },
      { at: 80, command: use('throw-sand') },
      { at: 120, command: use('poisoned-blade') },
      { at: 190, command: use('backstab') },
    ],
    until: 240,
    every: 10,
  });

  report(late);
  expect(happened).toEqual(expect.arrayContaining(['hit', 'afflicted']));
  expect(late).toEqual([]);
});

test('builds nothing as the Rogue drops his torch and takes up his dagger', async ({ page }) => {
  test.setTimeout(600_000);
  const game = await open(page, `class=rogue&room=doors&${PAUSED}`);

  const { late, happened } = await play(game, {
    script: [
      { at: 0, command: interact },
      { at: 60, command: move(-1, 0) },
      { at: 90, command: move(0, 0) },
      { at: 100, command: { kind: 'drop', character: WARRIOR } },
    ],
    until: 160,
    every: 10,
  });

  report(late);
  expect(happened).toEqual(expect.arrayContaining(['opened', 'dropped']));
  expect(late).toEqual([]);
});

test('builds nothing as the Hunter shoots, reloads, kicks and cuts', async ({ page }) => {
  test.setTimeout(600_000);
  const game = await open(page, `class=hunter&room=practice&${PAUSED}`);
  const use = (skill: string): Command => ({ kind: 'use', character: WARRIOR, skill });

  // A shot of each kind at the dummy, then up to it for the foot and the knife.
  const { late, happened } = await play(game, {
    script: [
      { at: 0, command: use('quick-shot') },
      { at: 75, command: use('crippling-bolt') },
      { at: 235, command: move(-1, 0) },
      { at: 249, command: move(0, 0) },
      { at: 255, command: use('kick') },
      { at: 305, command: use('knife') },
    ],
    until: 355,
    every: 10,
  });

  report(late);
  expect(happened).toEqual(expect.arrayContaining(['loosed', 'hit']));
  expect(late).toEqual([]);
});

test('builds nothing as the Hunter drops his torch and takes up his bow', async ({ page }) => {
  test.setTimeout(600_000);
  const game = await open(page, `class=hunter&room=doors&${PAUSED}`);

  const { late, happened } = await play(game, {
    script: [
      { at: 0, command: { kind: 'drop', character: WARRIOR } },
      { at: 60, command: { kind: 'use', character: WARRIOR, skill: 'aimed-shot' } },
    ],
    until: 160,
    every: 10,
  });

  report(late);
  expect(happened).toEqual(expect.arrayContaining(['dropped', 'loosed']));
  expect(late).toEqual([]);
});

test('builds nothing on a walk through a dungeon', async ({ page }) => {
  test.setTimeout(900_000);
  const nave = SHOTS['dungeon-nave'];
  if (!nave) throw new Error('There is no shot dungeon-nave');
  const game = await open(page, `dungeon=1&${PAUSED}`);

  // The way of the shot, but with the guards awake.
  const { late, happened } = await play(game, {
    script: nave.script,
    until: nave.tick,
    every: 240,
  });

  report(late);
  expect(happened).toContain('opened');
  expect(late).toEqual([]);
});

// The spare fires of the trial (`fires=`, docs/milestones/m8.md): each is lit where he can see it, and
// put out, the last lit first. A light that was not there to be seen at the load builds nothing.
for (const [quality, query] of [
  ['high', PAUSED],
  ['low', LOW],
] as const) {
  test(`builds nothing as three spare fires start and end, ${quality} quality`, async ({
    page,
  }) => {
    test.setTimeout(900_000);
    const game = await open(page, `dungeon=1&fires=3&${query}`);
    const { x, y, z } = await game.evaluate((hook) => {
      const at = hook.state().characters[0]?.position;
      if (!at) throw new Error('There is no player');
      return at;
    });
    // About the start of dungeon 1, over its floor, where he sees each.
    const places = [
      { x: x + 1.5, y: y + 1.25, z },
      { x: x - 0.5, y: y + 1.25, z: z + 1.5 },
      { x: x + 0.5, y: y + 1.25, z: z - 1.5 },
    ];
    const steps: readonly (readonly [spare: number, at: (typeof places)[number] | null])[] = [
      [0, places[0] ?? null],
      [1, places[1] ?? null],
      [2, places[2] ?? null],
      [2, null],
      [1, null],
      [0, null],
    ];

    const late: string[] = [];
    let from = 1;
    for (const [spare, at] of steps) {
      await game.evaluate((hook, [one, where]) => hook.fire(one, where), [spare, at] as const);
      const played = await play(game, { script: [], from, until: from + 29, every: 10 });
      late.push(...played.late);
      from += 30;
    }

    report(late);
    expect(late).toEqual([]);
  });
}

// A thing of a dungeon's pile, set alight by hand, warms its neighbour, and both burn out.
for (const [quality, query] of [
  ['high', PAUSED],
  ['low', LOW],
] as const) {
  test(`builds nothing as a pile of a dungeon burns from whole to burnt, ${quality} quality`, async ({
    page,
  }) => {
    test.setTimeout(900_000);
    const [whole, burning] = [SHOTS['dungeon-pile'], SHOTS['dungeon-pile-burning']];
    if (!whole || !burning) throw new Error('There are no shots of a pile');
    // The shot of the whole pile puts him beside it, and the script of the other lights it.
    const game = await open(page, `shot=dungeon-pile&${query}`);

    const { late, happened } = await play(game, {
      from: whole.tick + 1,
      script: burning.script,
      until: 1020,
      every: 30,
    });

    report(late);
    expect(happened).toContain('ignited');
    const stages = await game.evaluate((hook) => hook.burnables()?.map(({ stage }) => stage));
    expect(stages?.filter((stage) => stage === 'burnt')).toHaveLength(2);
    expect(stages).not.toContain('burning');
    expect(late).toEqual([]);
  });
}

test('builds nothing as a potion is taken from the floor and drunk', async ({ page }) => {
  test.setTimeout(900_000);
  const find = SHOTS['dungeon-find'];
  if (!find) throw new Error('There is no shot dungeon-find');
  const game = await open(page, `dungeon=12&${PAUSED}`);

  // The way of the shot, but with the guards awake. A blow reaches him soon after he is there, so he
  // takes the flask before it, and drinks between it and the next.
  const { late, happened } = await play(game, {
    script: [
      ...find.script,
      { at: find.tick + 52, command: interact },
      {
        at: find.tick + 130,
        command: { kind: 'use', character: WARRIOR, skill: 'healing-potion' },
      },
    ],
    until: find.tick + 260,
    every: 60,
  });

  report(late);
  expect(happened).toEqual(expect.arrayContaining(['took', 'hit', 'drank']));
  expect(late).toEqual([]);
});

// The dummy is the only foe of the room, so the fight ends with it: the hand takes what it held all
// the same, by its key, before the end screen shows and while it does.
for (const [when, pressed] of [
  ['before the end screen shows', 285],
  ['with the end screen up', 320],
] as const) {
  test(`builds nothing as a foe falls, and F takes what it held ${when}`, async ({ page }) => {
    test.setTimeout(600_000);
    // A paused game has the bars and the end screen only when it asks.
    const game = await open(page, `room=practice&hud=1&${PAUSED}`);
    const use = (skill: string): Command => ({ kind: 'use', character: WARRIOR, skill });
    /** The last of the finds of the room is the potion that the dummy holds. */
    const dropped = () => game.evaluate((hook) => hook.finds()?.at(-1));
    await play(game, { script: [], until: 1, every: 1 });
    expect(await dropped()).toBe(false);

    // Up to the goblin, and blows until it has fallen. It falls on tick 255.
    const fight = await play(game, {
      from: 2,
      script: [
        { at: 1, command: move(-1, 0) },
        { at: 14, command: move(0, 0) },
        { at: 20, command: use('overhead-smash') },
        { at: 140, command: use('cleave') },
        { at: 230, command: use('cleave') },
      ],
      until: pressed,
      every: 20,
    });

    report(fight.late);
    expect(fight.happened).toContain('died');
    expect(await dropped()).toBe(true);
    await expect(page.locator('#end')).toBeVisible({ visible: pressed > 300 });

    await page.keyboard.press('KeyF');
    const taking = await play(game, { from: pressed + 1, script: [], until: 380, every: 10 });

    report(taking.late);
    expect(taking.happened).toContain('took');
    expect(await dropped()).toBe(false);
    expect([...fight.late, ...taking.late]).toEqual([]);
  });
}

test('builds nothing in a running game, from ready to the first blow', async ({ page }) => {
  test.setTimeout(600_000);
  const game = await open(page, `fight=orc-brute&${QUERY}`);
  const readyAt = await game.evaluate((hook) => hook.ready);
  await expect(page.locator('#loading')).toBeHidden();
  // He runs towards the brute, which hears him, and stands there.
  await game.evaluate(
    async (hook, [run, stop]) => {
      const until = async (is: () => boolean): Promise<void> => {
        while (!is()) await new Promise(requestAnimationFrame);
      };
      await hook.play([run]);
      await until(() => hook.tick >= 90);
      await hook.play([stop]);
      await until(() => hook.events().some(({ kind }) => kind === 'hit'));
    },
    [move(-1, 0, 'run'), move(0, 0)] as const,
  );
  // And some frames more, on which he is seen lit up.
  await game.evaluate(async (hook) => {
    const from = hook.framesDrawn();
    while (hook.framesDrawn() < from + 5) await new Promise(requestAnimationFrame);
  });

  const late = await page.evaluate(
    (from) => (window.__builds ?? []).filter(({ at }) => at > from).map(({ what }) => what),
    readyAt,
  );
  report(late);
  expect(late).toEqual([]);
});

// The model browser changes the lights, the lamp, the act or state and the camera of a page of its
// own. The Warrior takes the axe and the Hunter his bows, which no other figure has, the barrel has
// flames that the other states have not, and the door stumps as well.
for (const [figure, query] of [
  ['warrior', PAUSED],
  ['warrior', LOW],
  ['hunter', PAUSED],
  ['barrel', PAUSED],
  ['door', PAUSED],
] as const) {
  const quality = query === LOW ? 'low quality' : 'high quality';
  test(`builds nothing as the model browser shows the ${figure} under every light, ${quality}`, async ({
    page,
  }) => {
    test.setTimeout(300_000);
    await countBuilds(page);
    const game = await openGame(page, `models=${figure}&${query}`);

    const late = await game.evaluate(async (hook) => {
      const readyAt = await hook.ready;
      const builds = window.__builds;
      const stage = hook.models;
      if (!builds || !stage) throw new Error('The page does not count, or shows no model');
      const found: string[] = [];
      let seen = 0;
      const draw = async (after: string): Promise<void> => {
        await hook.frame(hook.tick);
        for (const { at, what } of builds.slice(seen)) {
          if (at > readyAt) found.push(`${after}: ${what}`);
        }
        seen = builds.length;
      };
      for (const light of ['brazier', 'gloom', 'daylight', 'torch']) {
        stage.light(light);
        await draw(light);
        stage.lamp({ round: 200, height: 0.4, colour: '40ff60', percent: 200 });
        await draw(`${light} with the lamp`);
        stage.lamp({ round: 0, height: 4, colour: 'ff0000', percent: 10 });
        await draw(`${light} with the lamp moved`);
        stage.lamp(null);
        for (const { id } of stage.states) {
          stage.act(id);
          await draw(`${id} under ${light}`);
        }
      }
      // Each act at some of its moments under the torch, and each blow in plain daylight too.
      for (const [light, moments] of [
        ['torch', 4],
        ['daylight', 1],
      ] as const) {
        stage.light(light);
        for (const { id, ticks } of stage.acts) {
          stage.act(id);
          for (let i = 0; i < moments; i++) {
            stage.step(Math.floor(ticks / (moments + 1)));
            await draw(`${id} under ${light}`);
          }
        }
      }
      stage.turn(0.9, 0.3);
      stage.zoom(0.4);
      await draw('turned and near');
      stage.zoom(8);
      await draw('far off');
      return found;
    });

    expect(late).toEqual([]);
  });
}
