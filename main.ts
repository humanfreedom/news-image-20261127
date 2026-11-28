// News-image entry: draws a newspaper front page for Friday 27 November 2026
// as a 1024x1024 PNG. Own PNG encoder (zlib DEFLATE + hand-written CRC32),
// own 5x7 bitmap font, own layout. Stdlib only. Deterministic output.
import { deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

// ---------------------------------------------------------------- canvas
const W = 1024;
const H = 1024;
const PAPER: [number, number, number] = [247, 243, 232];
const INK: [number, number, number] = [17, 17, 17];
const RED: [number, number, number] = [176, 32, 32];
const BLUE: [number, number, number] = [31, 78, 156];
const GREY: [number, number, number] = [96, 96, 96];
const YELLOW: [number, number, number] = [232, 178, 32];
const ORANGE: [number, number, number] = [214, 96, 32];
const GREEN: [number, number, number] = [32, 128, 64];
const PURPLE: [number, number, number] = [128, 48, 128];

type RGB = [number, number, number];
const px = new Uint8Array(W * H * 3);
for (let i = 0; i < W * H; i++) {
  px[i * 3] = PAPER[0];
  px[i * 3 + 1] = PAPER[1];
  px[i * 3 + 2] = PAPER[2];
}

function setPixel(x: number, y: number, c: RGB): void {
  if (x < 0 || y < 0 || x >= W || y >= H) return;
  const o = (y * W + x) * 3;
  px[o] = c[0];
  px[o + 1] = c[1];
  px[o + 2] = c[2];
}
function fillRect(x: number, y: number, w: number, h: number, c: RGB): void {
  for (let yy = y; yy < y + h; yy++)
    for (let xx = x; xx < x + w; xx++) setPixel(xx, yy, c);
}
function hLine(x0: number, x1: number, y: number, t: number, c: RGB): void {
  fillRect(x0, y, x1 - x0, t, c);
}
// A double rule: two thin parallel lines, used under the masthead to give
// the front page its classic newspaper separation.
function drawDoubleRule(x0: number, x1: number, y: number, c: RGB): void {
  hLine(x0, x1, y, 2, c);
  hLine(x0, x1, y + 5, 2, c);
}
function vLine(x: number, y0: number, y1: number, t: number, c: RGB): void {
  fillRect(x, y0, t, y1 - y0, c);
}
function drawLine(x0: number, y0: number, x1: number, y1: number, c: RGB): void {
  const dx = Math.abs(x1 - x0);
  const dy = -Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;
  let x = x0;
  let y = y0;
  for (;;) {
    setPixel(x, y, c);
    if (x === x1 && y === y1) break;
    const e2 = 2 * err;
    if (e2 >= dy) {
      err += dy;
      x += sx;
    }
    if (e2 <= dx) {
      err += dx;
      y += sy;
    }
  }
}
function fillCircle(cx: number, cy: number, r: number, c: RGB): void {
  for (let y = -r; y <= r; y++) {
    const half = Math.floor(Math.sqrt(r * r - y * y));
    for (let x = -half; x <= half; x++) setPixel(cx + x, cy + y, c);
  }
}
function circleOutline(cx: number, cy: number, r: number, t: number, c: RGB): void {
  for (let a = 0; a < 360; a += 1) {
    const rad = (a * Math.PI) / 180;
    for (let k = 0; k < t; k++) {
      setPixel(
        Math.round(cx + (r - k) * Math.cos(rad)),
        Math.round(cy + (r - k) * Math.sin(rad)),
        c,
      );
    }
  }
}
function fillTriangle(
  ax: number, ay: number, bx: number, by: number,
  cx: number, cy: number, c: RGB,
): void {
  const minX = Math.max(0, Math.min(ax, bx, cx));
  const maxX = Math.min(W - 1, Math.max(ax, bx, cx));
  const minY = Math.max(0, Math.min(ay, by, cy));
  const maxY = Math.min(H - 1, Math.max(ay, by, cy));
  const d = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
  if (d === 0) return;
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const w0 = ((bx - x) * (cy - y) - (by - y) * (cx - x)) / d;
      const w1 = ((cx - x) * (ay - y) - (cy - y) * (ax - x)) / d;
      const w2 = 1 - w0 - w1;
      if (w0 >= 0 && w1 >= 0 && w2 >= 0) setPixel(x, y, c);
    }
  }
}
function rectOutline(x: number, y: number, w: number, h: number, t: number, c: RGB): void {
  hLine(x, x + w, y, t, c);
  hLine(x, x + w, y + h - t, t, c);
  vLine(x, y, y + h, t, c);
  vLine(x + w - t, y, y + h, t, c);
}

