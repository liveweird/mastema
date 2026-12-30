import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { chromium } from 'playwright';
import sharp from 'sharp';

const rehearsal = process.argv.includes('--rehearsal');
const smoke = process.argv.includes('--smoke');
const output = join('reports/orc-brute/shots', ...(rehearsal ? ['rehearsal'] : []));
const base = process.env.MASTEMA_URL ?? 'http://127.0.0.1:5180/';
const fight = 'orc-brute';
const id = 1;
const model = rehearsal ? 'barbarian' : fight;
const file = rehearsal
  ? 'tools/assets/stock/characters/barbarian.glb'
  : (process.env.MASTEMA_ORC_GLB ?? 'assets/characters/orc-brute.glb');
const bytes = await readFile(file);
const viewport = { width: 800, height: 640 };
const warriorSpot = { x: -4.25, z: -4.32 };
const orcSpot = { x: -5.38, z: -3.5 };

function watch(page) {
  const errors = [];
  const files = [];
  let library;
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  const urlPattern = new RegExp(`/${model}(?:-[\\w-]+)?\\.glb$`);
  page.on('response', (response) => {
    const url = new URL(response.url());
    if (/\/playcanvas\.js$/.test(url.pathname)) library = url.href;
    if (
      urlPattern.test(url.pathname) &&
      !url.searchParams.has('import') &&
      !url.searchParams.has('url')
    )
      files.push(response);
  });
  return {
    library: () => library,
    async verify() {
      assert.deepEqual(errors, [], 'Browser errors');
      assert(files.length > 0, `No ${model} GLB was requested`);
      const same = await Promise.all(
        files.map(async (response) => (await response.body()).equals(bytes)),
      );
      assert(same.every(Boolean), `Served model differs from ${file}`);
      console.log(`Matched ${files.length} request(s) to ${file}`);
    },
  };
}

async function portraits(page) {
  // Close-ups change the camera and hide the observer. The stock camera is used for gameplay.png.
  const replace = async (re, from, to) => {
    await page.route(re, async (route) => {
      const response = await route.fetch();
      const source = await response.text();
      assert(source.includes(from), `Review hook moved: ${from}`);
      await route.fulfill({ response, body: source.replace(from, to) });
    });
  };
  const anchor = 'out.target.x = at.x;';
  await replace(
    /\/render\/camera\.ts(?:\?|$)/,
    anchor,
    `
      const review = globalThis.bruteReview;
      const orc = review && globalThis.__mastema?.state().characters[${id}];
      if (orc) {
        const { position: { x, y, z }, facing: { x: fx, z: fz } } = orc;
        const { eye: [right, up, ahead], height } = review;
        Object.assign(out.target, { x, y: y + height, z });
        Object.assign(out.eye, {
          x: x + right * fz + ahead * fx,
          y: y + height + up,
          z: z - right * fx + ahead * fz,
        });
        return out;
      }
      ${anchor}`,
  );
  await replace(
    /\/characters\/figures\.ts(?:\?|$)/,
    'figure.root.enabled = share > 0 || warm !== null;',
    'figure.root.enabled = (share > 0 && (!globalThis.bruteReview || id !== view.player)) || warm !== null;',
  );
}

async function begin(page) {
  const url = new URL(base);
  url.search = new URLSearchParams({
    fight,
    class: 'warrior',
    seed: '1',
    paused: '1',
    atlas: '1024',
    width: viewport.width,
    height: viewport.height,
    off: 'soft,occlusion,noticed',
  });
  await page.goto(url.href);
  await page.waitForFunction(() => !!globalThis.__mastema, null, { timeout: 150_000 });
  await page.evaluate(() => globalThis.__mastema.ready);
}

async function stage(page, duration, request = {}) {
  return page.evaluate(
    async ({ id, duration, request }) => {
      const game = globalThis.__mastema;
      const move = (character, self, goal, pace) => {
        const x = goal ? goal.x - self.x : 0;
        const z = goal ? goal.z - self.z : 0;
        return {
          kind: 'move',
          character,
          pace,
          ...(Math.hypot(x, z) > 0.035 ? { x, z } : { x: 0, z: 0 }),
        };
      };
      const aim = (character, { x, z }) => ({ kind: 'aim', character, x, z });
      const use = (character, skill) => ({ kind: 'use', character, skill });
      const guard = (character, up) => ({ kind: 'guard', character, up });
      const start = game.tick;
      for (let i = 0; i < duration; i++) {
        const [warrior, orc] = game.state().characters;
        const commands = [
          move(warrior.id, warrior.position, request.warrior, 'run'),
          aim(warrior.id, orc.position),
          guard(warrior.id, false),
          move(id, orc.position, request.orc, request.pace ?? 'walk'),
          aim(id, request.aim ?? warrior.position),
          guard(id, request.guard ?? false),
          use(id, i === 0 && request.skill ? request.skill : 'none'),
        ];
        await game.play(commands);
        await game.run(game.tick + 1);
      }
      const state = game.state();
      return {
        start,
        tick: state.tick,
        warrior: state.characters[0],
        orc: state.characters[id],
        light: game.lightLevelAt(
          state.characters[id].position.x,
          state.characters[id].position.y + 1.25,
          state.characters[id].position.z,
        ),
      };
    },
    { id, duration, request },
  );
}

