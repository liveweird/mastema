// The figures of ADR 0004: what Jolt adds to the bundle, how long it takes to start and what a
// ray costs, in Node and in Chromium. Run it in the container:
//   docker compose run --build --rm dev node apps/game/scripts/measure-physics.mjs
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { cpus } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';

import { chromium } from '@playwright/test';
import { build } from 'vite';

const STARTS = 10;

const here = (path) => fileURLToPath(new URL(path, import.meta.url));
const appRoot = here('..');
const probe = here('physics-probe.mjs');

async function bundle(options) {
  const result = await build({
    root: appRoot,
    configFile: here('../vite.config.ts'),
    logLevel: 'error',
    ...options,
    build: { write: false, ...options.build },
  });
  return [result].flat().flatMap(({ output }) => output);
}

function sizes(files) {
  const contents = files.map((file) => Buffer.from(file.code ?? file.source));
  return {
    files: files.length,
    raw: contents.reduce((sum, content) => sum + content.length, 0),
    gzip: contents.reduce((sum, content) => sum + gzipSync(content).length, 0),
  };
}

/** Makes the game build Jolt in, which it will only do by itself from the next slice. */
const addJolt = {
  name: 'add-jolt',
  transform(code, id) {
    if (!id.endsWith('/src/main.ts')) return null;
    return (
      `${code}\nimport { createJoltWorld } from './world/jolt-world';\n` +
      `import { ROOM_BOXES } from './scene/room-boxes';\n` +
      `globalThis.joltWorld = createJoltWorld(ROOM_BOXES);\n`
    );
  },
};

async function bundleSizes() {
  const without = sizes(await bundle({ build: {} }));
  const withJolt = sizes(await bundle({ build: {}, plugins: [addJolt] }));
  // The other flavour of the package, with the WebAssembly in a file of its own, as published.
  const dist = here('../../../node_modules/jolt-physics/dist/');
  const separate = sizes(
    ['jolt-physics.wasm.js', 'jolt-physics.wasm.wasm'].map((name) => ({
      source: readFileSync(dist + name),
    })),
  );
  return {
    game: without,
    gameWithJolt: withJolt,
    added: { raw: withJolt.raw - without.raw, gzip: withJolt.gzip - without.gzip },
    separateWasmFlavour: separate,
  };
}

function inNode() {
  const run = (code) =>
    JSON.parse(
      execFileSync(process.execPath, ['--input-type=module', '--eval', code], {
        encoding: 'utf8',
      }),
    );
  const url = JSON.stringify(pathToFileURL(probe).href);
  const starts = Array.from({ length: STARTS }, () =>
    run(`
      const start = performance.now();
      const probe = await import(${url});
      console.log(JSON.stringify(await probe.startUp(start)));
    `),
  );
  const rays = run(`
    const probe = await import(${url});
    console.log(JSON.stringify(await probe.rayCosts()));
  `);
  return { version: process.version, starts, rays };
}

/** Serves a blank page and the bundle, isolated so that Chromium's clock is fine-grained. */
async function serve(files) {
  const scripts = new Map(files.map((file) => [`/${file.fileName}`, file.code]));
  const server = createServer((request, response) => {
    const script = scripts.get(request.url);
    const isScript = script !== undefined;
    response.writeHead(200, {
      'Content-Type': isScript ? 'text/javascript' : 'text/html',
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Embedder-Policy': 'require-corp',
    });
    response.end(isScript ? script : '<!doctype html><link rel="icon" href="data:," />');
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { url: `http://127.0.0.1:${server.address().port}/`, close: () => server.close() };
}

async function inChromium() {
  const files = await bundle({
    build: { lib: { entry: probe, formats: ['es'] }, minify: true },
  });
  const server = await serve(files);
  const entry = `/${files.find((file) => file.isEntry).fileName}`;

  /** Runs `work` in a new browser, so that nothing compiled before is reused. */
  const inNewBrowser = async (work) => {
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage();
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      page.on('console', (message) => {
        if (message.type() === 'error') errors.push(message.text());
      });
      await page.goto(server.url);
      const result = await page.evaluate(work, entry);
      if (errors.length > 0) throw new Error(errors.join('\n'));
      return { version: browser.version(), result };
    } finally {
      await browser.close();
    }
  };

  try {
    const starts = [];
    for (let i = 0; i < STARTS; i++) {
      const { result } = await inNewBrowser(async (url) => {
        const start = performance.now();
        const probe = await import(url);
        return probe.startUp(start);
      });
      starts.push(result);
    }
    const { version, result: rays } = await inNewBrowser(async (url) => {
      const probe = await import(url);
      return probe.rayCosts();
    });
    return { version, starts, rays };
  } finally {
    server.close();
  }
}

/** The median of the values, with the smallest and the largest. */
function spread(values, digits) {
  const sorted = values.toSorted((a, b) => a - b);
  const middle = (sorted.length - 1) / 2;
  const median = (sorted[Math.floor(middle)] + sorted[Math.ceil(middle)]) / 2;
  const show = (value) => value.toFixed(digits);
  return `${show(median)} (${show(sorted[0])} to ${show(sorted.at(-1))})`;
}

function report(where, { version, starts, rays }) {
  console.log(`\n${where} ${version}`);
  for (const [key, what] of [
    ['load', 'load the module'],
    ['world', 'build the room and cast a ray'],
    ['total', 'start-up in all'],
  ]) {
    const values = starts.map((start) => start[key]);
    console.log(`  ${what}, ms, ${STARTS} fresh starts: ${spread(values, 1)}`);
  }
  for (const { scene, lines, worldMegabytes, jolt, fake } of rays) {
    console.log(`  ${scene}: ${worldMegabytes.toFixed(2)} MB of Jolt's memory`);
    for (const [name, { batches, blocked }] of [
      ['Jolt', jolt],
      ['FakeWorld', fake],
    ]) {
      console.log(
        `    ${name}, microseconds per ray, ${batches.length} batches of ${lines}: ` +
          `${spread(batches, 3)}; ${(100 * blocked).toFixed(1)} % blocked`,
      );
    }
  }
}

console.log(`${process.arch}, ${cpus().length} CPUs`);
const bytes = await bundleSizes();
console.log('\nBundle, in bytes, gzip at its default level');
for (const [what, { raw, gzip }] of Object.entries(bytes)) {
  console.log(`  ${what}: ${raw} raw, ${gzip} gzip`);
}
report('Node', inNode());
report('Chromium', await inChromium());
