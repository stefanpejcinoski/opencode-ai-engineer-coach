import * as zlib from "node:zlib";

type Rgb = [number, number, number];

const GLYPHS: Record<string, string[]> = {
  A: ["010", "101", "111", "101", "101"],
  B: ["110", "101", "110", "101", "110"],
  C: ["011", "100", "100", "100", "011"],
  D: ["110", "101", "101", "101", "110"],
  E: ["111", "100", "110", "100", "111"],
  F: ["111", "100", "110", "100", "100"],
  G: ["011", "100", "101", "101", "011"],
  H: ["101", "101", "111", "101", "101"],
  I: ["111", "010", "010", "010", "111"],
  J: ["001", "001", "001", "101", "010"],
  K: ["101", "101", "110", "101", "101"],
  L: ["100", "100", "100", "100", "111"],
  M: ["101", "111", "111", "101", "101"],
  N: ["101", "111", "111", "111", "101"],
  O: ["010", "101", "101", "101", "010"],
  P: ["110", "101", "110", "100", "100"],
  Q: ["010", "101", "101", "111", "011"],
  R: ["110", "101", "110", "101", "101"],
  S: ["011", "100", "010", "001", "110"],
  T: ["111", "010", "010", "010", "010"],
  U: ["101", "101", "101", "101", "111"],
  V: ["101", "101", "101", "101", "010"],
  W: ["101", "101", "111", "111", "101"],
  X: ["101", "101", "010", "101", "101"],
  Y: ["101", "101", "010", "010", "010"],
  Z: ["111", "001", "010", "100", "111"],
  "0": ["111", "101", "101", "101", "111"],
  "1": ["010", "110", "010", "010", "111"],
  "2": ["110", "001", "010", "100", "111"],
  "3": ["110", "001", "010", "001", "110"],
  "4": ["101", "101", "111", "001", "001"],
  "5": ["111", "100", "110", "001", "110"],
  "6": ["011", "100", "111", "101", "111"],
  "7": ["111", "001", "010", "010", "010"],
  "8": ["111", "101", "111", "101", "111"],
  "9": ["111", "101", "111", "001", "110"],
  ".": ["000", "000", "000", "000", "010"],
  ":": ["000", "010", "000", "010", "000"],
  "-": ["000", "000", "111", "000", "000"],
  "/": ["001", "001", "010", "100", "100"],
  "%": ["101", "001", "010", "100", "101"],
  "(": ["001", "010", "010", "010", "001"],
  ")": ["100", "010", "010", "010", "100"],
  "!": ["010", "010", "010", "000", "010"],
  "?": ["110", "001", "010", "000", "010"],
  "+": ["000", "010", "111", "010", "000"],
  ",": ["000", "000", "000", "010", "100"],
  " ": ["000", "000", "000", "000", "000"],
};

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(data: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) c = CRC_TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, "ascii");
  data.copy(out, 8);
  out.writeUInt32BE(crc32(Buffer.concat([Buffer.from(type, "ascii"), data])), 8 + data.length);
  return out;
}

class Canvas {
  readonly pixels: Uint8Array;

  constructor(
    readonly width: number,
    readonly height: number,
  ) {
    this.pixels = new Uint8Array(width * height * 4);
  }

  fillRect(x: number, y: number, w: number, h: number, color: Rgb, alpha = 255): void {
    const x0 = Math.max(0, Math.floor(x));
    const y0 = Math.max(0, Math.floor(y));
    const x1 = Math.min(this.width, Math.ceil(x + w));
    const y1 = Math.min(this.height, Math.ceil(y + h));
    for (let py = y0; py < y1; py++) {
      for (let px = x0; px < x1; px++) {
        const i = (py * this.width + px) * 4;
        this.pixels[i] = color[0];
        this.pixels[i + 1] = color[1];
        this.pixels[i + 2] = color[2];
        this.pixels[i + 3] = alpha;
      }
    }
  }

  text(value: string, x: number, y: number, scale: number, color: Rgb): void {
    const upper = value.toUpperCase();
    let cursor = x;
    for (const char of upper) {
      const glyph = GLYPHS[char] ?? GLYPHS[" "];
      for (let row = 0; row < 5; row++) {
        for (let col = 0; col < 3; col++) {
          if (glyph[row][col] === "1") {
            this.fillRect(cursor + col * scale, y + row * scale, scale, scale, color);
          }
        }
      }
      cursor += 4 * scale;
    }
  }

  toPng(): Buffer {
    const stride = this.width * 4;
    const raw = Buffer.alloc((stride + 1) * this.height);
    for (let y = 0; y < this.height; y++) {
      raw[y * (stride + 1)] = 0;
      Buffer.from(this.pixels.buffer, this.pixels.byteOffset + y * stride, stride).copy(
        raw,
        y * (stride + 1) + 1,
      );
    }
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(this.width, 0);
    ihdr.writeUInt32BE(this.height, 4);
    ihdr[8] = 8;
    ihdr[9] = 6;
    return Buffer.concat([
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
      pngChunk("IHDR", ihdr),
      pngChunk("IDAT", zlib.deflateSync(raw, { level: 9 })),
      pngChunk("IEND", Buffer.alloc(0)),
    ]);
  }
}

export interface ShareCardData {
  aiLoc: number;
  sessions: number;
  requests: number;
  maxStreak: number;
  flowScore: number;
  activeDays: number;
  topLanguages: string[];
}

function compact(n: number): string {
  const value = Number.isFinite(n) ? Math.max(0, Math.round(n)) : 0;
  if (value >= 1_000_000_000) return `${(value / 1_000_000_000).toFixed(1)}B`;
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(1)}K`;
  return String(value);
}

export function buildShareCardPng(data: ShareCardData): Buffer {
  const width = 900;
  const height = 500;
  const canvas = new Canvas(width, height);
  const bg: Rgb = [11, 18, 32];
  const panel: Rgb = [20, 30, 48];
  const accent: Rgb = [56, 189, 248];
  const text: Rgb = [240, 246, 252];
  const muted: Rgb = [148, 163, 184];
  canvas.fillRect(0, 0, width, height, bg);
  canvas.fillRect(0, 0, width, 10, accent);
  canvas.fillRect(40, 54, width - 80, height - 94, panel);

  canvas.text("AI Engineer Coach", 64, 84, 5, text);
  canvas.text("AGENTIC ENGINEERING STATS", 64, 134, 3, accent);

  const rows: Array<[string, string]> = [
    ["AI LINES OF CODE", compact(data.aiLoc)],
    ["SESSIONS", compact(data.sessions)],
    ["REQUESTS", compact(data.requests)],
    ["BEST STREAK", `${Math.round(data.maxStreak)}D`],
    ["FLOW SCORE", String(Math.round(data.flowScore))],
    ["ACTIVE DAYS", String(Math.round(data.activeDays))],
    ["TOP LANGUAGES", (data.topLanguages.join(", ") || "NONE").slice(0, 35)],
  ];
  rows.forEach(([label, value], index) => {
    const y = 184 + index * 40;
    canvas.text(label, 64, y, 3, muted);
    canvas.text(value, 460, y, 3, text);
  });
  canvas.text("LOCAL-FIRST · OPENCODE", 64, 460, 2, muted);
  return canvas.toPng();
}
