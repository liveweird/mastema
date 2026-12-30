// Cuts a TrueType font down to the characters named and writes it as WOFF2, with nothing but Node.
// The ids of the glyphs stay, only the outlines of those left out are emptied; so kerning keeps
// working. Ligatures and alternates (GSUB) go, but figures all of one height ("lnum") become the
// figures of the font, where it has them. A variable font stays variable.
// With "whole" nothing is changed but the wrapping: for fonts whose name is reserved.
//   node font.mjs <from.ttf> <to.woff2> [whole]
import { readFileSync, writeFileSync } from 'node:fs';
import { brotliCompressSync, constants } from 'node:zlib';

const LATIN = [...Array(95).keys()].map((n) => 32 + n);
const MORE = [...' ·×°–—‘’“”…←↑→↓©éèüöäß'].map((c) => c.codePointAt(0));

export function woff2(ttf, keep = new Set([...LATIN, ...MORE])) {
  const v = new DataView(ttf.buffer, ttf.byteOffset, ttf.byteLength);
  const tables = new Map();
  for (let i = 0; i < v.getUint16(4); i++) {
    const at = 12 + i * 16;
    const tag = ttf.toString('latin1', at, at + 4);
    const from = v.getUint32(at + 8);
    tables.set(tag, Buffer.from(ttf.subarray(from, from + v.getUint32(at + 12))));
  }
  if (keep) {
    const gsub = tables.get('GSUB');
    for (const tag of ['DSIG', 'GSUB', 'FFTM', 'VDMX', 'hdmx', 'LTSH', 'STAT', 'meta'])
      tables.delete(tag);
    if (tables.has('GPOS')) tables.delete('kern');
    const lining = readLining(gsub);
    const cmap = readCmap(tables.get('cmap'));
    for (const [code, glyph] of cmap) cmap.set(code, lining.get(glyph) ?? glyph);
    const chosen = [...cmap].filter(([code]) => keep.has(code)).sort((a, b) => a[0] - b[0]);
    const long = tables.get('head').readInt16BE(50) === 1;
    const count = tables.get('maxp').readUInt16BE(4);
    const loca = tables.get('loca');
    const glyf = tables.get('glyf');
    const at = (g) => (long ? loca.readUInt32BE(g * 4) : loca.readUInt16BE(g * 2) * 2);
    const glyphs = new Set([0, ...chosen.map(([, g]) => g)]);
    for (const g of glyphs) {
      if (at(g + 1) === at(g) || glyf.readInt16BE(at(g)) >= 0) continue;
      for (let p = at(g) + 10, flags = 32; flags & 32;) {
        flags = glyf.readUInt16BE(p);
        glyphs.add(glyf.readUInt16BE(p + 2));
        p += 4 + (flags & 1 ? 4 : 2) + (flags & 8 ? 2 : flags & 64 ? 4 : flags & 128 ? 8 : 0);
      }
    }
    const offsets = Buffer.alloc((count + 1) * 4);
    const parts = [];
    let length = 0;
    for (let g = 0; g < count; g++) {
      offsets.writeUInt32BE(length, g * 4);
      if (!glyphs.has(g)) continue;
      const part = glyf.subarray(at(g), at(g + 1));
      parts.push(part, Buffer.alloc(-part.length & 3));
      length += part.length + (-part.length & 3);
    }
    offsets.writeUInt32BE(length, count * 4);
    tables.set('glyf', Buffer.concat(parts));
    tables.set('loca', offsets);
    tables.get('head').writeInt16BE(1, 50);
    if (tables.has('gvar')) tables.set('gvar', cutGvar(tables.get('gvar'), glyphs));
    tables.set('cmap', writeCmap(chosen));
    const post = Buffer.from(tables.get('post').subarray(0, 32));
    post.writeUInt32BE(0x00030000, 0);
    tables.set('post', post);
  }
  return pack(tables, v.getUint32(0));
}

