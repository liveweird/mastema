import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { chromium } from 'playwright';
import sharp from 'sharp';

const rehearsal = process.argv.includes('--rehearsal');
const actor = 'goblin-archer';
const id = 2;
const output = join('reports/goblin-archer', rehearsal ? 'rehearsal' : 'shots');
const base = process.env.MASTEMA_URL ?? 'http://127.0.0.1:5180/';
const modelPath =
  process.env.MASTEMA_ARCHER_GLB ??
  (rehearsal
    ? 'assets/characters/rogue-hooded.glb'
    : 'tools/assets/local/runtime/characters/goblin-archer.glb');
const glb = await readFile(modelPath);
const viewport = { width: 720, height: 600 };

function track(page) {
  const errors = [];
  const files = [];
  let library;
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  const model = rehearsal ? 'rogue-hooded' : actor;
  const file = new RegExp(`/${model}(?:-[\\w-]+)?\\.glb$`);
  page.on('response', (response) => {
    const url = new URL(response.url());
    if (/\/playcanvas\.js$/.test(url.pathname)) library = url.href;
    if (!file.test(url.pathname) || url.searchParams.has('import') || url.searchParams.has('url'))
      return;
    files.push(response);
  });
  return {
    errors,
    library: () => library,
    verify: async () => {
      assert.deepEqual(errors, [], 'Browser errors');
      assert(files.length > 0, `No ${model} GLB fetched`);
      const same = await Promise.all(
        files.map(async (response) => (await response.body()).equals(glb)),
      );
      assert(same.every(Boolean), `Served ${model} GLB differs from ${modelPath}`);
    },
  };
}

async function camera(page, tracker) {
  // Review frames use a closer camera; the same combat and figure code draws every frame.
  await page.route(/\/render\/camera\.ts(?:\?|$)/, async (route) => {
    try {
      const response = await route.fetch();
      const source = await response.text();
      const anchor = 'out.target.x = at.x;';
      assert(source.includes(anchor), 'Review camera hook moved');
      await route.fulfill({
        response,
        body: source.replace(
          anchor,
          `
          const view = globalThis.archerReview;
          const archer = view && globalThis.__mastema?.state().characters[${id}];
          if (archer) {
            const { position: { x, y, z }, facing: { x: fx, z: fz } } = archer;
            const { eye: [right, up, ahead], height } = view;
            Object.assign(out.target, { x, y: y + height, z });
            Object.assign(out.eye, {
              x: x + right * fz + ahead * fx,
              y: y + height + up,
              z: z - right * fx + ahead * fz,
            });
            return out;
          }
          ${anchor}`,
        ),
      });
    } catch (error) {
      tracker.errors.push(error.message);
      await route.abort();
    }
  });
}

async function open(page) {
  const url = new URL(base);
  url.search = new URLSearchParams({
    fight: 'skirmisher-and-archer',
    class: 'warrior',
    seed: '1',
    paused: '1',
    atlas: '2048',
    width: viewport.width,
    height: viewport.height,
    off: 'soft,occlusion',
  });
  await page.goto(url.href);
  await page.waitForFunction(() => globalThis.__mastema, null, { timeout: 120_000 });
  await page.evaluate(() => globalThis.__mastema.ready);
}

async function stage(page, tick, options = {}) {
  // Same deterministic command pattern as e2e/arrows.spec.ts. Commands go through the real duel.
  return page.evaluate(
    async ({ tick, options, id }) => {
      const game = globalThis.__mastema;
      const move = (character, x, z, pace) => ({ kind: 'move', character, x, z, pace });
      const aim = (character, { x, z }) => ({ kind: 'aim', character, x, z });
      const use = (character, skill) => ({ kind: 'use', character, skill });
      const still = (character) => [
        { kind: 'guard', character, up: false },
        use(character, 'none'),
      ];
      const towards = (character, at, place, pace = 'walk') => {
        const x = place.x - at.x;
        const z = place.z - at.z;
        return Math.hypot(x, z) < 0.06 ? move(character, 0, 0, pace) : move(character, x, z, pace);
      };
      while (game.tick < tick) {
        const [warrior, , archer] = game.state().characters;
        const archerPlace = options.archer ?? { x: -5, z: 3 };
        const warriorPlace = options.warrior ?? { x: 4, z: -2 };
        const archerAim = options.archerAim ?? { x: -1, z: -7 };
        const warriorAim = options.follow ? archer.position : { x: -5, z: -3 };
        await game.play([
          towards(0, warrior.position, warriorPlace),
          aim(0, warriorAim),
          move(1, 0, 0, 'walk'),
          ...still(1),
          towards(id, archer.position, archerPlace, options.pace),
          aim(id, archerAim),
          ...still(id),
          ...(options.skill && game.tick === options.start ? [use(id, options.skill)] : []),
        ]);
        await game.run(game.tick + 1);
      }
      return game.state().characters[id];
    },
    { tick, options, id },
  );
}

