import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { chromium } from 'playwright';
import sharp from 'sharp';

const base = process.env.MASTEMA_URL ?? 'http://127.0.0.1:5180/';
const rehearsal = process.argv.includes('--rehearsal');
const smokeOnly = process.argv.includes('--smoke');
const output = join('reports/hunter', rehearsal ? 'rehearsal' : smokeOnly ? 'smoke' : 'shots');
const modelPath = rehearsal
  ? 'tools/assets/stock/characters/knight.glb'
  : 'tools/assets/local/runtime/characters/hunter.glb';
const expected = await readFile(modelPath);

const move = (x, z, pace = 'walk') => ({ kind: 'move', character: 0, x, z, pace });
const aim = (x, z) => ({ kind: 'aim', character: 0, x, z });
const use = (skill) => ({ kind: 'use', character: 0, skill });

const views = {
  front: { camera: [0.85, 0.62, 3.75], title: 'Hunter · Practice room' },
  quick: { camera: [-3.88, 0.82, 1.15], title: 'Quick Shot · Bow draw' },
  aimed: { camera: [2.4, 2.45, 2.9], title: 'Aimed Shot · Game angle' },
  bolt: { camera: [1.26, 0.72, 3.85], title: 'Crippling Bolt · Crossbow' },
  reload: { camera: [-1.25, 1.1, 3.7], title: 'Crossbow · Reload' },
  knife: { camera: [-1.55, 1.16, 3.7], title: 'Knife · Drawn' },
  run: { camera: [2.45, 1.95, 3.2], title: 'Run · Bow and back gear' },
  torch: { camera: [2.1, 1.22, -3.4], title: 'Catacomb · Bow stowed' },
  'bow-return': { camera: [2.95, 2.6, 2.95], title: 'Catacomb · Bow re-equipped' },
};

