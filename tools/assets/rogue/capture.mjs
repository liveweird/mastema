import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { chromium } from 'playwright';
import sharp from 'sharp';

const base = process.env.MASTEMA_URL ?? 'http://127.0.0.1:5180/';
const rehearsal = process.argv.includes('--rehearsal');
const smokeOnly = process.argv.includes('--smoke');
const lean = process.argv.includes('--lean');
const output = join(
  'reports/rogue',
  ...(rehearsal ? ['shots', 'rehearsal'] : smokeOnly ? ['play'] : ['shots']),
);
const modelPath = rehearsal
  ? 'assets/characters/rogue-hooded.glb'
  : 'tools/assets/local/runtime/characters/rogue.glb';
const expected = await readFile(modelPath);

const move = (x, z, pace = 'walk') => ({ kind: 'move', character: 0, x, z, pace });
const aim = (x, z) => ({ kind: 'aim', character: 0, x, z });
const use = (skill) => ({ kind: 'use', character: 0, skill });

const combat = {
  front: { camera: [0.24, 0.53, 3.9], title: 'Rogue · Both daggers' },
  angle: { camera: [2.4, 2.45, 2.9], title: 'Rogue · Three-quarter view' },
  stab: { camera: [1.5, 0.65, 3.9], title: 'Stab · Main hand' },
  backstab: { camera: [-1.46, 1.08, 3.9], title: 'Backstab · Dual-wield animation' },
  poison: { camera: [-1.35, 1.2, 3.6], title: 'Poisoned Blade' },
  run: { camera: [-1.92, 0.91, 3.55], title: 'Running · Both daggers' },
  torch: { camera: [1.94, 0.71, -3.64], title: 'Torchlight · Offhand dagger stowed' },
};

async function reviewCamera(page) {
  // Change only the framing and isolate the player. Simulation, poses and
  // equipment still come from the normal gameplay commands below.
  await page.route(/\/render\/camera\.ts(?:\?|$)/, async (route) => {
    const response = await route.fetch();
    const source = await response.text();
    const anchor = 'out.target.x = at.x;';
    assert(source.includes(anchor), 'Review camera hook moved');
    const code = `
      const review = globalThis.rogueReview;
      const player = review && globalThis.__mastema?.state().characters[0];
      if (review && player) {
        const { position: { x, y, z }, facing: { x: fx, z: fz } } = player;
        const [right, up, ahead] = review.camera;
        const height = y + 0.92;
        Object.assign(out.target, { x, y: height, z });
        Object.assign(out.eye, { x: x + right * fz + ahead * fx, y: height + up, z: z - right * fx + ahead * fz });
        return out;
      }
    `;
    await route.fulfill({ response, body: source.replace(anchor, code + anchor) });
  });
  await page.route(/\/characters\/figures\.ts(?:\?|$)/, async (route) => {
    const response = await route.fetch();
    const source = await response.text();
    const anchor = 'figure.root.enabled = share > 0 || warm !== null;';
    assert(source.includes(anchor), 'Review visibility hook moved');
    const body = source.replace(
      anchor,
      'figure.root.enabled = (share > 0 && (!globalThis.rogueReview || id === view.player)) || warm !== null;',
    );
    await route.fulfill({ response, body });
  });
}

function trackAssets(page) {
  const errors = [];
  const models = [];
  let library;
  const recordError = (error) => {
    errors.push(error);
    console.error(error);
  };
  page.on('pageerror', (e) => recordError(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') recordError(m.text());
  });
  page.on('response', (res) => {
    const url = new URL(res.url());
    if (/\/playcanvas\.js$/.test(url.pathname)) library = res.url();
    if (!/\/(?:rogue|rogue-hooded)(?:-[\w-]+)?\.glb$/.test(url.pathname)) return;
    if (url.searchParams.has('import') || url.searchParams.has('url')) return;
    models.push(
      res.body().then((bytes) => ({
        name: url.pathname.split('/').at(-1),
        matches: bytes.equals(expected),
      })),
    );
  });
  return {
    errors,
    models,
    library: () => library,
  };
}

async function opened(page, room, { player = 'rogue', hud = false, portrait = false } = {}) {
  const size = portrait ? [640, 576] : [640, 380];
  await page.setViewportSize({ width: size[0], height: size[1] });
  const url = new URL(base);
  url.search = new URLSearchParams({
    room,
    class: player,
    width: size[0],
    height: size[1],
    paused: '1',
    atlas: '1024',
    seed: '1',
    off: [
      'soft',
      'occlusion',
      ...(portrait ? ['noticed'] : []),
      ...(lean ? ['shadows', 'fog', 'bloom'] : []),
    ].join(','),
    ...(hud ? { hud: '1' } : {}),
  });
  await page.goto(url.href);
  await page.waitForFunction(() => globalThis.__mastema != null, null, { timeout: 120_000 });
  await page.waitForFunction(
    async () => {
      const hook = globalThis.__mastema;
      if (!hook) return false;
      await hook.ready;
      return true;
    },
    null,
    { timeout: 150_000 },
  );
  console.log(`Opened ${room} with the ${player}${portrait ? ' for close-ups' : ''}`);
}

