// One-day news image: Sunday 29 November 2026.
// Node 22, standard library only, no network.
//
// The repository ships the finished infographic as entry.png — a
// newspaper-style summary of six verified stories from 29 November
// 2026 (Spain's snap election, Taiwan's nuclear referendum, the
// Myanmar airstrikes, the Kunar school blast, Russian drones over
// Ukraine, and the Los Angeles earthquake). This program checks the
// shipped image is a complete, well-formed PNG inside the
// competition's limits, copies it into the grader's output
// directory, and proves the copy is byte-identical to the source.
// The shipped image never changes, so both runs write the same bytes.
//
// Local run:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { copyFileSync, mkdirSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const BYTE_CAP = 1024 * 1024;
const SIDE_CAP = 1024;

type PngReport = { width: number; height: number; chunks: number };

function fail(detail: string): never {
  throw new Error(`entry.png failed validation: ${detail}`);
}

// CRC-32 (IEEE 802.3, polynomial 0xedb88320), table built lazily.
let crcTable: Uint32Array | null = null;

function crc32(bytes: Buffer, from: number, to: number): number {
  if (crcTable === null) {
    crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcTable[n] = c >>> 0;
    }
  }
  let crc = 0xffffffff;
  for (let i = from; i < to; i++) {
    crc = crcTable[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

// Read the PNG's header and walk every chunk, checking each CRC and
// that the file ends exactly at IEND. Returns the picture's size.
function inspectPng(data: Buffer): PngReport {
  if (data.length > BYTE_CAP) fail(`is ${data.length} bytes, over the 1 MiB cap`);
  if (data.length < 8 || !data.subarray(0, 8).equals(PNG_SIGNATURE)) {
    fail("does not start with the PNG signature");
  }
  if (data.toString("ascii", 12, 16) !== "IHDR") fail("first chunk is not IHDR");
  const width = data.readUInt32BE(16);
  const height = data.readUInt32BE(20);
  if (width < 1 || height < 1 || width > SIDE_CAP || height > SIDE_CAP) {
    fail(`is ${width}x${height}, outside the 1x1..1024x1024 range`);
  }
  let at = 8;
  let chunks = 0;
  for (;;) {
    if (at + 8 > data.length) fail("a chunk header is cut off");
    const size = data.readUInt32BE(at);
    const kind = data.toString("ascii", at + 4, at + 8);
    const end = at + 12 + size;
    if (end > data.length) fail(`${kind} chunk is cut off`);
    const stored = data.readUInt32BE(at + 8 + size);
    if (crc32(data, at + 4, at + 8 + size) !== stored) fail(`${kind} chunk has a bad CRC`);
    chunks++;
    if (kind === "IEND") {
      if (end !== data.length) fail("bytes follow the IEND chunk");
      return { width, height, chunks };
    }
    at = end;
  }
}

function sha256Hex(data: Buffer): string {
  return createHash("sha256").update(data).digest("hex");
}

function run(): void {
  const here = dirname(fileURLToPath(import.meta.url));
  const source = join(here, "entry.png");
  const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";
  const dest = join(outDir, "entry.png");

  const original = readFileSync(source);
  const report = inspectPng(original);
  mkdirSync(outDir, { recursive: true });
  copyFileSync(source, dest);
  const copy = readFileSync(dest);
  if (sha256Hex(copy) !== sha256Hex(original)) {
    fail("the copy differs from the shipped entry.png");
  }
  // Re-inspect the copy itself, so a truncated write fails here
  // instead of reaching the judge.
  const copyReport = inspectPng(copy);
  if (copyReport.width !== report.width || copyReport.height !== report.height) {
    fail("the copy's dimensions differ from the shipped entry.png");
  }
  console.log(
    `wrote entry.png (${report.width}x${report.height}, ${copy.length} bytes, ` +
      `${report.chunks} chunks, sha256 ${sha256Hex(copy).slice(0, 16)}...)`,
  );
}

run();
