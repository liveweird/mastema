import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { chromium } from 'playwright';
import sharp from 'sharp';

import { createIO } from '../gltf.mjs';

const root = join(import.meta.dirname, '../../..');
const baseUrl = process.env.MASTEMA_URL ?? 'http://127.0.0.1:5180/';
const smokeOnly = process.argv.includes('--smoke');
const lean = process.argv.includes('--lean');
const output = join(root, 'reports/goblin-v2/shots');
const viewport = { width: 640, height: 480 };
const actor = 'goblin-skirmisher';
const stand = { x: -2, y: 0, z: 1.7 };
const local = join(root, 'tools/assets/local');
const runtime = join(local, 'runtime/characters');
const hasLocalWarrior = existsSync(join(local, 'warrior.glb'));
const models = await Promise.all(
  [
    { name: actor, path: join(runtime, actor + '.glb') },
    hasLocalWarrior
      ? { name: 'warrior', path: join(runtime, 'warrior.glb') }
      : { name: 'knight', path: join(root, 'tools/assets/stock/characters/knight.glb') },
  ].map(async ({ name, path }) => {
    const bytes = await readFile(path);
    if (name === actor) {
      const model = await (await createIO()).readBinary(bytes);
      assert.equal(
        model.getRoot().getExtras().source,
        'goblin-v2-low.glb',
        'Activate Goblin V2 and run make assets before capturing',
      );
    }
    return { name, bytes };
  }),
);
const look = JSON.parse(await readFile(join(root, 'content/looks/goblin-skirmisher.json'), 'utf8'));

const poses = [
  { name: 'front', title: 'Knife and buckler', camera: [2.77, 0.39, 1.94] },
  { name: 'back', title: 'Rear view', camera: [-2.4, 0.68, -2.44] },
  {
    name: 'guard',
    title: 'Shield guard',
    camera: [1.12, 0.75, 3.17],
    clip: look.clips.guard.clip,
    time: look.clips.guard.to,
  },
  {
    name: 'stab',
    title: 'Knife stab',
    camera: [0.26, 0.82, 3.41],
    clip: look.strikes.find(({ skill }) => skill === 'goblin-stab').clip,
    time: 0.41,
  },
  {
    name: 'run',
    title: 'Running',
    camera: [1.12, 0.92, 3.17],
    clip: look.clips.run.clip,
    time: 0.33,
  },
  ...(look.clips.throw
    ? [
        {
          name: 'throw',
          title: 'Throwing animation',
          camera: [1.01, 1.18, 3.17],
          clip: look.clips.throw.clip,
          time: 0.53,
        },
      ]
    : []),
];

function track(page) {
  const errors = [];
  const fetched = new Map(models.map(({ name }) => [name, []]));
  let library;
  const recordError = (error) => {
    errors.push(error);
    console.error(error);
  };
  page.on('pageerror', (error) => recordError(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') recordError(message.text());
  });
  page.on('response', (response) => {
    const url = new URL(response.url());
    if (url.pathname.endsWith('/playcanvas.js')) library = response.url();
    if (url.searchParams.has('import') || url.searchParams.has('url')) return;
    for (const { name, bytes } of models) {
      if (!new RegExp(`/${name}(?:-[\\w-]+)?\\.glb$`).test(url.pathname)) continue;
      fetched.get(name).push(
        response.body().then(
          (body) => response.ok() && body.equals(bytes),
          (error) => {
            recordError(`${name} body could not be read: ${error.message}`);
            return false;
          },
        ),
      );
    }
  });
  return {
    recordError,
    library: () => library,
    async verify() {
      assert.deepEqual(errors, [], 'Browser errors');
      for (const [name, checks] of fetched) {
        assert(checks.length > 0, `The browser never requested ${name}`);
        assert((await Promise.all(checks)).every(Boolean), `Wrong GLB served for ${name}`);
      }
    },
  };
}

async function open(page, query) {
  const url = new URL(baseUrl);
  url.search = new URLSearchParams({
    width: viewport.width,
    height: viewport.height,
    seed: '1',
    paused: '1',
    atlas: '1024',
    off: ['soft', 'occlusion', ...(lean ? ['shadows', 'fog', 'bloom'] : [])].join(','),
    ...query,
  });
  await page.goto(url.href, { timeout: 120000 });
  await page.waitForFunction(() => globalThis.__mastema != null, null, { timeout: 120000 });
  await page.waitForFunction(
    async () => {
      const hook = globalThis.__mastema;
      if (!hook) return false;
      await hook.ready;
      return true;
    },
    null,
    { timeout: 180000 },
  );
}