function readCmap(cmap) {
  const map = new Map();
  for (let i = 0; i < cmap.readUInt16BE(2); i++) {
    const at = cmap.readUInt32BE(4 + i * 8 + 4);
    const platform = cmap.readUInt16BE(4 + i * 8);
    if (cmap.readUInt16BE(at) !== 4 || (platform !== 3 && platform !== 0)) continue;
    const n = cmap.readUInt16BE(at + 6) / 2;
    for (let s = 0; s < n; s++) {
      const end = cmap.readUInt16BE(at + 14 + s * 2);
      const start = cmap.readUInt16BE(at + 16 + (n + s) * 2);
      const delta = cmap.readUInt16BE(at + 16 + (2 * n + s) * 2);
      const slot = at + 16 + (3 * n + s) * 2;
      const range = cmap.readUInt16BE(slot);
      for (let code = start; code <= end && code !== 0xffff; code++) {
        const raw = range ? cmap.readUInt16BE(slot + range + (code - start) * 2) : code;
        const glyph = range && !raw ? 0 : (raw + delta) & 0xffff;
        if (glyph) map.set(code, glyph);
      }
    }
  }
  return map;
}

/** The glyphs of a coverage table, in its order: a list of them, or a list of runs. */
function covered(table, at) {
  const u = (more) => table.readUInt16BE(at + more);
  const each = [...Array(u(2)).keys()];
  if (u(0) === 1) return each.map((i) => u(4 + i * 2));
  return each.flatMap((i) => {
    const first = u(4 + i * 6);
    return [...Array(u(6 + i * 6) - first + 1).keys()].map((n) => first + n);
  });
}

/** Which glyph stands for which under the feature "lnum": lists of one for one, by their glyphs. */
function readLining(gsub) {
  const map = new Map();
  if (!gsub) return map;
  const u = (at) => gsub.readUInt16BE(at);
  const features = u(6);
  const lookups = u(8);
  for (let i = 0; i < u(features); i++) {
    const record = features + 2 + i * 6;
    if (gsub.toString('latin1', record, record + 4) !== 'lnum') continue;
    const feature = features + u(record + 4);
    for (let l = 0; l < u(feature + 2); l++) {
      const lookup = lookups + u(lookups + 2 + u(feature + 4 + l * 2) * 2);
      for (let s = 0; s < u(lookup + 4); s++) {
        const table = lookup + u(lookup + 6 + s * 2);
        const from = table + u(table + 2);
        if (u(lookup) !== 1)
          throw new Error('lnum is kept in a form that this script does not read');
        covered(gsub, from).forEach((glyph, g) => {
          map.set(glyph, u(table) === 1 ? (glyph + u(table + 4)) & 0xffff : u(table + 6 + g * 2));
        });
      }
    }
  }
  return map;
}

/** One table of format 4, a segment for each character. */
function writeCmap(chosen) {
  const segments = [...chosen.map(([code, glyph]) => [code, (glyph - code) & 0xffff]), [0xffff, 1]];
  const n = segments.length;
  const body = Buffer.alloc(16 + n * 8);
  const power = 2 ** Math.floor(Math.log2(n));
  body.writeUInt16BE(4, 0);
  body.writeUInt16BE(body.length, 2);
  body.writeUInt16BE(n * 2, 6);
  body.writeUInt16BE(power * 2, 8);
  body.writeUInt16BE(Math.log2(power), 10);
  body.writeUInt16BE((n - power) * 2, 12);
  segments.forEach(([code, delta], s) => {
    body.writeUInt16BE(code, 14 + s * 2);
    body.writeUInt16BE(code, 16 + (n + s) * 2);
    body.writeUInt16BE(delta, 16 + (2 * n + s) * 2);
  });
  const head = Buffer.alloc(12);
  head.writeUInt16BE(1, 2);
  head.writeUInt16BE(3, 4);
  head.writeUInt16BE(1, 6);
  head.writeUInt32BE(12, 8);
  return Buffer.concat([head, body]);
}