async function liveRig(page, tracker, pose) {
  const library = tracker.library();
  assert(library, 'Could not locate PlayCanvas in the game');
  const rig = await page.evaluate(
    async ({ library, fight, rehearsal }) => {
      const { AppBase, Vec3 } = await import(library);
      const figure = AppBase.getApplication()?.root.findByName(fight);
      if (!figure?.enabled) throw new Error('Orc figure is disabled');
      function visible(node) {
        return !!(
          node.enabled &&
          node.render?.enabled &&
          node.render.meshInstances.some((instance) => instance.visible)
        );
      }
      function part(name) {
        const top = figure
          .find((node) => node.name === name)
          .find((node) => node.enabled && (visible(node) || node.find(visible).length));
        if (!top) return null;
        const renders = top.find(visible);
        const instances = [...new Set([...(visible(top) ? [top] : []), ...renders])].flatMap(
          (node) => node.render.meshInstances.filter((instance) => instance.visible),
        );
        const { x, y, z, w } = top.getRotation();
        return {
          meshes: instances.length,
          painted: instances.every(
            ({ material }) => material.diffuseMap?.width >= 512 && material.normalMap?.width >= 512,
          ),
          skinned: instances.some(({ skinInstance }) => skinInstance !== null && !!skinInstance),
          parent: top.parent?.name,
          rotation: [x, y, z, w],
        };
      }
      const gripGap = (side, along) => {
        const axe = figure.findByName('2H_Axe');
        const hand = figure.findByName('hand.' + side);
        if (!axe || !hand) throw new Error('Missing greataxe or hand bone');
        const grip = axe.getWorldTransform().transformPoint(new Vec3(0, along, 0));
        return grip.distance(hand.getPosition());
      };
      return {
        body: rehearsal ? null : part('Orc_Brute'),
        axe: part('2H_Axe'),
        grips: rehearsal ? null : [gripGap('r', 0), gripGap('l', 0.48)],
      };
    },
    { library, fight, rehearsal },
  );
  assert(rig.axe?.meshes, 'No axe mesh rendered');
  assert.equal(rig.axe.parent, 'handslot.r', 'Axe socket');
  if (!rehearsal) {
    assert(rig.body?.painted && rig.body.skinned, 'No visible painted, skinned Orc_Brute body');
    assert(rig.axe.painted, 'Greataxe lacks its dedicated textures');
    const [right, left] = rig.grips;
    console.log(
      `${pose} grip gaps (right / left): ${(right * 100).toFixed(1)} / ${(left * 100).toFixed(1)} cm`,
    );
    assert(right < 0.002 && left < 0.002, `A hand lost its grip during ${pose}`);
  }
  return rig;
}

function angle(a, b) {
  const dot = Math.abs(a.reduce((sum, value, i) => sum + value * b[i], 0));
  return Math.acos(Math.min(1, dot)) * 2;
}

async function shot(page, name, tick, eye, height = 1.12) {
  const info = await page.evaluate(
    async ({ tick, eye, height, id }) => {
      globalThis.bruteReview = eye ? { eye, height } : null;
      const game = globalThis.__mastema;
      await game.frame(tick);
      return {
        share: game.shown()?.[id]?.share,
        action: game.state().characters[id].combat,
      };
    },
    { tick, eye, height, id },
  );
  assert(info.share > 0, `Orc is hidden in ${name} (tick ${tick})`);
  console.log(`${name} · tick ${tick} · ${info.action.action} · visibility ${info.share}`);
  await page.locator('#view').screenshot({ path: join(output, name + '.png') });
}

