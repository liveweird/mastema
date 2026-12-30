// Opens a release as a player would: the zip is unpacked into a folder below the root of a web
// server, the title shows the version, and practice starts and draws. No request may fail and
// nothing may be logged as an error. `make release` runs it; it is none of the browser tests.

import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, extname, join, sep } from 'node:path';

import { chromium } from '@playwright/test';
import sharp from 'sharp';

// The browser of the tests: WebGPU without a GPU.
import browserTests from '../../playwright.config.ts';
import { unzip } from './zip.mjs';

/** Where the zip is unpacked, below the root of the server. */
const BELOW = 'games/mastema';
const TYPES = {
  '.css': 'text/css; charset=utf-8',
  '.glb': 'model/gltf-binary',
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
};
/** SwiftShader builds the shaders of a room slowly, and more slowly on a busy machine. */
const PATIENCE = 120_000;

function unpack(zip, folder) {
  for (const { name, data } of unzip(readFileSync(zip))) {
    const file = join(folder, name);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, data);
  }
}

/** A plain server of the files of `root`, as any web server would be. */
async function serve(root) {
  const server = createServer((request, response) => {
    const path = decodeURIComponent(new URL(request.url, 'http://server').pathname);
    const file = join(root, path, path.endsWith('/') ? 'index.html' : '');
    try {
      if (!file.startsWith(root + sep)) throw new Error('outside the root');
      const body = readFileSync(file);
      response.writeHead(200, {
        'content-type': TYPES[extname(file)] ?? 'application/octet-stream',
      });
      response.end(body);
    } catch {
      response.writeHead(404);
      response.end();
    }
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { url: `http://127.0.0.1:${server.address().port}`, close: () => server.close() };
}

/** Whether a picture is more than one flat colour. */
async function isDrawn(png) {
  const { channels } = await sharp(png).stats();
  return channels.some((channel) => channel.max - channel.min > 32);
}

async function play(page, address, version, picture) {
  await page.goto(address);
  await page.getByRole('heading', { name: 'Mastema' }).waitFor();
  await page.getByText(version, { exact: true }).waitFor();

  await page.getByRole('button', { name: 'Practice' }).click();
  await page.waitForURL(/\?room=practice&/);
  await page.waitForFunction('window.__mastema');
  await page.locator('#loading').waitFor({ state: 'hidden' });

  const until = Date.now() + PATIENCE;
  // The page lies over the canvas, so it is hidden: what is left is what the game drew.
  const style = '#hud, #readout { visibility: hidden }';
  while (!(await isDrawn(await page.screenshot({ path: picture, style })))) {
    if (Date.now() > until) throw new Error('Practice starts, but nothing is drawn');
  }
}

/** Throws unless the release in `zip` plays; `picture` gets what it showed. */
export async function checkZip(zip, version, picture) {
  const root = mkdtempSync(join(tmpdir(), 'mastema-release-'));
  const faults = [];
  let server;
  let browser;
  try {
    unpack(zip, join(root, BELOW));
    server = await serve(root);
    browser = await chromium.launch(browserTests.use.launchOptions);
    const page = await browser.newPage({ viewport: browserTests.use.viewport });
    page.setDefaultTimeout(PATIENCE);
    page.on('pageerror', (error) => faults.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error') faults.push(message.text());
    });
    page.on('requestfailed', (request) => {
      // The browser drops what a page is still loading as the player goes on from it, such as the
      // glass of the button that he has just pointed at. A file that is not there answers 404.
      if (request.failure()?.errorText === 'net::ERR_ABORTED') return;
      faults.push(`failed: ${request.url()}`);
    });
    page.on('response', (response) => {
      if (response.status() >= 400) faults.push(`${response.status()}: ${response.url()}`);
    });
    try {
      await play(page, `${server.url}/${BELOW}/mastema-${version}/`, version, picture);
    } catch (error) {
      // What the page said is what explains a step that did not come.
      throw new Error([error.message, ...faults].join('\n'), { cause: error });
    }
    if (faults.length > 0) throw new Error(faults.join('\n'));
  } finally {
    await browser?.close();
    server?.close();
    rmSync(root, { recursive: true, force: true });
  }
}
