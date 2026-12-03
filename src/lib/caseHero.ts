import { flushSync } from 'react-dom';

/**
 * แตะชื่อคนไข้บนการ์ดหน้าแรก → การ์ดขยายกลายเป็นหัวน้ำเงินของหน้าเคส (และหดกลับตอนกดย้อน)
 * ใช้ View Transitions ของเบราว์เซอร์: ของที่ชื่อ view-transition-name ตรงกันสองหน้าจะเลื่อน/ขยายหากัน
 * เบราว์เซอร์ที่ไม่รองรับ หรือผู้ใช้ตั้งลดการเคลื่อนไหว = เปลี่ยนหน้าเฉยๆ เหมือนเดิม
 */

/** ชื่อที่การ์ดหน้าแรกกับหัวหน้าเคสใช้ร่วมกัน — ต้องมีหน้าละชิ้นเดียว */
export const HERO = { card: 'case-hero', name: 'case-name', step: 'case-step', track: 'case-track' } as const;

/** เคสล่าสุดที่เปิดจากการ์ด — กลับมาหน้าแรกแล้วการ์ดใบนี้อยู่หน้าสุด ให้หัวหดกลับลงที่เดิมได้ */
let lastHeroId: string | null = null;
export const heroCaseId = () => lastHeroId;

type VT = { startViewTransition?: (cb: () => void | Promise<void>) => unknown };

function canAnimate(): boolean {
  if (typeof document === 'undefined' || !(document as VT).startViewTransition) return false;
  try { return !window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return true; }
}

/** เปิดหน้าเคสจากการ์ด */
export function openCaseFromCard(id: string, go: () => void) {
  lastHeroId = id;
  if (!canAnimate()) { go(); return; }
  (document as VT).startViewTransition!(() => { flushSync(go); });
}

/**
 * ย้อนกลับจากหน้าเคส — navigate(-1) เปลี่ยนหน้าแบบไม่รอ (popstate) จึงรอให้หน้าเก่ากลับมาวาดก่อนค่อยถ่ายภาพปลายทาง
 * มีเพดานเวลา: ไม่เกิด popstate (เปิดหน้าเคสตรงๆ ไม่มีหน้าก่อน) ก็ไม่ค้าง
 */
export function backWithHero(goBack: () => void) {
  if (!canAnimate()) { goBack(); return; }
  (document as VT).startViewTransition!(() => new Promise<void>((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      window.removeEventListener('popstate', onPop);
      resolve();
    };
    const onPop = () => requestAnimationFrame(() => requestAnimationFrame(finish));
    window.addEventListener('popstate', onPop);
    goBack();
    setTimeout(finish, 350);
  }));
}
