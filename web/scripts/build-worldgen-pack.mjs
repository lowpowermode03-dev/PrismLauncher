#!/usr/bin/env node
/**
 * Build the vanilla worldgen datapack the in-browser client needs for `default`
 * (noise) worlds, from a Minecraft client jar you already own.
 *
 *   node scripts/build-worldgen-pack.mjs ~/.minecraft/versions/1.21.4/1.21.4.jar
 *   node scripts/build-worldgen-pack.mjs <jar> --out public/play/gendata-ext.zip
 *
 * Why this is not committed: the pack is Mojang's `data/minecraft/worldgen/**`.
 * Upstream's build downloads the official client jar and republishes it; this
 * repository does not redistribute game data, so you generate it locally from
 * your own installation and the client picks it up next to the app
 * (`/play/gendata-ext.zip`) as a datapack layer.
 *
 * Without a pack the client still runs: new worlds start flat, because the noise
 * generator aborts with "missing worldgen/noise_settings minecraft:overworld".
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { deflateRawSync } from "node:zlib";

const args = process.argv.slice(2);
const flagValue = (name, fallback) => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};
const jar = args.find((a) => !a.startsWith("--") && a !== flagValue("--out", null));
const out = resolve(flagValue("--out", join(dirname(new URL(import.meta.url).pathname), "..", "public", "play", "gendata-ext.zip")));

if (!jar) {
  console.error("usage: node scripts/build-worldgen-pack.mjs <client.jar> [--out <zip>]");
  process.exit(1);
}

// ---------------------------------------------------------------- zip writer
const CRC_TABLE = (() => {
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c;
  }
  return table;
})();

const crc32 = (buf) => {
  let crc = -1;
  for (let i = 0; i < buf.length; i++) crc = (crc >>> 8) ^ CRC_TABLE[(crc ^ buf[i]) & 0xff];
  return (crc ^ -1) >>> 0;
};

/** Minimal ZIP writer: deflate entries, no zip64 (packs are far below 4 GB). */
function writeZip(entries) {
  const local = [];
  const central = [];
  let offset = 0;
  for (const [name, data] of entries) {
    const compressed = deflateRawSync(data, { level: 9 });
    const crc = crc32(data);
    const nameBuf = Buffer.from(name, "utf8");

    const header = Buffer.alloc(30);
    header.writeUInt32LE(0x04034b50, 0);
    header.writeUInt16LE(20, 4); // version needed
    header.writeUInt16LE(0x0800, 6); // UTF-8 names
    header.writeUInt16LE(8, 8); // deflate
    header.writeUInt16LE(0, 10); // time
    header.writeUInt16LE(0x21, 12); // date (1980-01-01)
    header.writeUInt32LE(crc, 14);
    header.writeUInt32LE(compressed.length, 18);
    header.writeUInt32LE(data.length, 22);
    header.writeUInt16LE(nameBuf.length, 26);
    header.writeUInt16LE(0, 28);

    local.push(header, nameBuf, compressed);

    const dir = Buffer.alloc(46);
    dir.writeUInt32LE(0x02014b50, 0);
    dir.writeUInt16LE(20, 4);
    dir.writeUInt16LE(20, 6);
    dir.writeUInt16LE(0x0800, 8);
    dir.writeUInt16LE(8, 10);
    dir.writeUInt16LE(0, 12);
    dir.writeUInt16LE(0x21, 14);
    dir.writeUInt32LE(crc, 16);
    dir.writeUInt32LE(compressed.length, 20);
    dir.writeUInt32LE(data.length, 24);
    dir.writeUInt16LE(nameBuf.length, 28);
    dir.writeUInt16LE(0, 30);
    dir.writeUInt16LE(0, 32);
    dir.writeUInt16LE(0, 34);
    dir.writeUInt16LE(0, 36);
    dir.writeUInt32LE(0, 38);
    dir.writeUInt32LE(offset, 42);
    central.push(dir, nameBuf);

    offset += header.length + nameBuf.length + compressed.length;
  }
  const centralBuf = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(centralBuf.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...local, centralBuf, end]);
}

// ---------------------------------------------------------------- extract
const work = mkdtempSync(join(tmpdir(), "worldgen-pack-"));
try {
  const target = join(work, "jar");
  mkdirSync(target, { recursive: true });
  // unzip is available on macOS/Linux; bsdtar (`tar`) reads zips on Windows too.
  try {
    execFileSync("unzip", ["-q", resolve(jar), "-d", target], { stdio: "inherit" });
  } catch {
    execFileSync("tar", ["-xf", resolve(jar), "-C", target], { stdio: "inherit" });
  }

  const roots = ["data/minecraft/worldgen", "data/minecraft/tags/worldgen"];
  const files = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith(".json")) files.push(full);
    }
  };
  for (const root of roots) {
    try {
      if (statSync(join(target, root)).isDirectory()) walk(join(target, root));
    } catch {
      /* older versions may not ship tags/worldgen */
    }
  }

  if (files.length === 0) {
    console.error(`No worldgen data found in ${jar}. Is that a client jar (not a server jar)?`);
    process.exit(1);
  }

  const entries = files.map((file) => [relative(target, file).split("\\").join("/"), readFileSync(file)]);
  const zip = writeZip(entries);
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, zip);

  const mb = (zip.length / 1024 / 1024).toFixed(2);
  console.log(`wrote ${out}`);
  console.log(`  ${entries.length} files, ${mb} MB (${(entries.reduce((n, [, d]) => n + d.length, 0) / 1024 / 1024).toFixed(1)} MB raw)`);
  console.log("  the client fetches /play/gendata-ext.zip next to index.html; rebuild or copy it into dist/play/ to deploy");
} finally {
  rmSync(work, { recursive: true, force: true });
}
