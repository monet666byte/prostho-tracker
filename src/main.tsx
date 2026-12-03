import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import '@fontsource/anuphan/400.css';
import '@fontsource/anuphan/600.css';
import '@fontsource/anuphan/700.css';
import '@fontsource/noto-sans-thai/400.css';
import '@fontsource/noto-sans-thai/500.css';
import '@fontsource/noto-sans-thai/600.css';
// ฝั่งนักศึกษา: หัวข้อ Prompt + เนื้อความ Sarabun (ตั้งใต้ .phone ใน student.css) — หน้าอาจารย์ยังใช้ชุดเดิม
import '@fontsource/prompt/400.css';
import '@fontsource/prompt/500.css';
import '@fontsource/prompt/600.css';
import '@fontsource/prompt/700.css';
import '@fontsource/sarabun/400.css';
import '@fontsource/sarabun/500.css';
import '@fontsource/sarabun/600.css';
import '@fontsource/ibm-plex-mono/400.css';
import '@fontsource/ibm-plex-mono/500.css';
import '@fontsource/ibm-plex-mono/600.css';

import './styles/tokens.css';
import './styles/base.css';
import './styles/student.css';
import './styles/teacher.css';
import './styles/teacher-phone.css';
import './styles/student-tablet.css';
import './styles/liquid.css';
import './styles/home.css';
import App from './App';
import { AppBoundary } from './components/AppBoundary';
import { initTextSize } from './components/TextSize';
import { initTheme } from './lib/theme';
import { initInstall } from './lib/install';
import { watchAppUpdate } from './lib/appUpdate';
import { cloudEnabled } from './lib/cloud';

initTextSize();
initTheme();
// ต้องดักก่อน React เริ่มวาด — เบราว์เซอร์ยิง beforeinstallprompt เร็วมาก ช้าไปคือหลุด
initInstall();
watchAppUpdate();
// เว็บเดโม = โหมดลองเล่น: ให้ CSS รู้ เพื่อขยับหัวเรื่องที่ตรึงไว้ลงมาใต้แถบ (components/SandboxStrip)
if (!cloudEnabled) document.documentElement.classList.add('sandbox');

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {/* ตาข่ายชั้นนอกสุด — ครอบไว้ตรงนี้ ไม่ใช่ใน App เพราะต้องดักตอน App เองพังด้วย */}
    <AppBoundary>
      <App />
    </AppBoundary>
  </StrictMode>,
);