async function seenEquipment(page, tracker, expectWarrior = true) {
  const library = tracker.library();
  assert(library, 'Vite did not load PlayCanvas. Run against the development server.');
  const equipment = await page.evaluate(async (url) => {
    const { AppBase } = await import(url);
    const root = AppBase.getApplication()?.root;
    const skirmisher = root?.findByName('goblin-skirmisher');
    const warrior = root?.findByName('warrior');
    const attachment = (figure, name) => {
      const node = figure?.findByName(name);
      return {
        parent: node?.parent?.name,
        visible: Boolean(
          figure?.enabled &&
          node?.enabled &&
          node
            .findComponents('render')
            .some((part) => part.enabled && part.meshInstances.some((mesh) => mesh.visible)),
        ),
      };
    };
    return {
      knife: attachment(skirmisher, 'Knife'),
      buckler: attachment(skirmisher, 'Buckler'),
      warriorSword: attachment(warrior, '1H_Sword'),
    };
  }, library);
  assert.deepEqual(equipment.knife, { parent: 'handslot.r', visible: true });
  assert.deepEqual(equipment.buckler, { parent: 'handslot.l', visible: true });
  if (expectWarrior) assert(equipment.warriorSword.visible, 'The Warrior is missing his sword');
}

async function duel(browser) {
  const page = await browser.newPage({ viewport });
  const tracker = track(page);
  try {
    await open(page, { room: 'duel', class: 'warrior', hud: '1' });
    const frame = await page.evaluate(async () => {
      const game = globalThis.__mastema;
      // Round the pier, then hold still once a real goblin attack is visible.
      await game.play([
        { kind: 'aim', character: 0, x: -4, z: -3.5 },
        { kind: 'move', character: 0, x: -1, z: 0.15, pace: 'walk' },
      ]);
      await game.frame(214);
      let action = game.state().characters[1].combat.action;
      let share = game.shown()?.[1]?.share ?? 0;
      while ((action !== 'attack' || share <= 0) && game.tick < 360) {
        await game.run(game.tick + 1);
        const [warrior, goblin] = game.state().characters;
        if (goblin.combat.action !== 'attack' || !warrior.senses.others[1]?.seen) continue;
        await game.frame(game.tick);
        action = goblin.combat.action;
        share = game.shown()?.[1]?.share ?? 0;
      }
      return { tick: game.tick, action, share };
    });
    assert.equal(frame.action, 'attack', 'The goblin never attacked in the duel');
    assert(frame.share > 0, 'The game did not draw the attacking goblin');
    await seenEquipment(page, tracker);
    await page.screenshot({ path: join(output, 'duel.png') });
    const combat = await page.evaluate(async () => {
      const game = globalThis.__mastema;
      const goblinSkill = (skill) => skill === 'goblin-stab' || skill === 'goblin-lunge';
      const landed = () =>
        game
          .events()
          .find((event) => event.kind === 'hit' && event.by === 1 && goblinSkill(event.skill));
      await game.play([{ kind: 'move', character: 0, x: 0, z: 0, pace: 'walk' }]);
      while (!landed() && game.tick < 660 && !game.state().characters[0].dead) {
        const [, goblin] = game.state().characters;
        await game.play([
          { kind: 'aim', character: 0, x: goblin.position.x, z: goblin.position.z },
        ]);
        await game.run(game.tick + 12);
      }
      const attack = game
        .events()
        .find(
          (event) =>
            event.kind === 'committed' && event.character === 1 && goblinSkill(event.skill),
        );
      return { attack, hit: landed() };
    });
    assert(combat.attack || combat.hit, 'Neither knife attack committed in the duel');
    console.log(`Duel at tick ${frame.tick}`, combat);
    await tracker.verify();
  } finally {
    await page.close();
  }
}

async function rewrite(page, tracker, pattern, anchor, replace) {
  await page.route(pattern, async (route) => {
    try {
      const response = await route.fetch();
      const source = await response.text();
      assert(source.includes(anchor), `Inspection hook moved: ${anchor}`);
      await route.fulfill({ response, body: source.replace(anchor, replace) });
    } catch (error) {
      tracker.recordError(error.message);
      await route.abort();
    }
  });
}

