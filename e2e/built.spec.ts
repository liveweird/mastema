// Nothing is built once a run has begun (apps/game/src/render/built.ts): every shader and pipeline
// that the picture can need is there by `ready`, so that no first blow or first wound stalls a frame.
import { expect, type JSHandle, type Page } from '@playwright/test';

import { SHOTS } from '../apps/game/src/debug/shots';
import type { DebugHook } from '../apps/game/src/debug-hook';
import type { Command } from '../packages/sim/src/index';
import { countBuilds } from './builds';
import { openGame } from './game';
import { test } from './test';

// Hard and small shadows: which pipelines there are does not turn on them, and software is slow.
const QUERY = 'width=640&height=360&atlas=2048&off=soft&seed=1';
const PAUSED = `${QUERY}&paused=1`;

const WARRIOR = 0;

interface Play {
  /** What the player is told, and after how many ticks. */
  readonly script: readonly { readonly at: number; readonly command: Command }[];
  readonly until: number;
  /** A frame is drawn every so many ticks, and on each of the 5 after a hit. */
  readonly every: number;
}

interface Played {
  /** A line for each thing built after `ready`, with the tick and what happened before it. */
  readonly late: string[];
  /** The kinds of all that happened, to hold that the fight did what it was to show. */
  readonly happened: string[];
}

/** Plays a paused run through, frame by frame, and says what was built for those frames. */
const play = (game: JSHandle<DebugHook>, plan: Play): Promise<Played> =>
  game.evaluate(async (hook, { script, until, every }) => {
    const readyAt = await hook.ready;
    const builds = window.__builds;
    if (!builds) throw new Error('The page does not count: call countBuilds first');
    const late: string[] = [];
    let told = 0;
    let seen = 0;
    let dense = 0;
    let before = 0;
    for (let tick = 1; tick <= until; tick += 1) {
      const line = script[told];
      const command = line !== undefined && line.at < tick;
      if (!command && tick % every !== 0 && tick > dense && tick !== until) continue;
      // A command acts on the tick after it is given, as in a shot.
      for (let next = script[told]; next && next.at < tick; next = script[++told]) {
        await hook.run(next.at);
        await hook.play([next.command]);
      }
      await hook.frame(tick);
      const events = hook.events().filter((event) => event.tick > before);
      if (events.some(({ kind }) => kind === 'hit')) dense = tick + 5;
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
  }, plan);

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

test('builds nothing in a fight, from the first mark to sparks and an archer in a shaft', async ({
  page,
}) => {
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

test('builds nothing as a blow wounds his head and blurs the picture', async ({ page }) => {
  test.setTimeout(600_000);
  const game = await open(page, `fight=orc-brute&${PAUSED}`);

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
    await game.evaluate((hook) => hook.state().characters[0]?.effects.map(({ effect }) => effect)),
  ).toContain('head-wound');
  expect(late).toEqual([]);
});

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
      { at: 205, command: interact },
    ],
    until: 300,
    every: 15,
  });

  report(late);
  expect(happened).toContain('kindled');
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
