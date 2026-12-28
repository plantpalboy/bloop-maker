// Minimal .zip writer (no compression), so a set of files arrives as one download.

const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

export function crc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (const b of data) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export function makeZip(files: { name: string; data: Uint8Array }[]): Uint8Array {
  const parts: Uint8Array[] = [];
  const directory: Uint8Array[] = [];
  let offset = 0;

  for (const f of files) {
    const name = new TextEncoder().encode(f.name);
    const crc = crc32(f.data);
    // Fields shared by the local header and the directory entry.
    const shared = (view: DataView, at: number) => {
      view.setUint16(at, 20, true);          // version needed
      view.setUint16(at + 2, 0x0800, true);  // names are UTF-8
      view.setUint16(at + 4, 0, true);       // stored, not compressed
      view.setUint16(at + 6, 0, true);       // time
      view.setUint16(at + 8, 0x21, true);    // date: 1980-01-01, so output is repeatable
      view.setUint32(at + 10, crc, true);
      view.setUint32(at + 14, f.data.length, true);
      view.setUint32(at + 18, f.data.length, true);
      view.setUint16(at + 22, name.length, true);
    };

    const local = new Uint8Array(30 + name.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    shared(lv, 4);
    local.set(name, 30);

    const entry = new Uint8Array(46 + name.length);
    const ev = new DataView(entry.buffer);
    ev.setUint32(0, 0x02014b50, true);
    ev.setUint16(4, 20, true);
    shared(ev, 6);
    ev.setUint32(42, offset, true);
    entry.set(name, 46);

    parts.push(local, f.data);
    directory.push(entry);
    offset += local.length + f.data.length;
  }

  const directorySize = directory.reduce((n, d) => n + d.length, 0);
  const end = new Uint8Array(22);
  const view = new DataView(end.buffer);
  view.setUint32(0, 0x06054b50, true);
  view.setUint16(8, files.length, true);
  view.setUint16(10, files.length, true);
  view.setUint32(12, directorySize, true);
  view.setUint32(16, offset, true);

  const out = new Uint8Array(offset + directorySize + end.length);
  let at = 0;
  for (const p of [...parts, ...directory, end]) { out.set(p, at); at += p.length; }
  return out;
}
