/** สร้างโลโก้ + ไอคอนแอปทุกไฟล์จากต้นฉบับเดียวในไฟล์นี้
 *  รันใหม่ทุกครั้งที่แก้: node scripts/make-icons.mjs
 *
 *  โลโก้ชั่วคราว: ฟันกรามเหลี่ยมเพชรสีขาว บนพื้นไล่กรมท่า → ม่วง (โทนคณะ)
 *  ถ้าได้โลโก้จริงมา ให้แก้ที่ไฟล์นี้ที่เดียว แล้วรันใหม่ ไฟล์ที่ได้:
 *    public/icon.svg + PNG 5 ขนาด (ไอคอนติดตั้ง/แท็บเบราว์เซอร์)
 *    src/assets/logo.svg      — ตัวเต็ม (หน้า login)
 *    src/assets/logo-mark.svg — ตัวเล็ก เส้นหนากว่า (แถบซ้ายฝั่งอาจารย์ ~30px)
 */
import sharp from 'sharp';
import { writeFileSync } from 'node:fs';

const NAVY = '#1d4593';
const PURPLE = '#7a3594';

// จุดยอดของฟันกราม (ยอด 2 พู ราก 2 ราก) + จุดกลาง 3 จุดสำหรับแบ่งหน้าตัด
const P = {
  a: [128, 150], b: [190, 104], c: [256, 140], d: [322, 104], e: [384, 150],
  f: [352, 282], g: [318, 412], h: [256, 300], i: [194, 412], j: [160, 282],
  m: [218, 202], n: [300, 212], o: [256, 252],
};
// หน้าตัด 12 ชิ้น + ความทึบของแต่ละชิ้น (ไล่อ่อนเข้มให้ดูเป็นเหลี่ยม)
const FACES = [
  ['abm', 0.95], ['bcm', 0.7], ['cdn', 0.85], ['cnm', 0.55], ['den', 0.4], ['ajm', 0.9],
  ['jmo', 0.6], ['mno', 0.8], ['nef', 0.45], ['nfo', 0.7], ['johi', 0.85], ['ofgh', 0.5],
];
const pts = (k) => [...k].map((c) => P[c].join(',')).join(' ');

const tooth = (stroke) =>
  FACES.map(([k, op]) =>
    `<polygon points="${pts(k)}" fill="#fff" fill-opacity="${op}" stroke="#fff" stroke-width="${stroke}" stroke-linejoin="round"/>`,
  ).join('');

/** rx = มุมมนของพื้น (0 = เต็มผืน สำหรับ maskable) · scale = ขนาดฟันในผืน · stroke = ความหนาเส้น */
const svg = ({ size = 512, rx = 114, scale = 1.04, stroke = 10 } = {}) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 512 512">
  <defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${NAVY}"/><stop offset="1" stop-color="${PURPLE}"/></linearGradient></defs>
  <rect width="512" height="512" rx="${rx}" fill="url(#bg)"/>
  <g transform="translate(256 262) scale(${scale}) translate(-256 -258)">${tooth(stroke)}</g>
</svg>
`;

const FULL = { rx: 114, scale: 1.04, stroke: 10 };
const SMALL = { rx: 120, scale: 1.08, stroke: 22 }; // ย่อเหลือ 16–32px แล้วเส้นยังไม่หาย
const MASKABLE = { rx: 0, scale: 0.78, stroke: 10 }; // Android ตัดขอบเป็นวงกลม ต้องเว้นที่

const pub = new URL('../public/', import.meta.url);
const assets = new URL('../src/assets/', import.meta.url);

for (const [name, size, opt] of [
  ['pwa-192.png', 192, FULL],
  ['pwa-512.png', 512, FULL],
  ['pwa-maskable-512.png', 512, MASKABLE],
  ['apple-touch-icon.png', 180, { ...FULL, rx: 0 }], // iOS ตัดมุมให้เอง
  ['favicon-32.png', 32, SMALL],
]) {
  const buf = await sharp(Buffer.from(svg({ size, ...opt }))).png().toBuffer();
  writeFileSync(new URL(name, pub), buf);
  console.log('wrote', name, buf.length, 'bytes');
}

writeFileSync(new URL('icon.svg', pub), svg(FULL));
writeFileSync(new URL('logo.svg', assets), svg(FULL));
writeFileSync(new URL('logo-mark.svg', assets), svg(SMALL));
console.log('wrote icon.svg, src/assets/logo.svg, src/assets/logo-mark.svg');
