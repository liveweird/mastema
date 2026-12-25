import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { expect, type Page } from '@playwright/test';

import type { CharacterState } from '../apps/game/src/debug-hook';
import { openGame } from './game';
import { test } from './test';

// A fight of several: what the overlay shows of it, and the figures that the benchmark puts in.

const WARRIOR = 0;

const { courage } = JSON.parse(
  readFileSync(
    resolve(import.meta.dirname, '../content/personalities/goblin-skirmisher.json'),
    'utf8',
  ),
) as { courage: number };

declare global {
  interface Window {
    /** The texts written on the overlay's canvas, with their height on it in shares of it. */
    written: { text: string; down: number }[];
  }
}

/** The overlay is a canvas, so this listens to what is written on it. */
async function listen(page: Page): Promise<void> {
  await page.addInitScript(() => {
    window.written = [];
    const context = CanvasRenderingContext2D.prototype;
    // Kept to be called on the canvas that asks, below.
    const fill = Reflect.get(context, 'fillText') as (
      this: CanvasRenderingContext2D,
      ...line: [string, number, number]
    ) => void;
    context.fillText = function (text, x, y) {
      if (this.canvas.id === 'overlay') {
        window.written.push({ text, down: y / this.canvas.height });
      }
      fill.call(this, text, x, y);
    };
  });
}

const waypointsOf = ({ brain }: CharacterState): number => brain.decision?.waypoints.length ?? 0;

test('shows for each enemy of a fight of several whom it attends to, its part and why, its fear, its way and the call it heeds', async ({
  page,
}) => {
  await listen(page);
  const game = await openGame(page, 'fight=three-skirmishers&width=640&height=360&paused=1&seed=1');
  await game.evaluate((hook) => hook.frame(1));
  await page.keyboard.press('Backquote');
  await expect(page.getByRole('button', { name: 'Mastema tuning' })).toBeVisible();

  /**
   * Runs on until a goblin is as `wanted`, and gives the state of that tick and what the overlay
   * writes of it.
   */
  const until = (wanted: 'heeds' | 'goes round') =>
    game.evaluate(
      async (hook, { wanted, warrior }) => {
        const is = (): boolean =>
          hook.state().characters.some(({ id, brain, senses }) => {
            if (id === warrior) return false;
            if (wanted === 'goes round') return (brain.decision?.waypoints.length ?? 0) > 0;
            const known = senses.others[warrior];
            return known?.sense === 'sign' && known.heeds > hook.tick;
          });
        while (!is()) {
          if (hook.tick > 900) throw new Error(`None of them ever ${wanted}`);
          // He walks south, and after two seconds west: one of them finds him first, and calls.
          if (hook.tick >= 120)
            await hook.play([{ kind: 'move', character: warrior, x: -1, z: 0, pace: 'walk' }]);
          await hook.run(hook.tick + 1);
        }
        window.written = [];
        await hook.frame(hook.tick);
        return { ...hook.state(), written: window.written };
      },
      { wanted, warrior: WARRIOR },
    );

  await game.evaluate(
    (hook, id) => hook.play([{ kind: 'move', character: id, x: 0, z: 1, pace: 'walk' }]),
    WARRIOR,
  );
  for (const wanted of ['heeds', 'goes round'] as const) {
    const { tick, characters, written } = await until(wanted);
    const texts = written.map(({ text }) => text);
    // All of it is on the canvas.
    const summary = written.filter(({ text }) => / attends to |^fear |^heeds /.test(text));
    expect(Math.max(...summary.map(({ down }) => down))).toBeLessThan(1);
    for (const { id, brain, senses } of characters.slice(1)) {
      const { decision } = brain;
      if (!decision) throw new Error('A goblin decides');
      const whom = decision.stage === 'unaware' ? 'nobody' : 'warrior #0';
      const at = texts.indexOf(`goblin-skirmisher #${String(id)} attends to ${whom}`);
      expect(at, `goblin ${String(id)} at tick ${String(tick)}`).toBeGreaterThanOrEqual(0);
      const [part, fear, call] = texts.slice(at + 1, at + 4);
      const { role, roleWhy, flees } = decision;
      const plays = decision.stage === 'alerted' && !flees && roleWhy !== '';
      expect(part).toBe(plays ? `${role}: ${roleWhy}` : 'no part');
      expect(fear).toBe(
        `fear ${decision.fear.toFixed(2)}, courage ${courage.toFixed(2)}${decision.flees ? ', flees' : ''}` +
          ` · waypoints: ${String(decision.waypoints.length)}`,
      );
      const known = senses.others[WARRIOR];
      if (known?.sense === 'sign' && known.heeds > tick) {
        expect(call).toBe(`heeds a call for ${String(known.heeds - tick)} ticks more`);
      } else {
        expect(call ?? '').not.toMatch(/^heeds/);
      }
    }
    if (wanted === 'goes round') {
      expect(characters.slice(1).some((each) => waypointsOf(each) > 0)).toBe(true);
    }
  }
});

test('puts figures into a fight for the benchmark, up to as many as asked', async ({ page }) => {
  await page.goto('/?fight=three-skirmishers&bench=1&crowd=8&width=320&height=180');
  await page.waitForFunction(() => window.__mastema !== undefined);
  await expect(page.locator('#bench')).toContainText('Measuring');
  // Long enough for them all to be drawn, at their posts and on their way.
  await page.waitForFunction(() => (window.__mastema?.tick ?? 0) >= 30);

  const characters = await page.evaluate(() => window.__mastema?.state().characters);

  expect(characters?.map(({ character }) => character)).toEqual([
    'warrior',
    ...Array<string>(7).fill('goblin-skirmisher'),
  ]);
});
