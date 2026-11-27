/**
 * หัวแผงน้ำเงินที่หดตอนเลื่อน (.s-header.pagepanel — หน้าเคส · หน้าเกณฑ์) ไม่ให้เนื้อหากระโดด
 *
 * หัว sticky กินที่จริงในเนื้อหา หดเท่าไหร่ เนื้อหาข้างล่างก็โดนดึงขึ้นเท่านั้นภายในเสี้ยววินาที
 * (วัดได้: หน้าเคส ~50px · หน้าเกณฑ์ ~170px) และกระโดดกลับตอนเลื่อนกลับถึงบนสุด
 *
 * ① คืนส่วนที่หดเป็น margin-bottom ทุกเฟรมที่ขนาดหัวเปลี่ยน (ResizeObserver ทำงานหลังจัดหน้า ก่อนวาด)
 *    → ความสูงรวมของหัวคงที่ เนื้อหาอยู่ใต้นิ้วตลอด
 * ② ยุบเมื่อเลื่อนเกินระยะที่หด (ไม่ใช่ 4px) → ระหว่างนั้นเนื้อหาไหลลอดใต้แผงที่ยังกางอยู่
 *    พอหดเสร็จ เนื้อหาชิดใต้หัวพอดี ไม่มีช่องว่างโผล่
 *
 * ความสูงตอนกาง/ตอนหดวัดจริง (สลับสถานะแบบปิดแอนิเมชันแล้วอ่านค่า ในเฟรมเดียวกัน ผู้ใช้ไม่เห็น)
 * เพราะชิ้นที่หดมีหลายชิ้นและสูงไม่เท่ากันตามข้อมูล — ห้าม hard-code ระยะ
 */

type Steady = { full: number; collapsed: number };
const known = new WeakMap<HTMLElement, Steady>();

function busy(hd: HTMLElement): boolean {
  return typeof hd.getAnimations === 'function' && hd.getAnimations({ subtree: true }).length > 0;
}

/** อ่านความสูงตอนกางและตอนหด โดยไม่ให้มีแอนิเมชันวิ่ง (คลาส is-measuring ปิด transition ทั้งหน้า) */
function measure(sc: HTMLElement, hd: HTMLElement): Steady {
  const was = sc.dataset.scrolled ?? 'false';
  sc.classList.add('is-measuring');
  sc.dataset.scrolled = 'false';
  const full = hd.offsetHeight;
  sc.dataset.scrolled = 'true';
  const collapsed = hd.offsetHeight;
  sc.dataset.scrolled = was;
  void hd.offsetHeight; // ให้ค่ากลับเป็นสถานะเดิมก่อนเปิด transition คืน — ไม่งั้นจะเห็นแอนิเมชันหลอก
  sc.classList.remove('is-measuring');
  const s = { full, collapsed };
  known.set(hd, s);
  return s;
}

function compensate(hd: HTMLElement) {
  const s = known.get(hd);
  if (!s) return;
  hd.style.marginBottom = `${Math.max(0, s.full - hd.offsetHeight)}px`;
}

function setup(sc: HTMLElement, hd: HTMLElement): Steady {
  const s = known.get(hd);
  if (s) return s;
  const first = measure(sc, hd);
  new ResizeObserver(() => {
    // ข้อมูลในแผงเปลี่ยนตอนหยุดนิ่งที่บนสุด (เช่นกดผ่าน step) = ความสูงเปลี่ยนจริง → วัดใหม่
    if (sc.dataset.scrolled !== 'true' && !busy(hd)) measure(sc, hd);
    compensate(hd);
  }).observe(hd, { box: 'border-box' }); // ค่าเริ่ม (content-box) ไม่เห็น padding ที่บางลงตอนหด — เคยหลุด 5px
  return first;
}

/** ระยะเลื่อนที่ให้ติดธง data-scrolled — หัวทั่วไป 4px · แผงน้ำเงิน = เท่าที่แผงหด */
export function collapseThreshold(sc: HTMLElement): number {
  const hd = sc.querySelector<HTMLElement>('.s-header.pagepanel');
  if (!hd) return 4;
  let s = setup(sc, hd);
  // ก่อนเริ่มหดแต่ละรอบ วัดใหม่ถ้าแผงหยุดนิ่งอยู่ (ข้อมูลอาจเปลี่ยนระหว่างที่หดอยู่)
  if (sc.dataset.scrolled !== 'true' && !busy(hd)) s = measure(sc, hd);
  return Math.max(4, s.full - s.collapsed);
}