async function portraits(browser) {
  const page = await browser.newPage({ viewport });
  const tracker = track(page);
  try {
    // Keep portrait overrides in this browser page. The duel uses the normal game.
    await rewrite(
      page,
      tracker,
      /\/render\/camera\.ts(?:\?|$)/,
      'out.target.x = at.x;',
      `
      const review = window.goblinReview;
      if (review) {
        const { position: { x, y, z }, camera: [dx, dy, dz] } = review;
        Object.assign(out.target, { x, y: y + 0.57, z });
        Object.assign(out.eye, { x: x + dx, y: y + 0.57 + dy, z: z + dz });
        return out;
      }
      out.target.x = at.x;
      `,
    );
    await rewrite(
      page,
      tracker,
      /\/characters\/figures\.ts(?:\?|$)/,
      'startle(figure.root, start);',
      `
      const review = window.goblinReview;
      if (review && warm === null) {
        figure.root.enabled = figure.root.name === 'goblin-skirmisher';
        const p = review.position;
        if (figure.root.enabled) figure.root.setLocalPosition(p.x,p.y,p.z);
      }
      startle(figure.root, start);
      `,
    );
    await rewrite(
      page,
      tracker,
      /\/characters\/rig\.ts(?:\?|$)/,
      'whole.get(clip)?.poseAt(time);',
      `
      const review = window.goblinReview;
      if (review?.clip && look.id === 'goblin-skirmisher') {
        const posed = whole.get(review.clip);
        if (!posed) throw new Error('Missing inspection animation ' + review.clip);
        clip = review.clip;
        time = review.time;
        stride = null;
        twist = 0;
        sneaking = false;
        start = 0;
      }
      whole.get(clip)?.poseAt(time);
      `,
    );
    const off = ['soft', 'occlusion', 'noticed', ...(lean ? ['shadows', 'fog', 'bloom'] : [])];
    await open(page, { fight: 'line-up', off: off.join(',') });
    for (const pose of [
      ...poses,
      {
        name: 'lunge',
        camera: [0.3, 1.08, 3.8],
        clip: look.strikes.find((s) => s.skill === 'goblin-lunge').clip,
        time: 0.4,
      },
      { name: 'fallen', camera: [-2.67, 0.65, 2.1], clip: look.clips.death.clip, time: 0.8 },
      { name: 'recovered', camera: [2.77, 0.39, 1.94], clip: look.clips.idle.clip, time: 0.1 },
    ]) {
      await page.evaluate(
        async (view) => {
          globalThis.goblinReview = view;
          await globalThis.__mastema.frame(12);
        },
        { ...pose, position: stand },
      );
      await seenEquipment(page, tracker, false);
      await page
        .locator('canvas')
        .first()
        .screenshot({ path: join(output, `${pose.name}.png`) });
    }
    await tracker.verify();
  } finally {
    await page.close();
  }

  const columns = 3;
  const tile = { width: 420, height: 336 };
  const captionHeight = 28;
  const composites = await Promise.all(
    poses.map(async ({ name, title }, i) => {
      const left = (i % columns) * tile.width;
      const top = Math.floor(i / columns) * (tile.height + captionHeight);
      const input = await sharp(join(output, name + '.png'))
        .resize(tile)
        .png()
        .toBuffer();
      const caption = Buffer.from(
        `<svg width="${tile.width}" height="${captionHeight}" xmlns="http://www.w3.org/2000/svg"><rect width="100%" height="100%" fill="#211915"/><text x="12" y="19" font-family="sans-serif" font-size="14" fill="#e1cfb5">${title}</text></svg>`,
      );
      return [
        { input, left, top },
        { input: caption, left, top: top + tile.height },
      ];
    }),
  );
  await sharp({
    create: {
      width: columns * tile.width,
      height: Math.ceil(poses.length / columns) * (tile.height + captionHeight),
      channels: 3,
      background: '#211915',
    },
  })
    .composite(composites.flat())
    .png()
    .toFile(join(output, 'poses.png'));
}

await mkdir(output, { recursive: true });
const browser = await chromium.launch({
  args: [
    '--enable-unsafe-webgpu',
    '--enable-features=Vulkan',
    '--use-vulkan=swiftshader',
    '--use-angle=swiftshader',
    '--use-webgpu-adapter=swiftshader',
  ],
});
try {
  await duel(browser);
  if (!smokeOnly) await portraits(browser);
} finally {
  await browser.close();
}
