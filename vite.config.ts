import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { phosphorWeights } from './vite/phosphor-weights.js';
import { woff2Only } from './vite/woff2-only.js';
import { cspMeta } from './vite/csp.js';
import { fontSubsets } from './vite/font-subsets.js';

// โหมด share: แพ็คทั้งแอป (JS/CSS/ฟอนต์) เป็น index.html ไฟล์เดียว เอาไปวางที่ไหนก็เปิดได้
// ไม่ใส่ service worker เพราะปลายทาง (artifact host) จัดการ cache เองไม่ได้
export default defineConfig(({ mode }) => {
  // ที่อยู่ Supabase ของ build นี้ — CSP ใช้ล็อกให้ยอมเฉพาะโฮสต์นั้น (ดู vite/csp.ts)
  const supabaseUrl = loadEnv(mode, process.cwd(), 'VITE_').VITE_SUPABASE_URL;
  return {
  /**
   * GitHub Pages วางเว็บไว้ใต้ /ชื่อ-repo/ ไม่ใช่รากโดเมน
   * ถ้าไม่ตั้ง base ไฟล์ JS/CSS/ฟอนต์จะถูกอ้างจากรากแล้วโหลดไม่เจอ = จอขาว
   * (โหมดอื่นไม่ตั้ง เพราะ share build เป็นไฟล์เดียวเอาไปวางที่ไหนก็ได้)
   */
  base: mode === 'pages' ? '/prostho-tracker/' : '/',
  // เผื่อรัน dev server ซ้อนกันหลายตัว (เช่น Claude สอง session): ถ้า runner กำหนดพอร์ตมาทาง env ก็ใช้ตามนั้น
  server: process.env.PORT ? { port: Number(process.env.PORT) } : undefined,
  build:
    mode === 'share'
      ? { outDir: 'dist-share', assetsInlineLimit: 100_000_000, chunkSizeWarningLimit: 8000 }
      : undefined,
  plugins: [
    phosphorWeights(),
    woff2Only(),
    // โหมด share รวมเป็นไฟล์เดียว สคริปต์เป็น inline — ใส่ CSP ที่นั่นต้องเปิด unsafe-inline
    cspMeta({ skip: mode === 'share', supabaseUrl }),
    fontSubsets(),
    react(),
    ...(mode === 'share' ? [viteSingleFile()] : []),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['apple-touch-icon.png', 'favicon-32.png', 'icon.svg'],
      manifest: {
        name: 'Prosth MU — บันทึกเคสทันตกรรมประดิษฐ์',
        short_name: 'Prosth MU',
        description: 'ติดตามความคืบหน้าเคสงานทันตกรรมประดิษฐ์ รายวิชา DTPT502',
        lang: 'th',
        theme_color: '#2B5CE6',
        background_color: '#F6F7F9',
        display: 'standalone',
        orientation: 'portrait',
        // ต้องตรงกับ base ไม่งั้นไอคอนบนหน้าจอโฮมเปิดไปที่รากโดเมนแล้วเจอ 404
        start_url: mode === 'pages' ? '/prostho-tracker/' : '/',
        scope: mode === 'pages' ? '/prostho-tracker/' : '/',
        icons: [
          { src: 'pwa-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'pwa-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // ฟอนต์ไทยมีขนาดใหญ่ — ต้องแคชไว้ให้ครบเพื่อให้ใช้งานออฟไลน์ได้จริง
        globPatterns: ['**/*.{js,css,html,woff2,png,svg}'],
        maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
        navigateFallback: 'index.html',
        /* หน้านโยบายความเป็นส่วนตัวเป็นไฟล์นิ่งแยก (Google เปิดดูตอนตรวจแอป) — ห้ามให้ service worker
           ตอบด้วยหน้าแอปแทน และไม่เก็บลงแคช จะได้เห็นฉบับล่าสุดเสมอเมื่อแก้เนื้อหา */
        navigateFallbackDenylist: [/^\/privacy\.html$/, /\.xlsx$/],
        globIgnores: ['**/privacy.html'],
      },
      devOptions: { enabled: false },
      disable: mode === 'share',
    }),
  ],
  };
});
