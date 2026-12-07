import { readFile } from "node:fs/promises";
import { fileTypeFromBuffer } from "file-type";
import type { demoListings } from "./demoCatalog.js";

type Kind = typeof demoListings[number][5];

// Preserve the legacy illustrations byte-for-byte for matching and offline fallback.
const artwork: Record<Kind, string> = {
  phone: '<rect x="103" y="26" width="94" height="152" rx="16"/><path d="M127 40h46m-36 123h26"/><path d="M126 119l25-48 23 36"/>',
  laptop: '<rect x="75" y="42" width="150" height="104" rx="8"/><path d="M62 155h176l-16 14H78zM101 117l33-38 27 28 18-17 22 27"/>',
  tablet: '<rect x="96" y="28" width="108" height="148" rx="12"/><path d="M131 42h38m-52 92 33-55 33 55z"/>',
  audio: '<path d="M90 124v-24a60 60 0 0 1 120 0v24"/><rect x="79" y="108" width="38" height="55" rx="13"/><rect x="183" y="108" width="38" height="55" rx="13"/>',
  keyboard: '<rect x="57" y="62" width="186" height="82" rx="10"/><path d="M76 84h148M76 104h148m-124 21h100" stroke-dasharray="8 7"/>',
  display: '<rect x="62" y="37" width="176" height="109" rx="10"/><path d="M150 146v23m-37 0h74M84 115l36-40 27 30 22-22 39 36"/>',
  game: '<path d="M104 66h92c23 0 37 19 42 52s-14 45-32 30l-24-23h-64l-24 23c-18 15-37 3-32-30s19-52 42-52Z"/><path d="M94 96h28m-14-14v28m78-18h1m16 13h1"/>',
  accessory: '<rect x="86" y="60" width="128" height="84" rx="16"/><path d="M104 94h92m-71 25h50m39-19h29m-186 0h29"/>',
  camera: '<rect x="65" y="65" width="170" height="94" rx="13"/><path d="M104 65l12-24h52l14 24m20 24h12"/><circle cx="150" cy="113" r="31"/><circle cx="150" cy="113" r="15"/>',
  watch: '<rect x="113" y="64" width="74" height="78" rx="17"/><path d="M129 64V28h42v36m0 78v35h-42v-35m4-43 13 15 21-24"/>',
  bike: '<circle cx="83" cy="131" r="34"/><circle cx="217" cy="131" r="34"/><path d="M83 131l36-66 31 66H83m67 0 38-49m-69-17h-22m120 66-37-83h23"/>',
  home: '<path d="M139 43h23l21 38h-65zM150 82v76m-36 8h82"/><path d="M128 97l-13 15m57-15 13 15"/>',
  bag: '<path d="M120 61V45c0-21 60-21 60 0v16"/><rect x="86" y="55" width="128" height="116" rx="25"/><path d="M106 110h88v36h-88z"/>'
};

const palettes = [
  ["#e4ede5", "#315746"], ["#e6ebf2", "#364f72"], ["#f1e7dd", "#77523a"],
  ["#ede7f1", "#644878"], ["#e1eeee", "#376365"], ["#f1ecd9", "#6e6031"]
] as const;

export function demoIllustration(kind: Kind, index: number) {
  const [background, ink] = palettes[index % palettes.length]!;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="450" viewBox="0 0 600 450">
  <rect width="600" height="450" fill="${background}"/>
  <circle cx="485" cy="76" r="195" fill="#fff" opacity=".38"/>
  <circle cx="300" cy="215" r="145" fill="#fff" opacity=".48"/>
  <g transform="translate(36 33) scale(1.76)" fill="none" stroke="${ink}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round">${artwork[kind]}</g>
  <text x="300" y="412" text-anchor="middle" fill="${ink}" font-family="system-ui,sans-serif" font-size="17" font-weight="600" letter-spacing="3">DEMO ILLUSTRATION</text>
  </svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
}

export async function demoPhoto(key: typeof demoListings[number][0]) {
  const file = new URL(`../../demo-assets/${key}.jpg`, import.meta.url);
  let bytes: Buffer;
  try {
    bytes = await readFile(file);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw error;
  }

  if ((await fileTypeFromBuffer(bytes))?.mime !== "image/jpeg") {
    throw new Error(`Invalid demo JPEG: ${file.pathname}`);
  }
  return `data:image/jpeg;base64,${bytes.toString("base64")}`;
}
