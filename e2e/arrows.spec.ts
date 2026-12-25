// Arrows in the picture: one in flight, one stuck in a wall in light and gone with the torches out,
// and the faint line of the archer's draw. Both goblins are held still, so that the test says when
// the archer shoots and where. The pictures are left in test-results/arrows/ for a person to look
// at.
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';

import { expect, type JSHandle, type Page } from '@playwright/test';

import type { DebugHook } from '../apps/game/src/debug-hook';
import { openGame } from './game';
import { test } from './test';

const FIGHT = 'fight=skirmisher-and-archer&seed=1&width=640&height=360&paused=1&atlas=2048';
const WARRIOR = 0;
const SKIRMISHER = 1;
const ARCHER = 2;
/** From here the Warrior sees the wall, and in the dark is too far off to. */
const HIS_PLACE = { x: 4, z: -2 };
/** Where he looks: the archer and the wall are both in his sight. */
const HIS_EYES = { x: -5, z: -3 };
/** Where the archer shoots from, by a torch and on the screen. */
const ITS_PLACE = { x: -5, z: 3 };
/** The north wall by a torch: the camera sees its face. */
const IN_THE_WALL = { x: -1, z: -7 };

/** The ticks of the pictures of one run: they are the same for every run. */
interface Volley {
  /** On which the line of the first draw, and the first arrow in flight, show. */
  readonly drawing: number;
  readonly flying: number;
  /** On which an arrow has stuck for a while, and its place among the arrows. */
  readonly stuck: number;
  readonly arrow: number;
}

const picturePath = (name: string): string =>
  resolve(import.meta.dirname, '../test-results/arrows', `${name}.png`);

/**
 * Runs to a tick, the Warrior and the archer walking to their places and nothing that the goblins'
 * brains ask for done. The archer keeps its aim on the wall, and draws on the ticks that are named.
 */
function runTo(game: JSHandle<DebugHook>, to: number, shots: readonly number[]): Promise<void> {
  return game.evaluate(
    async (hook, { to, shots, ids, places, wall, eyes }) => {
      const [warrior, skirmisher, archer] = ids;
      /** A walk to a place that ends there. */
      const towards = (character: number, place: { x: number; z: number }) => {
        const at = hook.state().characters[character]?.position;
        if (!at) throw new Error('Somebody is missing');
        const [x, z] = [place.x - at.x, place.z - at.z];
        const there = Math.hypot(x, z) < 0.05;
        return {
          kind: 'move',
          character,
          x: there ? 0 : x,
          z: there ? 0 : z,
          pace: 'walk',
        } as const;
      };
      const still = (character: number) =>
        [
          { kind: 'guard', character, up: false },
          // There is no such skill: it takes the place of whatever its brain asked for.
          { kind: 'use', character, skill: 'none' },
        ] as const;
      while (hook.tick < to) {
        await hook.play([
          towards(warrior, places.his),
          { kind: 'aim', character: warrior, x: eyes.x, z: eyes.z },
          { kind: 'move', character: skirmisher, x: 0, z: 0, pace: 'walk' },
          ...still(skirmisher),
          towards(archer, places.its),
          { kind: 'aim', character: archer, x: wall.x, z: wall.z },
          ...still(archer),
          ...(shots.includes(hook.tick)
            ? [{ kind: 'use', character: archer, skill: 'goblin-shot' } as const]
            : []),
        ]);
        await hook.run(hook.tick + 1);
      }
    },
    {
      to,
      shots,
      ids: [WARRIOR, SKIRMISHER, ARCHER] as const,
      places: { his: HIS_PLACE, its: ITS_PLACE },
      wall: IN_THE_WALL,
      eyes: HIS_EYES,
    },
  );
}

/** The first shot, when both are in their places, and the next ones after its cooldown. */
const SHOTS = Array.from({ length: 12 }, (_, shot) => 120 + 120 * shot);

