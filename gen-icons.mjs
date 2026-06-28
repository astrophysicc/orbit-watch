import sharp from 'sharp';
import { readFileSync } from 'fs';
const svg = readFileSync('icons/icon.svg');
const tasks = [
  ['icons/icon-192.png', 192],
  ['icons/icon-512.png', 512],
  ['icons/apple-touch-icon.png', 180],
  ['icons/favicon-32.png', 32],
];
for (const [out, size] of tasks) {
  await sharp(svg, { density: 300 }).resize(size, size).png().toFile(out);
  console.log('wrote', out, size+'px');
}
// Maskable: add padding (safe zone) on a solid bg
const inner = await sharp(svg, { density: 300 }).resize(410, 410).png().toBuffer();
await sharp({ create: { width: 512, height: 512, channels: 4, background: '#0a0524' } })
  .composite([{ input: inner, gravity: 'center' }])
  .png().toFile('icons/icon-512-maskable.png');
console.log('wrote icons/icon-512-maskable.png');
