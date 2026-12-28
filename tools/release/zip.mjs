// A zip and nothing more, over node:zlib: the container has no `zip`. Files only, without ZIP64,
// which a release of some 20 MB does not need. Folders come with the names of their files.

import { crc32, deflateRawSync, inflateRawSync } from 'node:zlib';

const LOCAL = 0x04034b50;
const CENTRAL = 0x02014b50;
const END = 0x06054b50;
const VERSION = 20;
/** Names are UTF-8. */
const UTF8 = 0x0800;
const STORED = 0;
const DEFLATED = 8;

/** A date as MS-DOS has it, to 2 s: the time, then the day. */
const stamp = (date) => [
  (date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1),
  ((date.getFullYear() - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate(),
];

/** A record: its fields, each two bytes wide or four. */
function record(...fields) {
  const bytes = Buffer.alloc(fields.reduce((sum, [width]) => sum + width, 0));
  let at = 0;
  for (const [width, value] of fields) {
    at = width === 2 ? bytes.writeUInt16LE(value, at) : bytes.writeUInt32LE(value, at);
  }
  return bytes;
}

/** `entries` lists `{ name, data }`, a name with `/` between its folders. */
export function zipOf(entries, date) {
  const [time, day] = stamp(date);
  const files = [];
  const listed = [];
  let offset = 0;
  for (const { name, data } of entries) {
    const path = Buffer.from(name);
    const deflated = deflateRawSync(data, { level: 9 });
    const method = deflated.length < data.length ? DEFLATED : STORED;
    const body = method === DEFLATED ? deflated : data;
    // What the header before a file and its line in the list both say of it.
    const about = [
      [2, VERSION],
      [2, UTF8],
      [2, method],
      [2, time],
      [2, day],
      [4, crc32(data)],
      [4, body.length],
      [4, data.length],
      [2, path.length],
      // No extra field.
      [2, 0],
    ];
    const header = record([4, LOCAL], ...about);
    files.push(header, path, body);
    // The line in the list adds: no comment, the first disk, no attributes, and where the file is.
    listed.push(
      record([4, CENTRAL], [2, VERSION], ...about, [2, 0], [2, 0], [2, 0], [4, 0], [4, offset]),
      path,
    );
    offset += header.length + path.length + body.length;
  }
  const list = Buffer.concat(listed);
  const end = record(
    [4, END],
    [2, 0],
    [2, 0],
    [2, entries.length],
    [2, entries.length],
    [4, list.length],
    [4, offset],
    [2, 0],
  );
  return Buffer.concat([...files, list, end]);
}

/** The files of a zip that `zipOf` wrote, each as `{ name, data }`. A damaged one throws. */
export function unzip(zip) {
  // The last record, which has no comment after it here.
  const end = zip.length - 22;
  if (zip.readUInt32LE(end) !== END) throw new Error('Not a zip that this can read');
  let at = zip.readUInt32LE(end + 16);
  return Array.from({ length: zip.readUInt16LE(end + 10) }, () => {
    const method = zip.readUInt16LE(at + 10);
    const sum = zip.readUInt32LE(at + 16);
    const length = zip.readUInt32LE(at + 20);
    const nameLength = zip.readUInt16LE(at + 28);
    const offset = zip.readUInt32LE(at + 42);
    const name = zip.toString('utf8', at + 46, at + 46 + nameLength);
    at += 46 + nameLength;
    const start = offset + 30 + nameLength;
    const body = zip.subarray(start, start + length);
    const data = method === DEFLATED ? inflateRawSync(body) : Buffer.from(body);
    if (crc32(data) !== sum) throw new Error(`${name} is damaged in the zip`);
    return { name, data };
  });
}