function cutGvar(gvar, glyphs) {
  const count = gvar.readUInt16BE(12);
  const long = gvar.readUInt16BE(14) & 1;
  const data = gvar.readUInt32BE(16);
  const at = (g) => (long ? gvar.readUInt32BE(20 + g * 4) : gvar.readUInt16BE(20 + g * 2) * 2);
  const shared = gvar.subarray(
    gvar.readUInt32BE(8),
    gvar.readUInt32BE(8) + gvar.readUInt16BE(6) * gvar.readUInt16BE(4) * 2,
  );
  const head = Buffer.alloc(20 + (count + 1) * 4);
  gvar.copy(head, 0, 0, 20);
  head.writeUInt16BE(1, 14);
  head.writeUInt32BE(head.length, 8);
  head.writeUInt32BE(head.length + shared.length, 16);
  const parts = [];
  let length = 0;
  for (let g = 0; g < count; g++) {
    head.writeUInt32BE(length, 20 + g * 4);
    if (!glyphs.has(g)) continue;
    parts.push(gvar.subarray(data + at(g), data + at(g + 1)));
    length += at(g + 1) - at(g);
  }
  head.writeUInt32BE(length, 20 + count * 4);
  return Buffer.concat([head, shared, ...parts]);
}

const KNOWN =
  'cmap head hhea hmtx maxp name OS/2 post cvt  fpgm glyf loca prep CFF  VORG EBDT EBLC gasp hdmx kern LTSH PCLT VDMX vhea vmtx BASE GDEF GPOS GSUB EBSC JSTF MATH CBDT CBLC COLR CPAL SVG  sbix acnt avar bdat bloc bsln cvar fdsc feat fmtx fvar gvar hsty just lcar mort morx opbd prop trak Zapf Silf Glat Gloc Feat Sill';

function pack(tables, flavor) {
  const tags = [...tables.keys()].filter((t) => t !== 'loca').sort();
  tags.splice(tags.indexOf('glyf') + 1, 0, 'loca');
  const base128 = (n) => {
    const out = [n & 127];
    for (n >>>= 7; n; n >>>= 7) out.unshift((n & 127) | 128);
    return out;
  };
  const directory = [];
  let sfnt = 12 + tags.length * 16;
  for (const tag of tags) {
    let known = -1;
    for (let i = 0; i * 5 < KNOWN.length; i++) if (KNOWN.slice(i * 5, i * 5 + 4) === tag) known = i;
    const flags = (known < 0 ? 63 : known) | (tag === 'glyf' || tag === 'loca' ? 0xc0 : 0);
    directory.push(flags, ...(known < 0 ? Buffer.from(tag, 'latin1') : []));
    directory.push(...base128(tables.get(tag).length));
    sfnt += (tables.get(tag).length + 3) & ~3;
  }
  const data = Buffer.concat(tags.map((t) => tables.get(t)));
  const packed = brotliCompressSync(data, {
    params: {
      [constants.BROTLI_PARAM_MODE]: constants.BROTLI_MODE_FONT,
      [constants.BROTLI_PARAM_QUALITY]: 11,
      [constants.BROTLI_PARAM_LGWIN]: 24,
      [constants.BROTLI_PARAM_SIZE_HINT]: data.length,
    },
  });
  const size = 48 + directory.length + packed.length;
  const head = Buffer.alloc(48);
  head.write('wOF2', 0, 'latin1');
  head.writeUInt32BE(flavor, 4);
  head.writeUInt32BE((size + 3) & ~3, 8);
  head.writeUInt16BE(tags.length, 12);
  head.writeUInt32BE(sfnt, 16);
  head.writeUInt32BE(packed.length, 20);
  head.writeUInt16BE(1, 24);
  return Buffer.concat([head, Buffer.from(directory), packed, Buffer.alloc(-size & 3)]);
}

if (process.argv[1] === import.meta.filename) {
  const [from, to, all] = process.argv.slice(2);
  const out = woff2(readFileSync(from), all ? null : undefined);
  writeFileSync(to, out);
  console.log(to, out.length);
}