async function rigOf(page, tracker) {
  const library = tracker.library();
  assert(library, 'Could not locate PlayCanvas for live rig checks');
  const rig = await page.evaluate(
    async ({ library, actor }) => {
      const { AppBase, Vec3 } = await import(library);
      const figure = AppBase.getApplication()?.root.findByName(actor);
      if (!figure?.enabled) throw new Error('Archer figure is disabled');
      const activeNode = (name) => {
        const nodes = figure.find((node) => node.name === name);
        return nodes.find(
          (node) =>
            node.enabled &&
            node.render?.enabled &&
            node.render.meshInstances.some((mesh) => mesh.visible),
        );
      };
      const part = (name) => {
        const node = activeNode(name);
        const mats = node?.render.meshInstances.map((mesh) => mesh.material) ?? [];
        return {
          parent: node?.parent?.name ?? null,
          meshes: mats.length,
          painted:
            mats.length > 0 &&
            mats.every(
              (material) => material.diffuseMap?.width >= 512 && material.normalMap?.width >= 512,
            ),
        };
      };
      const fingers = figure.findByName('handslot.r')?.getPosition();
      const cordGap = (name) => {
        const tip = activeNode(name)?.getWorldTransform().transformPoint(Vec3.UP);
        return tip && fingers ? tip.distance(fingers) : null;
      };
      return {
        body: part('Archer'),
        hood: part('Archer_Hood'),
        quiver: part('Archer_Quiver'),
        knife: part('Knife'),
        bow: part('Archer_Bow'),
        top: part('Archer_StringTop'),
        bottom: part('Archer_StringBottom'),
        gaps: [cordGap('Archer_StringTop'), cordGap('Archer_StringBottom')],
      };
    },
    { library, actor },
  );
  for (const [part, data] of Object.entries(rig)) {
    if (part === 'gaps') continue;
    assert(data.meshes > 0, `The archer's ${part} has no live visible render mesh`);
  }
  assert(rig.body.painted, 'The Archer body lacks painted base colour and normal textures');
  assert.equal(rig.bow.parent, 'handslot.l', 'The archer holds the bow in the wrong slot');
  assert.equal(rig.top.parent, 'Archer_Bow');
  assert.equal(rig.bottom.parent, 'Archer_Bow');
  return rig;
}

async function shot(page, name, tick, eye, height = 0.63) {
  await page.evaluate(
    async ({ tick, view }) => {
      globalThis.archerReview = view;
      await globalThis.__mastema.frame(tick);
    },
    { tick, view: eye ? { eye, height } : null },
  );
  const state = await page.evaluate((id) => {
    const game = globalThis.__mastema;
    return {
      actor: game.state().characters[id],
      shown: game.shown()?.[id],
      arrows: game.arrows()?.filter(({ state }) => state === 'flight'),
    };
  }, id);
  console.log(
    [name, `tick ${tick}`, state.actor.combat.action, `visibility ${state.shown?.share}`].join(
      ' · ',
    ),
  );
  assert(state.shown?.share > 0, `The player could not see the archer for ${name} (tick ${tick})`);
  await page.locator('#view').screenshot({ path: join(output, name + '.png') });
  return state;
}

async function poses() {
  const tiles = [
    ['ready', 'Bow at rest'],
    ['quiver', 'Quiver and fletching'],
    ['running', 'Sprint'],
    ['full-draw', 'Full draw'],
    ['release', 'Release'],
    ['knife', 'Close-range stab'],
  ];
  const tile = { width: 472, height: 393 };
  const gap = 16;
  const titleHeight = 75;
  const captionHeight = 33;
  const row = tile.height + captionHeight + gap;
  const col = tile.width + gap;
  const width = col * 3 + gap;
  const height = titleHeight + row * 2;
  const title = rehearsal ? 'Goblin archer / stock rehearsal' : 'Goblin archer';
  const labels = [
    `<text x="${gap}" y="42" font-family="serif" font-size="32">${title}</text>`,
    `<text x="${width - gap}" y="41" text-anchor="end" font-family="sans-serif" font-size="14" letter-spacing="2">SKIRMISHER AND ARCHER · SEED 1</text>`,
    ...tiles.map(([, label], i) => {
      const x = gap + (i % 3) * col;
      const y = titleHeight + Math.floor(i / 3) * row + tile.height + 24;
      return `<text x="${x}" y="${y}" font-family="sans-serif" font-size="16" letter-spacing="1">${label}</text>`;
    }),
  ];
  const lettering = Buffer.from(
    `<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg"><g fill="#e1c6a5">${labels.join('')}</g></svg>`,
  );
  const panels = await Promise.all(
    tiles.map(async ([name], i) => ({
      input: await sharp(join(output, name + '.png'))
        .resize(tile)
        .png()
        .toBuffer(),
      top: titleHeight + Math.floor(i / 3) * row,
      left: gap + (i % 3) * col,
    })),
  );
  await sharp({ create: { width, height, channels: 3, background: '#1a1310' } })
    .composite([...panels, { input: lettering, top: 0, left: 0 }])
    .png()
    .toFile(join(output, 'poses.png'));
}