async function reviewCamera(page) {
  // For close-ups only. All poses and equipment still come from play.
  await page.route(/\/render\/camera\.ts(?:\?|$)/, async (route) => {
    const response = await route.fetch();
    const source = await response.text();
    const anchor = 'out.target.x = at.x;';
    assert(source.includes(anchor), 'Review camera hook moved');
    const code = `
      const review = globalThis.hunterReview;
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
    await route.fulfill({
      response,
      body: source.replace(
        anchor,
        'figure.root.enabled = (share > 0 && (!globalThis.hunterReview || id === view.player)) || warm !== null;',
      ),
    });
  });
}

function trackAssets(page) {
  const errors = [];
  const files = [];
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
    if (/\/playcanvas\.js$/.test(url.pathname)) library = url.href;
    if (!/\/(?:hunter|knight|rogue-hooded)(?:-[\w-]+)?\.glb$/.test(url.pathname)) return;
    if (url.searchParams.has('import') || url.searchParams.has('url')) return;
    const name = url.pathname.split('/').at(-1);
    files.push({ name, matches: () => response.body().then((bytes) => bytes.equals(expected)) });
  });
  return { errors, files, library: () => library };
}

async function assetsAre(track, room) {
  const body = rehearsal ? 'knight' : 'hunter';
  const bodies = track.files.filter(({ name }) => name.startsWith(body));
  assert(bodies.length > 0, `No ${body} player model fetched in ${room}`);
  const downloaded = await Promise.all(bodies.map(({ matches }) => matches()));
  assert(downloaded.every(Boolean), `Unexpected GLB served for ${body} in ${room}`);
  assert(
    track.files.some(({ name }) => name.startsWith('rogue-hooded')),
    'The stock crossbow source model did not load',
  );
  assert.deepEqual(track.errors, [], `Renderer errors in ${room}`);
  console.log(`Verified served player GLB bytes in ${room}`);
}

async function open(page, room) {
  const width = 640;
  const height = 560;
  await page.setViewportSize({ width, height });
  const url = new URL(base);
  const off = process.argv.includes('--lean')
    ? 'soft,occlusion,shadows,fog,bloom'
    : 'soft,occlusion';
  url.search = new URLSearchParams({
    room,
    class: 'hunter',
    width,
    height,
    paused: '1',
    atlas: '1024',
    seed: '1',
    off,
    hud: '1',
  });
  await page.goto(url.href);
  await page.waitForFunction(() => globalThis.__mastema != null, null, { timeout: 120_000 });
  await page.evaluate(() => globalThis.__mastema.ready);
  console.log(`Opened ${room} with the Hunter`);
}

const frame = (page, tick) => page.evaluate((next) => globalThis.__mastema.frame(next), tick);
const run = (page, tick) => page.evaluate((next) => globalThis.__mastema.run(next), tick);
const play = (page, ...commands) =>
  page.evaluate((next) => globalThis.__mastema.play(next), commands);
const character = (page, index = 0) =>
  page.evaluate((id) => globalThis.__mastema.state().characters[id], index);
const events = (page) => page.evaluate(() => globalThis.__mastema.events());
const stock = async (page, skill) =>
  Number(await page.locator(`[data-skill="${skill}"] em`).innerText());

async function equipment(page, track) {
  const library = track.library();
  assert(library, 'Vite did not load PlayCanvas. Use a Mastema development server.');
  return await page.evaluate(
    async ({ url, rehearsal }) => {
      const { AppBase, Vec3 } = await import(url);
      const actor = AppBase.getApplication()?.root.findByName('hunter');
      if (!actor) throw new Error('Hunter figure is missing');
      const inspect = (name) => {
        const node = actor.findByName(name);
        const meshes = node?.enabled
          ? node
              .findComponents('render')
              .filter((component) => component.enabled)
              .flatMap((component) => component.meshInstances)
              .filter((instance) => instance.visible)
          : [];
        return {
          parent: node?.parent?.name,
          drawn: meshes.length > 0,
          skinned: meshes.every(({ skinInstance }) => Boolean(skinInstance)),
          textured: meshes.every(
            ({ material }) => material.diffuseMap && material.normalMap && material.metalnessMap,
          ),
          flash: meshes.length > 0 && meshes.every(({ material }) => !material.diffuseMap),
        };
      };
      if (!rehearsal) {
        for (const name of ['Hunter', 'Hunter_Capelet', 'Hunter_Quiver']) {
          const piece = inspect(name);
          if (!piece.drawn || (name !== 'Hunter_Quiver' && !piece.skinned)) {
            throw new Error(`${name} is missing the expected rendered mesh`);
          }
        }
      }
      const rotations = Object.fromEntries(
        ['upperarm.r', 'upperarm.l', 'upperleg.r', 'upperleg.l'].map((name) => {
          const { x, y, z, w } = actor.findByName(name).getLocalRotation();
          return [name, [x, y, z, w]];
        }),
      );
      let bowstring;
      if (!rehearsal) {
        const rightHand = actor.findByName('handslot.r')?.getPosition();
        const center = (name) =>
          actor
            .findByName(name)
            ?.getWorldTransform()
            .transformPoint(new Vec3(0, 1, 0));
        const top = center('Hunter_StringTop');
        const bottom = center('Hunter_StringBottom');
        if (rightHand && top && bottom) {
          bowstring = { gap: top.distance(bottom), reach: top.distance(rightHand) };
        }
      }
      return {
        bow: inspect('1H_Sword_Offhand'),
        crossbow: inspect('1H_Crossbow'),
        knife: inspect('1H_Sword'),
        sheathed: inspect('Hunter_Sheathed'),
        rotations,
        bowstring,
      };
    },
    { url: library, rehearsal },
  );
}

async function expectEquipment(
  page,
  track,
  { bow = 'handslot.l', crossbow = 'chest', knife = 'hips', fullyDrawn = false } = {},
) {
  const gear = await equipment(page, track);
  for (const [name, parent] of Object.entries({ bow, crossbow, knife })) {
    const item = gear[name];
    if (name === 'knife' && !rehearsal) {
      assert.equal(gear.sheathed.drawn, parent === 'hips', 'Sheathed knife visibility');
      assert.equal(item.drawn, parent !== 'hips', 'Bare knife visibility');
      if (parent === 'hips') {
        assert(gear.sheathed.textured && gear.sheathed.skinned);
        assert.equal(item.parent, parent);
        continue;
      }
    }
    assert(item.drawn, `The ${name} has no drawn mesh`);
    assert.equal(item.parent, parent, `The ${name} is on the wrong bone`);
    if (!rehearsal && !item.flash && name !== 'crossbow') {
      assert(item.textured, `The ${name} lost its painted maps`);
    }
  }
  if (!rehearsal && fullyDrawn) {
    assert(gear.bowstring, 'Bowstring draw nodes or right hand socket are missing');
    const { gap, reach } = gear.bowstring;
    assert(gap < 0.008, `Bowstring center separated by ${gap.toFixed(3)} m`);
    assert(reach < 0.14, `Drawn bowstring is ${reach.toFixed(3)} m from the right hand socket`);
    console.log(`Bowstring joined at the draw hand (${reach.toFixed(3)} m from socket)`);
  }
  return gear.rotations;
}

async function draw(page, name, tick) {
  if (!name || smokeOnly) return frame(page, tick);
  await page.evaluate((camera) => {
    globalThis.hunterReview = { camera };
  }, views[name].camera);
  try {
    await frame(page, tick);
    await page.locator('#vitals').evaluate((element) => (element.style.visibility = 'hidden'));
    await page
      .locator('canvas')
      .first()
      .screenshot({ path: join(output, name + '.png') });
  } finally {
    await page.locator('#vitals').evaluate((element) => (element.style.visibility = ''));
    await page.evaluate(() => {
      delete globalThis.hunterReview;
    });
  }
}

async function commandAt(page, tick, ...commands) {
  await run(page, tick);
  await play(page, ...commands);
}

const moved = (from, to, distance) =>
  Math.hypot(to.position.x - from.position.x, to.position.z - from.position.z) > distance;

async function aimAttack(page, tick, skill) {
  const { position } = await character(page, 1);
  await commandAt(page, tick, aim(position.x, position.z), use(skill));
}

async function practice(browser) {
  const page = await browser.newPage();
  const track = trackAssets(page);
  try {
    if (!smokeOnly) await reviewCamera(page);
    await open(page, 'practice');
    await frame(page, 1);
    assert.equal((await character(page)).character, 'hunter');
    const idle = await expectEquipment(page, track);
    assert.equal(await stock(page, 'quick-shot'), 20);
    assert.equal(await stock(page, 'crippling-bolt'), 10);
    await draw(page, 'front', 1);
    await aimAttack(page, 1, 'quick-shot');
    await draw(page, 'quick', 29);
    const drawn = await expectEquipment(page, track, { fullyDrawn: true });
    assert.notDeepEqual(
      drawn['upperarm.l'],
      idle['upperarm.l'],
      'Bow draw did not animate the left arm',
    );

    await frame(page, 66);
    assert.equal(await stock(page, 'quick-shot'), 19);
    const beforeRun = await character(page);
    await commandAt(page, 66, move(1, 0, 'run'));
    await draw(page, 'run', 87);
    const runner = await character(page);
    assert(moved(beforeRun, runner, 0.5) && runner.intent.pace === 'run', 'Hunter did not run');
    const running = await expectEquipment(page, track);
    assert.notDeepEqual(
      running['upperleg.l'],
      idle['upperleg.l'],
      'Hunter did not animate his stride',
    );
    await commandAt(page, 90, move(0, 0));

    await aimAttack(page, 97, 'aimed-shot');
    await draw(page, 'aimed', 148);
    await expectEquipment(page, track, { fullyDrawn: true });
    await frame(page, 192);
    assert.equal(await stock(page, 'aimed-shot'), 18);

    await aimAttack(page, 193, 'crippling-bolt');
    await draw(page, 'bolt', 226);
    const bolt = await expectEquipment(page, track, { bow: 'chest', crossbow: 'handslot.r' });
    await draw(page, 'reload', 261);
    const reload = await expectEquipment(page, track, { bow: 'chest', crossbow: 'handslot.r' });
    assert.notDeepEqual(
      reload['upperarm.r'],
      bolt['upperarm.r'],
      'Crossbow reload did not animate the weapon arm',
    );
    await frame(page, 348);
    await expectEquipment(page, track);
    assert.equal(await stock(page, 'crippling-bolt'), 9);

    const loosed = (await events(page))
      .filter(({ kind, character }) => kind === 'loosed' && character === 0)
      .map(({ skill }) => skill);
    assert.deepEqual(loosed, ['quick-shot', 'aimed-shot', 'crippling-bolt']);
    const sounds = await page.evaluate(() => globalThis.__mastema.sounds());
    if (sounds.length) assert(sounds.includes('crossbowReload'), 'No crossbow reload sound');
    console.log('Verified both bow shots, crossbow bolt and the full reload');

    await commandAt(page, 349, move(-1, 0));
    await commandAt(page, 396, move(0, 0));
    await frame(page, 398);
    await aimAttack(page, 398, 'knife');
    await draw(page, 'knife', 422);
    const knife = await expectEquipment(page, track, { bow: 'chest', knife: 'handslot.r' });
    assert.notDeepEqual(
      knife['upperarm.r'],
      idle['upperarm.r'],
      'Knife did not animate the weapon arm',
    );
    await frame(page, 457);
    await expectEquipment(page, track);
    const hits = (await events(page)).some(
      ({ kind, by, skill }) => kind === 'hit' && by === 0 && skill === 'knife',
    );
    assert(hits, 'Knife did not hit the practice target');
    console.log('Verified knife draw, hit and return to the belt');
    await assetsAre(track, 'practice');
  } finally {
    await page.close();
  }
}

const holdsTorch = (page) =>
  page.evaluate(() =>
    Boolean(globalThis.__mastema.torches()?.some((torch) => torch.carriedBy === 0 && torch.hand)),
  );

async function catacomb(browser) {
  const page = await browser.newPage();
  const track = trackAssets(page);
  try {
    if (!smokeOnly) await reviewCamera(page);
    await open(page, 'catacomb');
    await frame(page, 6);
    await expectEquipment(page, track, { bow: 'chest' });
    assert(await holdsTorch(page), 'The Hunter started without a torch');
    await page.screenshot({ path: join(output, 'gameplay-torch.png') });
    const { position } = await character(page);
    await commandAt(page, 6, aim(position.x + 2, position.z));
    await draw(page, 'torch', 31);
    await commandAt(page, 31, { kind: 'drop', character: 0 });
    await draw(page, 'bow-return', 80);
    await expectEquipment(page, track);
    assert(!(await holdsTorch(page)), 'Torch stayed in hand');
    await commandAt(page, 80, { kind: 'interact', character: 0 });
    await frame(page, 143);
    await expectEquipment(page, track, { bow: 'chest' });
    assert(await holdsTorch(page), 'Torch did not return to the left hand');
    await assetsAre(track, 'catacomb');
    console.log('Verified bow stow, draw and stow while dropping and picking up a torch');
  } finally {
    await page.close();
  }
}

async function contactSheet() {
  const width = 405;
  const height = 382;
  const spacing = 12;
  const names = [
    'front',
    'quick',
    'aimed',
    'bolt',
    'reload',
    'knife',
    'run',
    'torch',
    'bow-return',
  ];
  const placements = await Promise.all(
    names.map(async (name, i) => {
      const caption = Buffer.from(
        `<svg width="${width}" height="31"><rect width="${width}" height="31" fill="#1e1713"/><text x="15" y="21" fill="#e1c4a4" font-family="sans-serif" font-size="15">${views[name].title}</text></svg>`,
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
  const sheet = join(output, 'poses.png');
  await sharp({
    create: {
      width: 3 * width + 4 * spacing,
      height: 3 * height + 4 * spacing,
      channels: 3,
      background: '#100c0a',
    },
  })
    .composite(placements)
    .png()
    .toFile(sheet);
  console.log(`Rendered ${sheet}`);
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
  await practice(browser);
  await catacomb(browser);
  if (!smokeOnly) await contactSheet();
} finally {
  await browser.close();
}