const frame = (page, tick) => page.evaluate((t) => globalThis.__mastema.frame(t), tick);
const run = (page, tick) => page.evaluate((t) => globalThis.__mastema.run(t), tick);
const play = (page, ...commands) =>
  page.evaluate((all) => globalThis.__mastema.play(all), commands);

async function assetsAre(track) {
  const fetched = await Promise.all(track.models);
  assert(fetched.length > 0, 'No Rogue player model requested');
  assert(
    fetched.every(({ matches }) => matches),
    `Wrong Rogue model: ${JSON.stringify(fetched)}`,
  );
  assert.deepEqual(track.errors, [], 'Rogue renderer errors');
  console.log('Verified served GLB bytes for', modelPath);
}

async function equipment(page, track) {
  const library = track.library();
  assert(library, 'Vite did not load PlayCanvas. Run this check against the development server.');
  return await page.evaluate(
    async ({ url, rehearsal }) => {
      const { AppBase } = await import(url);
      const actor = AppBase.getApplication()?.root.findByName('rogue');
      if (!actor) throw new Error('Rogue figure is missing');
      const meshes = (name) => {
        const node = actor.findByName(name);
        return node?.enabled
          ? (node
              .findComponents('render')
              .filter((component) => component.enabled)
              .flatMap((component) => component.meshInstances)
              .filter((instance) => instance.visible) ?? [])
          : [];
      };
      const gear = (name) => {
        const node = actor.findByName(name);
        const instances = meshes(name);
        return {
          drawn: instances.length > 0,
          parent: node?.parent?.name,
          details: instances.map(({ node, mesh, material }) => [
            node?.name,
            mesh?.primitive?.[0]?.count,
            material.name,
            material.diffuseMap?.name,
            material.normalMap?.name,
            material.metalnessMap?.name,
          ]),
          flash: instances.every(
            ({ material }) =>
              material === meshes('Rogue')[0]?.material &&
              !material.diffuseMap &&
              material.emissiveIntensity > 0,
          ),
          textured: instances.every(
            ({ material }) => material.diffuseMap && material.normalMap && material.metalnessMap,
          ),
        };
      };
      if (!rehearsal) {
        for (const piece of ['Rogue', 'Rogue_Hood', 'Rogue_Cape']) {
          const instances = meshes(piece);
          if (!instances.length || !instances.every(({ skinInstance }) => skinInstance)) {
            throw new Error(`${piece} is missing a visible skinned mesh`);
          }
        }
      }
      const rotations = Object.fromEntries(
        ['upperarm.r', 'upperarm.l', 'upperleg.r', 'upperleg.l'].map((name) => {
          const { x, y, z, w } = actor.findByName(name).getLocalRotation();
          return [name, [x, y, z, w]];
        }),
      );
      return { main: gear('Knife'), offhand: gear('Knife_Offhand'), rotations };
    },
    { url: library, rehearsal },
  );
}

async function expectEquipment(page, track, slung = false) {
  const { main, offhand, rotations } = await equipment(page, track);
  for (const [part, hand] of [
    [main, 'handslot.r'],
    [offhand, slung ? 'chest' : 'handslot.l'],
  ]) {
    assert.equal(part.drawn, true, `The dagger on ${hand} is invisible`);
    assert.equal(part.parent, hand, `A dagger should be on ${hand}`);
    if (!rehearsal)
      assert.equal(
        part.textured,
        true,
        `The dagger on ${hand} lost its painted maps: ${JSON.stringify(part.details)}`,
      );
  }
  return rotations;
}

async function portrait(page, name, tick) {
  await page.evaluate((camera) => {
    globalThis.rogueReview = { camera };
  }, combat[name].camera);
  try {
    await frame(page, tick);
    await page.locator('#vitals').evaluate((el) => (el.style.visibility = 'hidden'));
    await page
      .locator('canvas')
      .first()
      .screenshot({ path: join(output, name + '.png') });
  } finally {
    await page.evaluate(() => {
      globalThis.document.querySelector('#vitals').style.visibility = '';
      delete globalThis.rogueReview;
    });
  }
}

const player = (page) => page.evaluate(() => globalThis.__mastema.state().characters[0]);
const dummy = (page) => page.evaluate(() => globalThis.__mastema.state().characters[1]);