async function sheet() {
  const tiles = [
    ['idle', 'Combat idle'],
    ['running', 'Sprint'],
    ['torch', 'Torchlight'],
    ['slam-drawn', 'Slam windup'],
    ['slam', 'Slam impact'],
    ['sweep', 'Sweep'],
    ['backhand', 'Backhand'],
    ['grip', 'Two-handed grip'],
    ['roar', 'Roar'],
  ];
  const tile = { width: 480, height: 384 };
  const gap = 14;
  const header = 74;
  const row = tile.height + 35 + gap;
  const column = tile.width + gap;
  const width = 3 * column + gap;
  const height = header + Math.ceil(tiles.length / 3) * row;
  const place = (i) => ({
    left: gap + (i % 3) * column,
    top: header + Math.floor(i / 3) * row,
  });
  const text = tiles.map(([, label], i) => {
    const { left, top } = place(i);
    return `<text x="${left}" y="${top + tile.height + 24}">${label}</text>`;
  });
  const title = rehearsal ? 'Orc Brute · stock rehearsal' : 'Orc Brute';
  const captions = Buffer.from(
    `<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg"><g fill="#e1c6a5">
      <text x="${gap}" y="45" font-family="serif" font-size="32">${title}</text>
      <g font-family="sans-serif" font-size="15" letter-spacing="1.3">
        <text x="${width - gap}" y="43" text-anchor="end">MASTEMA · IN GAME</text>
        ${text.join('')}
      </g></g></svg>`,
  );
  const photos = await Promise.all(
    tiles.map(async ([name], i) => ({
      input: await sharp(join(output, name + '.png'))
        .resize(tile)
        .png()
        .toBuffer(),
      ...place(i),
    })),
  );
  await sharp({ create: { width, height, channels: 3, background: '#171311' } })
    .composite([...photos, { input: captions, left: 0, top: 0 }])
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
  const tracker = watch(page);
  await page.routeWebSocket(
    (url) => url.host === new URL(base).host,
    () => {},
  );
  await portraits(page);
  await begin(page);
  const approach = await stage(page, 172, { warrior: { x: -4.25, z: 0 } });
  console.log('Initial positions:', approach.warrior.position, approach.orc.position);
  await stage(page, 25, { warrior: { x: -4.25, z: -1.6 } });
  const running = await stage(page, 12, { orc: orcSpot, pace: 'run', aim: orcSpot });
  assert.equal(running.orc.intent.pace, 'run');
  assert(
    Math.hypot(
      running.orc.position.x - approach.orc.position.x,
      running.orc.position.z - approach.orc.position.z,
    ) > 0.5,
    'Orc did not sprint',
  );
  await shot(page, 'running', running.tick, [1.6, 0.88, 4.38]);
  await liveRig(page, tracker, 'sprint');
  const ready = await stage(page, 100, { orc: orcSpot, warrior: warriorSpot });
  assert(
    Math.hypot(
      ready.warrior.position.x - ready.orc.position.x,
      ready.warrior.position.z - ready.orc.position.z,
    ) < 1.65,
    'Player not within range for a backhand',
  );
  console.log(
    'Combat positions:',
    ready.warrior.position,
    ready.orc.position,
    'light level:',
    ready.light,
  );
  await shot(page, 'idle', ready.tick, [-1.46, 0.7, 4.3]);
  const idleRig = await liveRig(page, tracker, 'idle');
  await shot(page, 'torch', ready.tick, [2.08, 1.45, -3.6]);
  if (!smoke) {
    await shot(page, 'grip', ready.tick, [-0.3, 0.52, 2.92], 0.97);
    const roar = await stage(page, 11, { skill: 'orc-roar' });
    assert.equal(roar.orc.combat.action, 'attack');
    assert.equal(roar.orc.combat.skill, 3);
    await shot(page, 'roar', roar.tick, [-1.04, 0.91, 4.61], 1.16);
    await liveRig(page, tracker, 'roar');
    await stage(page, 43);

    const backhand = await stage(page, 24, { skill: 'brute-backhand' });
    assert.equal(backhand.orc.combat.action, 'attack');
    assert.equal(backhand.orc.combat.skill, 2);
    await shot(page, 'backhand', backhand.tick, [-1.8, 1.2, 4.21], 1.08);
    const backhandRig = await liveRig(page, tracker, 'backhand');
    assert(
      angle(idleRig.axe.rotation, backhandRig.axe.rotation) > 0.2,
      'Axe did not move with backhand',
    );
    await stage(page, 82, { orc: orcSpot, warrior: warriorSpot });

    const sweep = await stage(page, 48, { skill: 'brute-sweep' });
    assert.equal(sweep.orc.combat.action, 'attack');
    assert.equal(sweep.orc.combat.skill, 1);
    await shot(page, 'sweep', sweep.tick, [-2.4, 1.18, 4.15], 1.17);
    const sweepRig = await liveRig(page, tracker, 'sweep');
    assert(angle(idleRig.axe.rotation, sweepRig.axe.rotation) > 0.2, 'Axe did not move with sweep');
    await stage(page, 96, { orc: orcSpot, warrior: warriorSpot });

    const slam = await stage(page, 61, { skill: 'brute-slam' });
    assert.equal(slam.orc.combat.action, 'attack');
    assert.equal(slam.orc.combat.skill, 0);
    await shot(page, 'slam-drawn', slam.tick, [-1.55, 0.94, 4.76], 1.4);
    const slamRig = await liveRig(page, tracker, 'slam windup');
    assert(angle(idleRig.axe.rotation, slamRig.axe.rotation) > 0.2, 'Axe did not move with slam');
    await shot(page, 'gameplay', slam.tick);
    await stage(page, 12);
    await shot(page, 'slam', slam.tick + 12, [-1.9, 1.22, 4.34], 0.98);
    await liveRig(page, tracker, 'slam impact');
    await shot(page, 'impact', slam.tick + 12);

    const events = await page.evaluate(() => globalThis.__mastema.events());
    for (const skill of ['brute-slam', 'brute-sweep', 'brute-backhand']) {
      assert(
        events.some((event) => event.kind === 'hit' && event.by === id && event.skill === skill),
        `${skill} did not hit during the encounter`,
      );
      console.log(`Verified ${skill} hit`);
    }
    assert(
      events.some((event) => event.kind === 'called' && event.character === id),
      'Orc roar did not send its call',
    );
    console.log('Verified orc-roar call');
    await sheet();
  }
  await tracker.verify();
  console.log(`Orc capture passed: ${output}`);
} finally {
  await browser.close();
}