/** Finds the ticks of a volley: shot after shot until one stays whole in the wall. */
async function volley(game: JSHandle<DebugHook>): Promise<Volley> {
  for (const shot of SHOTS) {
    await runTo(game, shot + 115, SHOTS);
    const events = await game.evaluate((hook) => hook.events());
    const struck = events.findLast(
      (event) => event.kind === 'struck' && !event.broke && event.tick > shot,
    );
    if (struck?.kind !== 'struck') continue;
    const loosed = events.find((event) => event.kind === 'loosed');
    if (!loosed) throw new Error('Nothing was loosed');
    return {
      drawing: (SHOTS[0] ?? 0) + 30,
      // Past the pier that hides the first metres of its way from him.
      flying: loosed.tick + 18,
      stuck: shot + 115,
      arrow: struck.arrow,
    };
  }
  throw new Error('No arrow stayed whole');
}

/** The canvas at a tick of the volley, reached from the start. */
async function shoot(
  page: Page,
  game: JSHandle<DebugHook>,
  tick: number,
  name: string,
): Promise<Buffer> {
  await runTo(game, tick, SHOTS);
  await game.evaluate((hook, to) => hook.frame(to), tick);
  return page.locator('#view').screenshot({ path: picturePath(name) });
}

const arrowsOf = (game: JSHandle<DebugHook>) => game.evaluate((hook) => hook.arrows() ?? []);

test.beforeAll(async () => {
  await mkdir(resolve(import.meta.dirname, '../test-results/arrows'), { recursive: true });
});

test('draws the line of a draw, an arrow in flight and one stuck in a wall, unless switched off', async ({
  page,
}) => {
  test.setTimeout(240_000);
  const ticks = await volley(await openGame(page, FIGHT));

  const pictures = async (name: string, off: string) => {
    const game = await openGame(page, `${FIGHT}${off}`);
    const drawing = await shoot(page, game, ticks.drawing, `${name}-drawing`);
    const flying = await shoot(page, game, ticks.flying, `${name}-flying`);
    const inFlight = (await arrowsOf(game)).filter(({ state }) => state === 'flight');
    const stuck = await shoot(page, game, ticks.stuck, `${name}-stuck`);
    return { drawing, flying, stuck, inFlight, arrow: (await arrowsOf(game))[ticks.arrow] };
  };
  const all = await pictures('all', '');
  const noArrows = await pictures('off-arrows', '&off=arrows');
  const noLine = await pictures('off-aim', '&off=aim');

  expect(all.inFlight.map(({ drawn }) => drawn)).toEqual([true]);
  expect(all.arrow).toMatchObject({ state: 'stuck', drawn: true });
  expect(noArrows.arrow).toMatchObject({ state: 'stuck', drawn: false });
  // Each switch takes its own thing out of the picture and nothing else.
  expect(all.drawing.equals(noLine.drawing)).toBe(false);
  expect(all.drawing.equals(noArrows.drawing)).toBe(true);
  expect(all.flying.equals(noArrows.flying)).toBe(false);
  expect(all.flying.equals(noLine.flying)).toBe(true);
  expect(all.stuck.equals(noArrows.stuck)).toBe(false);
  expect(all.stuck.equals(noLine.stuck)).toBe(true);
});

test('loses the arrow in the wall when the torches are out', async ({ page }) => {
  test.setTimeout(240_000);
  const game = await openGame(page, FIGHT);
  const ticks = await volley(game);
  await game.evaluate((hook, to) => hook.frame(to), ticks.stuck);
  const lit = (await arrowsOf(game))[ticks.arrow];
  await page.locator('#view').screenshot({ path: picturePath('stuck-in-light') });
  expect(lit).toMatchObject({ state: 'stuck', drawn: true });

  // Both torches of the room, by the panel: a light takes its new numbers at a restart.
  await page.keyboard.press('Backquote');
  await page.getByRole('button', { name: 'light-sources (next restart)' }).click();
  await page.getByRole('button', { name: 'torch' }).click();
  const brightness = page.getByRole('textbox', { name: 'brightness', exact: true });
  await brightness.fill('0');
  await brightness.press('Enter');
  await page.getByRole('button', { name: 'Restart, same seed' }).click();
  await page.keyboard.press('Backquote');
  await expect(page.locator('#overlay')).toBeHidden();

  await shoot(page, game, ticks.stuck, 'stuck-torches-out');

  // The same arrow lies in the same place, and nothing of it is drawn.
  const dark = (await arrowsOf(game))[ticks.arrow];
  expect(dark).toEqual({ ...lit, drawn: false });
});