// ---------------------------------------------------------------- 5x7 font
// Each glyph is 7 rows; each row is a 5-bit number, bit 4 = leftmost pixel.
// Written from scratch for this entry (row-packed representation).
const FONT: Record<string, number[]> = {
  A: [0x0e, 0x11, 0x11, 0x1f, 0x11, 0x11, 0x11],
  B: [0x1e, 0x11, 0x11, 0x1e, 0x11, 0x11, 0x1e],
  C: [0x0e, 0x11, 0x10, 0x10, 0x10, 0x11, 0x0e],
  D: [0x1e, 0x11, 0x11, 0x11, 0x11, 0x11, 0x1e],
  E: [0x1f, 0x10, 0x10, 0x1e, 0x10, 0x10, 0x1f],
  F: [0x1f, 0x10, 0x10, 0x1e, 0x10, 0x10, 0x10],
  G: [0x0e, 0x11, 0x10, 0x17, 0x11, 0x11, 0x0f],
  H: [0x11, 0x11, 0x11, 0x1f, 0x11, 0x11, 0x11],
  I: [0x0e, 0x04, 0x04, 0x04, 0x04, 0x04, 0x0e],
  J: [0x07, 0x02, 0x02, 0x02, 0x02, 0x12, 0x0c],
  K: [0x11, 0x12, 0x14, 0x18, 0x14, 0x12, 0x11],
  L: [0x10, 0x10, 0x10, 0x10, 0x10, 0x10, 0x1f],
  M: [0x11, 0x1b, 0x15, 0x15, 0x11, 0x11, 0x11],
  N: [0x11, 0x19, 0x15, 0x13, 0x11, 0x11, 0x11],
  O: [0x0e, 0x11, 0x11, 0x11, 0x11, 0x11, 0x0e],
  P: [0x1e, 0x11, 0x11, 0x1e, 0x10, 0x10, 0x10],
  Q: [0x0e, 0x11, 0x11, 0x11, 0x15, 0x12, 0x0d],
  R: [0x1e, 0x11, 0x11, 0x1e, 0x14, 0x12, 0x11],
  S: [0x0f, 0x10, 0x10, 0x0e, 0x01, 0x01, 0x1e],
  T: [0x1f, 0x04, 0x04, 0x04, 0x04, 0x04, 0x04],
  U: [0x11, 0x11, 0x11, 0x11, 0x11, 0x11, 0x0e],
  V: [0x11, 0x11, 0x11, 0x11, 0x11, 0x0a, 0x04],
  W: [0x11, 0x11, 0x11, 0x15, 0x15, 0x1b, 0x11],
  X: [0x11, 0x0a, 0x04, 0x04, 0x0a, 0x11, 0x11],
  Y: [0x11, 0x0a, 0x04, 0x04, 0x04, 0x04, 0x04],
  Z: [0x1f, 0x01, 0x02, 0x04, 0x08, 0x10, 0x1f],
  "0": [0x0e, 0x11, 0x13, 0x15, 0x19, 0x11, 0x0e],
  "1": [0x04, 0x0c, 0x04, 0x04, 0x04, 0x04, 0x0e],
  "2": [0x0e, 0x11, 0x01, 0x06, 0x08, 0x10, 0x1f],
  "3": [0x1f, 0x02, 0x04, 0x02, 0x01, 0x11, 0x0e],
  "4": [0x02, 0x06, 0x0a, 0x12, 0x1f, 0x02, 0x02],
  "5": [0x1f, 0x10, 0x1e, 0x01, 0x01, 0x11, 0x0e],
  "6": [0x06, 0x08, 0x10, 0x1e, 0x11, 0x11, 0x0e],
  "7": [0x1f, 0x01, 0x02, 0x04, 0x08, 0x08, 0x08],
  "8": [0x0e, 0x11, 0x11, 0x0e, 0x11, 0x11, 0x0e],
  "9": [0x0e, 0x11, 0x11, 0x0f, 0x01, 0x02, 0x0c],
  " ": [0, 0, 0, 0, 0, 0, 0],
  ".": [0, 0, 0, 0, 0, 0x0c, 0x0c],
  ",": [0, 0, 0, 0, 0x0c, 0x04, 0x08],
  "'": [0x04, 0x04, 0x08, 0, 0, 0, 0],
  "-": [0, 0, 0, 0x0e, 0, 0, 0],
  ":": [0, 0x0c, 0x0c, 0, 0x0c, 0x0c, 0],
  ";": [0, 0x0c, 0x0c, 0, 0x0c, 0x04, 0x08],
  "(": [0x02, 0x04, 0x08, 0x08, 0x08, 0x04, 0x02],
  ")": [0x08, 0x04, 0x02, 0x02, 0x02, 0x04, 0x08],
  "/": [0x01, 0x01, 0x02, 0x04, 0x08, 0x10, 0x10],
  "%": [0x19, 0x19, 0x02, 0x04, 0x08, 0x13, 0x13],
  "!": [0x04, 0x04, 0x04, 0x04, 0x04, 0x00, 0x04],
  "?": [0x0e, 0x11, 0x01, 0x02, 0x04, 0x00, 0x04],
};