async function verifyAttack(page, track, skill, shot, time, close) {
  const {
    position: { x, z },
  } = await dummy(page);
  // A hit temporarily covers every visible part of the player in one flash
  // material. Require the original painted maps to return after that effect.
  const current = await equipment(page, track);
  if (!rehearsal && current.main.flash && current.offhand.flash) {
    const tick = await page.evaluate(() => globalThis.__mastema.tick);
    console.log('Whole figure has a hit flash at tick', tick);
    await frame(page, tick + 7);
  }
  const from = await page.evaluate(() => globalThis.__mastema.tick);
  const before = await expectEquipment(page, track);
  await play(page, aim(x, z), use(skill));
  if (close) await portrait(page, shot, from + time);
  else await frame(page, from + time);
  const attacking = await expectEquipment(page, track);
  assert.notDeepEqual(
    attacking['upperarm.r'],
    before['upperarm.r'],
    `${skill} did not animate the weapon arm`,
  );
  if (skill === 'backstab') {
    if (close) await frame(page, from + time);
    await page.screenshot({ path: join(output, 'gameplay-combat.png') });
  }
  await frame(page, from + 60);
  const events = await page.evaluate(() => globalThis.__mastema.events());
  assert(
    events.some((e) => e.kind === 'hit' && e.by === 0 && e.skill === skill),
    `${skill} missed the training dummy`,
  );
  console.log(`Verified ${skill} animation and hit`);
}

async function gameplay(browser, close) {
  const page = await browser.newPage();
  const track = trackAssets(page);
  try {
    if (close) await reviewCamera(page);
    const options = { portrait: close, hud: true };

    await opened(page, 'practice', options);
    await frame(page, 1);
    assert.equal((await player(page)).character, 'rogue');
    assert.equal(await page.locator('#vitals .skill').first().getAttribute('data-skill'), 'stab');
    const idle = await expectEquipment(page, track);
    if (close) {
      await portrait(page, 'front', 1);
      await portrait(page, 'angle', 1);
    }
    await play(page, aim(-1, 0), move(-1, 0));
    await run(page, 21);
    await play(page, move(0, 0));
    await frame(page, 26);

    await verifyAttack(page, track, 'stab', 'stab', 17, close);
    await verifyAttack(page, track, 'poisoned-blade', 'poison', 23, close);
    await verifyAttack(page, track, 'backstab', 'backstab', 20, close);
    const from = (await player(page)).position;
    const start = await page.evaluate(() => globalThis.__mastema.tick);
    await play(page, aim(from.x, from.z + 4), move(0, 1, 'run'));
    if (close) await portrait(page, 'run', start + 18);
    else await frame(page, start + 18);
    const runner = await player(page);
    assert(runner.position.z > from.z + 0.5 && runner.intent.pace === 'run', 'Rogue did not run');
    const moving = await expectEquipment(page, track);
    assert.notDeepEqual(
      moving['upperleg.l'],
      idle['upperleg.l'],
      'The Rogue did not animate its stride',
    );
    console.log('Verified Rogue run and both drawn daggers');

    await opened(page, 'catacomb', options);
    await frame(page, 6);
    await expectEquipment(page, track, true);
    assert(
      await page.evaluate(() =>
        globalThis.__mastema.torches()?.some((t) => t.carriedBy === 0 && t.hand),
      ),
      'Rogue torch is missing',
    );
    await page.screenshot({ path: join(output, 'gameplay-torch.png') });
    if (close) {
      const { position } = await player(page);
      await play(page, aim(position.x + 2, position.z));
      await portrait(page, 'torch', 31);
    }
    await play(page, { kind: 'drop', character: 0 });
    await frame(page, 80);
    await expectEquipment(page, track);
    assert(
      !(await page.evaluate(() => globalThis.__mastema.torches()?.some((t) => t.carriedBy === 0))),
      'Torch stayed in hand',
    );
    await page.screenshot({ path: join(output, 'gameplay-daggers.png') });
    await play(page, { kind: 'interact', character: 0 });
    await frame(page, 143);
    await expectEquipment(page, track, true);
    console.log('Verified offhand dagger stow, draw and stow again as the Rogue used the torch');
    await assetsAre(track);
  } finally {
    await page.close();
  }
}

async function contactSheet() {
  const width = 412;
  const height = 402;
  const spacing = 12;
  const names = ['front', 'angle', 'torch', 'stab', 'backstab', 'run'];
  const placements = await Promise.all(
    names.map(async (name, i) => {
      const caption = Buffer.from(
        `<svg width="${width}" height="31"><rect width="${width}" height="31" fill="#1e1713"/><text x="15" y="21" fill="#e1c4a4" font-family="sans-serif" font-size="15">${combat[name].title}</text></svg>`,
      );
      const tile = await sharp(join(output, name + '.png'))
        .resize(width, height - 31)
        .extend({ bottom: 31, top: 0, left: 0, right: 0, background: '#1e1713' })
        .composite([{ input: caption, top: height - 31, left: 0 }])
        .png()
        .toBuffer();
      return {
        input: tile,
        left: spacing + (i % 3) * (width + spacing),
        top: spacing + Math.floor(i / 3) * (height + spacing),
      };
    }),
  );
  await sharp({
    create: {
      width: 3 * width + 4 * spacing,
      height: 2 * height + 3 * spacing,
      channels: 3,
      background: '#100c0a',
    },
  })
    .composite(placements)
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
  await gameplay(browser, !smokeOnly);
  if (!smokeOnly) {
    await contactSheet();
    console.log(`Rendered ${join(output, 'poses.png')}`);
  }
} finally {
  await browser.close();
}