const browser = await chromium.launch({
  args: [
    '--enable-unsafe-webgpu',
    '--enable-features=Vulkan',
    '--use-vulkan=swiftshader',
    '--use-angle=swiftshader',
    '--use-webgpu-adapter=swiftshader',
  ],
});
await mkdir(output, { recursive: true });
try {
  const page = await browser.newPage({ viewport });
  const tracker = track(page);
  // Hold the dev client's HMR socket open without forwarding updates while taking frames.
  await page.routeWebSocket(
    (url) => url.host === new URL(base).host,
    () => {},
  );
  await camera(page, tracker);
  await open(page);
  console.log('Opened fixed-seed encounter');
  await stage(page, 120);
  const idle = await shot(page, 'ready', 120, [0.69, 0.45, 2.8]);
  const readyRig = rehearsal ? null : await rigOf(page, tracker);
  if (readyRig) assert.notEqual(readyRig.knife.parent, 'handslot.r', 'Knife should be stowed');
  await shot(page, 'quiver', 120, [-1.45, 0.55, -2.54]);
  const attack = { skill: 'goblin-shot', start: 120 };
  await stage(page, 170, attack);
  const drawing = await shot(page, 'full-draw', 170, [-2.41, 0.52, 2.35], 0.73);
  assert.equal(drawing.actor.combat.action, 'attack');
  assert.equal(drawing.actor.combat.skill, 0, 'Archer is not using goblin-shot');
  assert(drawing.actor.combat.activeAt > 170, 'The draw frame is past the release');
  const drawRig = rehearsal ? null : await rigOf(page, tracker);
  if (drawRig) {
    assert.notEqual(drawRig.knife.parent, 'handslot.r', 'Knife should stay stowed during a draw');
    assert(
      drawRig.gaps.every((gap) => gap !== null && gap < 0.085),
      'Bowstring did not draw to the right hand',
    );
    assert(
      readyRig.gaps.every((gap, index) => gap !== null && gap - drawRig.gaps[index] > 0.06),
      'Bowstring was not closer to the hand during the draw',
    );
  }
  await shot(page, 'archery', 170, [-1.76, 0.67, 2.89], 0.74);
  await shot(page, 'encounter', 170);
  await stage(page, 177, attack);
  const release = await shot(page, 'release', 177, [-3.26, 0.57, 0.86], 0.74);
  assert(
    release.arrows.some((arrow) => arrow.drawn),
    'No visible arrow in flight',
  );
  const releaseRig = rehearsal ? null : await rigOf(page, tracker);
  if (releaseRig) {
    assert(
      releaseRig.gaps.every((gap, index) => gap !== null && gap - drawRig.gaps[index] > 0.06),
      'Bowstring did not release',
    );
  }
  const turn = { x: 4, z: 0.6 };
  await stage(page, 230, { warrior: turn, follow: true });
  const archerPlace = { x: -6.2, z: 2.4 };
  const runningTo = {
    archer: archerPlace,
    warrior: turn,
    archerAim: archerPlace,
    follow: true,
    pace: 'run',
  };
  await stage(page, 243, runningTo);
  const running = await shot(page, 'running', 243, [-1.4, 0.35, 2.45]);
  assert(
    Math.hypot(
      running.actor.position.x - idle.actor.position.x,
      running.actor.position.z - idle.actor.position.z,
    ) > 0.4,
    'Archer did not move for the running frame',
  );
  assert.equal(running.actor.intent.pace, 'run');
  if (!rehearsal) await rigOf(page, tracker);
  const close = {
    archer: { x: -6.2, z: 0.7 },
    warrior: { x: -4.8, z: 0.6 },
    archerAim: { x: -4.8, z: 0.6 },
    follow: true,
  };
  await stage(page, 420, close);
  const stab = { ...close, skill: 'goblin-stab', start: 420 };
  await stage(page, 445, stab);
  const stabbing = await shot(page, 'knife', 445, [2.62, 0.58, 1.86]);
  assert.equal(stabbing.actor.combat.action, 'attack');
  assert.equal(stabbing.actor.combat.skill, 1, 'Archer is not using goblin-stab');
  if (!rehearsal) {
    const knifeRig = await rigOf(page, tracker);
    assert.equal(
      knifeRig.knife.parent,
      'handslot.r',
      'Archer did not equip the knife for the stab',
    );
  }
  const events = await page.evaluate(() => globalThis.__mastema.events());
  assert(
    events.some((event) => event.kind === 'loosed' && event.character === id),
    'Archer did not loose an arrow',
  );
  assert(
    events.some(
      (event) => event.kind === 'hit' && event.by === id && event.skill === 'goblin-stab',
    ),
    'Archer stab did not hit during the encounter',
  );
  await tracker.verify();
  await poses();
  console.log(`Verified combat and saved ${join(output, 'poses.png')}`);
} finally {
  await browser.close();
}