function drawChar(x: number, y: number, ch: string, s: number, c: RGB): void {
  // Font holds capitals only; fold lowercase deck text up to capitals.
  const g = FONT[ch] ?? FONT[ch.toUpperCase()];
  if (!g) return;
  for (let r = 0; r < 7; r++) {
    const row = g[r];
    for (let col = 0; col < 5; col++) {
      if (row & (1 << (4 - col))) fillRect(x + col * s, y + r * s, s, s, c);
    }
  }
}
function textWidth(t: string, s: number): number {
  return t.length * 6 * s;
}
function drawText(x: number, y: number, t: string, s: number, c: RGB): void {
  for (let i = 0; i < t.length; i++) drawChar(x + i * 6 * s, y, t[i], s, c);
}
function drawTextCentered(cx: number, y: number, t: string, s: number, c: RGB): void {
  drawText(cx - Math.floor(textWidth(t, s) / 2), y, t, s, c);
}
function wrapText(t: string, maxW: number, s: number): string[] {
  const words = t.split(" ");
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    const trial = cur ? cur + " " + w : w;
    if (textWidth(trial, s) <= maxW) {
      cur = trial;
    } else {
      if (cur) lines.push(cur);
      cur = w;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

// ---------------------------------------------------------------- icons
// Each icon is drawn inside a 64x64 box at (ix, iy) from simple shapes.
function iconEurope(ix: number, iy: number): void {
  circleOutline(ix + 32, iy + 32, 26, 3, BLUE);
  for (let k = 0; k < 8; k++) {
    const a = (k * Math.PI) / 4;
    fillCircle(
      Math.round(ix + 32 + 19 * Math.cos(a)),
      Math.round(iy + 32 + 19 * Math.sin(a)),
      3,
      YELLOW,
    );
  }
}
function iconShip(ix: number, iy: number): void {
  // hull
  fillTriangle(ix + 8, iy + 38, ix + 56, iy + 38, ix + 48, iy + 54, BLUE);
  fillTriangle(ix + 8, iy + 38, ix + 48, iy + 54, ix + 16, iy + 54, BLUE);
  // mast + flag
  vLine(ix + 32, iy + 12, iy + 38, 3, INK);
  fillTriangle(ix + 32, iy + 12, ix + 32, iy + 22, ix + 46, iy + 17, RED);
  // water
  hLine(ix + 6, ix + 58, iy + 59, 2, BLUE);
  hLine(ix + 14, ix + 50, iy + 62, 2, BLUE);
}
function iconBurst(ix: number, iy: number): void {
  const cx = ix + 32;
  const cy = iy + 32;
  for (let k = 0; k < 8; k++) {
    const a = (k * Math.PI) / 4;
    const tipX = Math.round(cx + 28 * Math.cos(a));
    const tipY = Math.round(cy + 28 * Math.sin(a));
    const a2 = a + Math.PI / 8;
    const bx = Math.round(cx + 10 * Math.cos(a2));
    const by = Math.round(cy + 10 * Math.sin(a2));
    const a3 = a - Math.PI / 8;
    const dx = Math.round(cx + 10 * Math.cos(a3));
    const dy = Math.round(cy + 10 * Math.sin(a3));
    fillTriangle(tipX, tipY, bx, by, dx, dy, k % 2 === 0 ? ORANGE : RED);
  }
  fillCircle(cx, cy, 9, YELLOW);
}
function iconFlame(ix: number, iy: number): void {
  fillTriangle(ix + 32, iy + 6, ix + 12, iy + 46, ix + 52, iy + 46, RED);
  fillTriangle(ix + 32, iy + 22, ix + 20, iy + 46, ix + 44, iy + 46, YELLOW);
  fillRect(ix + 14, iy + 48, 36, 8, INK);
  fillRect(ix + 20, iy + 56, 24, 4, GREY);
}
function iconBallot(ix: number, iy: number): void {
  // paper slip going in
  fillRect(ix + 24, iy + 6, 16, 14, PAPER);
  rectOutline(ix + 24, iy + 6, 16, 14, 2, INK);
  // box
  rectOutline(ix + 12, iy + 22, 40, 34, 3, INK);
  hLine(ix + 12, ix + 52, iy + 22, 3, INK);
  // check mark
  drawLine(ix + 20, iy + 40, ix + 28, iy + 48, GREEN);
  drawLine(ix + 28, iy + 48, ix + 44, iy + 30, GREEN);
  drawLine(ix + 21, iy + 40, ix + 29, iy + 48, GREEN);
  drawLine(ix + 29, iy + 48, ix + 45, iy + 30, GREEN);
}
function iconVirus(ix: number, iy: number): void {
  const cx = ix + 32;
  const cy = iy + 32;
  for (let k = 0; k < 8; k++) {
    const a = (k * Math.PI) / 4;
    const x1 = Math.round(cx + 14 * Math.cos(a));
    const y1 = Math.round(cy + 14 * Math.sin(a));
    const x2 = Math.round(cx + 26 * Math.cos(a));
    const y2 = Math.round(cy + 26 * Math.sin(a));
    drawLine(x1, y1, x2, y2, PURPLE);
    fillCircle(x2, y2, 3, PURPLE);
  }
  fillCircle(cx, cy, 12, RED);
  fillCircle(cx - 4, cy - 3, 3, PAPER);
  fillCircle(cx + 4, cy + 4, 2, PAPER);
}

// ---------------------------------------------------------------- stories
type Story = { kicker: string; head: string; deck: string; icon: (x: number, y: number) => void };
const STORIES: Story[] = [
  {
    kicker: "EUROPE",
    head: "EU FAILS TO AGREE UKRAINE CASH",
    deck: "Leaders end summit with no deal on a EUR 45bn loan or 2028-34 budget; decision delayed to December",
    icon: iconEurope,
  },
  {
    kicker: "IRAN BLOCKADE",
    head: "US DISABLES SECOND BLOCKADE RUNNER",
    deck: "US military stops Palau-flagged ship in Gulf of Oman trying to breach Iran port blockade",
    icon: iconShip,
  },
  {
    kicker: "UKRAINE WAR",
    head: "RUSSIA FIRES 155 DRONES OVERNIGHT",
    deck: "110 downed, strikes hit 27 sites; one killed in Zaporizhzhia",
    icon: iconBurst,
  },
  {
    kicker: "SAUDI ARABIA",
    head: "HOUTHI STRIKE HITS JAZAN REFINERY",
    deck: "Attack on Aramco plant kills one Nepali worker, halts some operations",
    icon: iconFlame,
  },
  {
    kicker: "NEW ZEALAND",
    head: "NZ PARLIAMENT DEADLOCKED",
    deck: "Final count: ruling coalition 65 of 130 seats, one short of a majority",
    icon: iconBallot,
  },
  {
    kicker: "CONGO",
    head: "EBOLA CASES PASS 12,000",
    deck: "Outbreak reaches 12,021 infections, 5,904 dead in DR Congo",
    icon: iconVirus,
  },
];

// ---------------------------------------------------------------- layout
rectOutline(10, 10, 1004, 1004, 3, INK);
rectOutline(20, 20, 984, 984, 1, INK);

// Masthead
drawTextCentered(512, 38, "THE WORLD IN ONE DAY", 6, INK);
hLine(60, 964, 92, 3, INK);
drawTextCentered(512, 106, "FRIDAY 27 NOVEMBER 2026", 4, RED);
drawTextCentered(512, 146, "FRIDAY EDITION - FREE - WORLD NEWS IN ONE PAGE", 2, GREY);
drawDoubleRule(60, 964, 168, INK);

// Grid: 2 cols x 3 rows, cells 468 wide, 250 tall
const GRID_TOP = 182;
const ROW_H = 250;
const COL_W = 468;
const COL_X = [32, 524];
vLine(512, GRID_TOP, GRID_TOP + ROW_H * 3, 2, INK);
hLine(32, 992, GRID_TOP + ROW_H, 2, INK);
hLine(32, 992, GRID_TOP + ROW_H * 2, 2, INK);

for (let i = 0; i < STORIES.length; i++) {
  const s = STORIES[i];
  const cx = COL_X[i % 2];
  const cy = GRID_TOP + Math.floor(i / 2) * ROW_H;
  s.icon(cx + 14, cy + 12);
  drawText(cx + 92, cy + 20, s.kicker, 2, RED);
  hLine(cx + 92, cx + 92 + textWidth(s.kicker, 2), cy + 40, 2, RED);
  const headLines = wrapText(s.head, 440, 3);
  for (let l = 0; l < headLines.length; l++) {
    drawText(cx + 14, cy + 92 + l * 26, headLines[l], 3, INK);
  }
  const deckY = cy + 92 + headLines.length * 26 + 10;
  const deckLines = wrapText(s.deck, 440, 2);
  for (let l = 0; l < deckLines.length; l++) {
    drawText(cx + 14, deckY + l * 17, deckLines[l], 2, INK);
  }
}

// Footer
hLine(60, 964, 948, 3, INK);
drawTextCentered(512, 962, "27 NOVEMBER 2026 - THE DAY IN WORLD NEWS", 2, INK);

// ---------------------------------------------------------------- PNG encode
const CRC_TABLE: number[] = [];
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  CRC_TABLE[n] = c >>> 0;
}
function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type: string, data: Buffer): Buffer {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, "ascii");
  data.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}

const raw = Buffer.alloc(H * (1 + W * 3));
for (let y = 0; y < H; y++) {
  raw[y * (1 + W * 3)] = 0; // filter: none
  raw.set(px.subarray(y * W * 3, (y + 1) * W * 3), y * (1 + W * 3) + 1);
}
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(W, 0);
ihdr.writeUInt32BE(H, 4);
ihdr[8] = 8; // bit depth
ihdr[9] = 2; // color type RGB
ihdr[10] = 0;
ihdr[11] = 0;
ihdr[12] = 0;

const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  chunk("IHDR", ihdr),
  chunk("IDAT", deflateSync(raw, { level: 9 })),
  chunk("IEND", Buffer.alloc(0)),
]);

const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? "out";
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, "entry.png"), png);
