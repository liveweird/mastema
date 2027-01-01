import { readFileSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

import { expect, type Page } from '@playwright/test';
import { build } from 'vite';

import { SOUND_NAMES, type SoundName } from '../apps/game/src/audio/sounds';
import { measure, type Measures, wavOf } from './sound-measures';
import { test } from './test';

// Nobody can listen here. So every sound is rendered offline, as the game builds it, and judged by
// numbers. The files are left in test-results/sounds/ for a person to hear.

const RATE = 48_000;
/** These have to be told apart with the eyes shut. */
const TOLD_APART: readonly SoundName[] = [
  'hit',
  'block',
  'parry',
  'guardBreak',
  'callStab',
  'callLunge',
  'wound',
  'bandage',
  'drink',
  'find',
  'whirlwind',
  'holdGround',
  'bowDraw',
  'bowLoose',
  'arrowStone',
  'arrowBody',
  'arrowShield',
  'torchFall',
  'quench',
  'kindle',
  'scorch',
  'alight',
  'smother',
  'shout',
  'roar',
  'shriek',
  'landing',
  'doorOpen',
  'doorShut',
  'doorForced',
  'webCut',
  'webBurn',
  'catchFire',
  'crackle',
  'treasure',
  'grate',
  'sand',
  'grit',
  'venom',
  'crossbowLoose',
  'crossbowReload',
  'kick',
  'knifeStroke',
  'flint',
];
/** How long a door takes to slide, in content/feel. */
const SLIDE = JSON.parse(
  readFileSync(resolve(import.meta.dirname, '../content/feel/standard.json'), 'utf8'),
) as { door: { slide: number } };
/** As far apart as two numbers have to be to count as different, one as a share of the other. */
const CLEARLY = 1.3;

/** Opens an empty page that can render the sounds. */
async function openRenderer(page: Page): Promise<void> {
  const built = await build({
    configFile: false,
    logLevel: 'silent',
    build: {
      write: false,
      minify: false,
      lib: {
        entry: resolve(import.meta.dirname, 'sounds-page.ts'),
        formats: ['iife'],
        name: 'rendering',
      },
    },
  });
  const bundle = [built].flat()[0];
  // Only a watched build would give anything else.
  if (!bundle || !('output' in bundle)) {
    throw new Error('The page of sounds was not built');
  }
  await page.addScriptTag({ content: bundle.output[0].code });
}

const render = (page: Page, name: SoundName): Promise<number[]> =>
  page.evaluate(
    (sound) =>
      (
        window as unknown as { rendering: { renderSound: (of: string) => Promise<number[]> } }
      ).rendering.renderSound(sound),
    name,
  );

const differ = (a: number, b: number): boolean => Math.max(a, b) / Math.min(a, b) >= CLEARLY;

test('renders every sound, none silent, clipped or too long, and the signals told apart', async ({
  page,
}) => {
  await openRenderer(page);
  const folder = resolve(import.meta.dirname, '../test-results/sounds');
  await mkdir(folder, { recursive: true });

  const measured = new Map<SoundName, Measures>();
  for (const name of SOUND_NAMES) {
    const samples = await render(page, name);
    await writeFile(resolve(folder, `${name}.wav`), wavOf(samples, RATE));
    measured.set(name, measure(samples, RATE));
  }

  console.table(
    Object.fromEntries(
      [...measured].map(([name, { peak, length, centroid, loudestAt, half, most, bursts }]) => [
        name,
        {
          peak: peak.toFixed(2),
          'length s': length.toFixed(2),
          'centroid Hz': Math.round(centroid),
          'loudest at s': loudestAt.toFixed(3),
          'half by s': half.toFixed(3),
          '90 % by s': most.toFixed(3),
          bursts,
        },
      ]),
    ),
  );

  for (const [name, { peak, length }] of measured) {
    expect(peak, name).toBeGreaterThan(0.02);
    expect(peak, name).toBeLessThan(0.99);
    expect(length, name).toBeGreaterThan(0.02);
    expect(length, name).toBeLessThanOrEqual(1.2);
  }

  const alike: string[] = [];
  for (const [index, first] of TOLD_APART.entries()) {
    for (const second of TOLD_APART.slice(index + 1)) {
      const a = measured.get(first);
      const b = measured.get(second);
      if (!a || !b) throw new Error('A sound was not measured');
      const ways = [
        differ(a.length, b.length) && 'length',
        differ(a.centroid, b.centroid) && 'brightness',
        (differ(a.half, b.half) || differ(a.most, b.most) || a.bursts !== b.bursts) && 'envelope',
      ].filter(Boolean);
      console.log(`${first} and ${second} differ in ${ways.join(', ')}`);
      if (ways.length < 2) alike.push(`${first} and ${second}`);
    }
  }
  expect(alike).toEqual([]);
});

test('lets a door shut with its thud as the leaves meet, deep and short of the next work', async ({
  page,
}) => {
  await openRenderer(page);
  const rendered = async (name: SoundName) => measure(await render(page, name), RATE);
  const shut = await rendered('doorShut');
  const open = await rendered('doorOpen');
  const forced = await rendered('doorForced');
  const parry = await rendered('parry');

  // The thud comes as the leaves meet, after the scrape of their slide.
  expect(shut.loudestAt).toBeGreaterThanOrEqual(SLIDE.door.slide - 0.01);
  expect(shut.loudestAt).toBeLessThanOrEqual(SLIDE.door.slide + 0.04);
  // Wood and stone under the iron: far lower than steel on steel.
  for (const door of [shut, open, forced]) expect(door.centroid).toBeLessThan(parry.centroid / 2);
});

test('lifts a treasure quietly and dully, and lets the grate sound heavier and longer', async ({
  page,
}) => {
  await openRenderer(page);
  const rendered = async (name: SoundName) => measure(await render(page, name), RATE);
  const treasure = await rendered('treasure');
  const grate = await rendered('grate');
  const hit = await rendered('hit');
  const parry = await rendered('parry');

  // A small old thing off stone: quieter than a blow, and no bright chime.
  expect(treasure.peak).toBeLessThan(hit.peak / 2);
  expect(treasure.length).toBeLessThan(0.6);
  // Old iron, not the ring of a blade.
  for (const sound of [treasure, grate]) expect(sound.centroid).toBeLessThan(parry.centroid / 2);
  expect(grate.length).toBeGreaterThan(2 * treasure.length);
});

test('keeps a Backstab quiet, and lets sand hiss high and dry', async ({ page }) => {
  await openRenderer(page);
  const rendered = async (name: SoundName) => measure(await render(page, name), RATE);
  const hit = await rendered('hit');
  const death = await rendered('death');
  const swing = await rendered('swing');
  const windup = await rendered('windup');

  // Each of the quiet ones against the loud one that it stands for.
  for (const [quiet, loud] of [
    [await rendered('hushedReady'), windup],
    [await rendered('hushedSwing'), swing],
    [await rendered('hushedHit'), hit],
    [await rendered('hushedDeath'), death],
  ] as const) {
    expect(quiet.peak).toBeLessThan(loud.peak / 2);
  }
  expect((await rendered('sand')).centroid).toBeGreaterThan(2 * hit.centroid);
});

// What the enemies hear by the rules must not be softer than what they do not: a kick and a knife
// against his bow, which is quiet, and his crossbow, which harms nobody by its skill.
test('lets the Hunter’s blows be louder than his shots', async ({ page }) => {
  await openRenderer(page);
  const peakOf = async (name: SoundName) => measure(await render(page, name), RATE).peak;
  const bow = JSON.parse(
    readFileSync(new URL('../content/feel/standard.json', import.meta.url), 'utf8'),
  ) as { readonly sound: { readonly quietDraw: number } };
  const shots = [
    (await peakOf('bowDraw')) * bow.sound.quietDraw,
    (await peakOf('bowLoose')) * bow.sound.quietDraw,
    await peakOf('crossbowLoose'),
    await peakOf('crossbowReload'),
    await peakOf('crossbowNock'),
  ];
  for (const blow of [await peakOf('kick'), await peakOf('knifeStroke')]) {
    for (const shot of shots) expect(blow).toBeGreaterThan(shot);
  }
});
