import {
  BatteryFull, BookOpen, CalendarCheck, CellSignalFull, CellSignalSlash, ChartDonut, CloudSlash, House, UsersThree, WifiHigh,
} from '@phosphor-icons/react';
import { useEffect, useState, type ReactNode } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { useApp } from '../../store/app';
import { clock } from '../../lib/date';
import { collapseThreshold } from '../../lib/steadyHeader';
import { t } from '../../lib/i18n';
import { ToastView } from '../ToastView';
import { SandboxStrip } from '../SandboxStrip';
import { DemoBar } from '../DemoBar';
import { RoleFab } from '../RoleFab';

/* ห้าแท็บ — "สมุด" คือ portfolio ของตัวเอง (Section I/II/III)
   เดิมมีแค่การ์ดบนหน้าแรก ซึ่งอยู่ต่ำกว่าขอบจอ 196px ต้องเลื่อนลงไปหา
   ผู้ใช้ถามหาสองรอบว่าเปิดเล่มตัวเองยังไง = หาไม่เจอจริง จึงยกขึ้นมาเป็นแท็บ */
const TABS = [
  { to: '/app', label: t('หน้าแรก'), Icon: House, end: true },
  { to: '/app/patients', label: t('คนไข้'), Icon: UsersThree, end: false },
  { to: '/app/criteria', label: t('เกณฑ์'), Icon: ChartDonut, end: false },
  { to: '/app/checkin', label: t('คาบ'), Icon: CalendarCheck, end: false },
  { to: '/app/portfolio', label: t('สมุด'), Icon: BookOpen, end: false },
];

/** ความสูงเต็มของเครื่อง (820 + ขอบ 10×2) */
const PHONE_OUTER = 840;

/**
 * ย่อทั้งเครื่องด้วย scale ให้พอดีความสูงจอเสมอ — วัดจาก innerHeight จริง
 * เลยรอดทั้งจอเตี้ย ทั้ง zoom ของเบราว์เซอร์ (ที่ CSS media query จับไม่ได้)
 */
function usePhoneScale(): number {
  const [scale, setScale] = useState(1);
  useEffect(() => {
    const fit = () => {
      // มือถือจริง หรือแท็บเล็ตจอสัมผัส (iPad) = เต็มจอ ไม่ย่อ — ให้ตรงกับ media query ฝั่ง CSS
      const touchTablet = window.matchMedia('(pointer: coarse)').matches && window.innerWidth <= 1400;
      if (window.innerWidth <= 780 || touchTablet) return setScale(1);
      const avail = window.innerHeight - 136; // เผื่อแถบเดโม + ระยะขอบ (เผื่อเยอะไว้ กันขอบล่างโดนตัด)
      setScale(Math.min(1, Math.max(0.5, avail / PHONE_OUTER)));
    };
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, []);
  return scale;
}

export function PhoneFrame({ children, rail = false }: { children: ReactNode; rail?: boolean }) {
  const scale = usePhoneScale();
  return (
    <div className="phonewrap" style={{ height: PHONE_OUTER * scale, display: 'flex', justifyContent: 'center' }}>
      <div className={rail ? 'phone phone--rail' : 'phone'} style={{ transform: `scale(${scale})`, transformOrigin: 'top center' }}>
        {children}
      </div>
    </div>
  );
}

function StatusBar() {
  const offline = useApp((s) => s.offline);
  return (
    <div className="statusbar">
      <span>{clock(new Date())}</span>
      <span className="icons">
        {offline ? <CellSignalSlash weight="fill" /> : <CellSignalFull weight="fill" />}
        {offline ? <CloudSlash weight="fill" /> : <WifiHigh weight="fill" />}
        <BatteryFull weight="fill" />
      </span>
    </div>
  );
}

/* แถบล่างแบบกระจก ไอคอนล้วน · ป้ายชื่ออยู่ใน aria-label
   · ป้ายชื่อแท็บซ่อนจากตา แต่ยังอยู่ใน aria-label ให้ VoiceOver อ่าน
   · พื้นรองแท็บที่เลือกเป็นชิ้นเดียว เลื่อนไปหาแท็บใหม่ (ไม่กระพริบย้ายที่)
   · เคยหดตอนเลื่อนลง — ผู้ใช้ลองบนมือถือแล้วขอเอาออก แถบคงขนาดเดียว */
// แต่ละหน้าสร้าง Shell ของตัวเอง แถบจึงถูกสร้างใหม่ทุกครั้งที่เปลี่ยนแท็บ
// จำตำแหน่งเดิมไว้นอกคอมโพเนนต์ แล้วค่อยเลื่อนพื้นรองจากที่เดิมไปที่ใหม่หลังวาดเฟรมแรก
let lastTabIndex = 0;

function TabBar() {
  const { pathname } = useLocation();
  const active = TABS.findIndex(({ to, end }) => (end ? pathname === to : pathname.startsWith(to)));
  const [pillAt, setPillAt] = useState(lastTabIndex);
  useEffect(() => {
    if (active < 0) return;
    const id = requestAnimationFrame(() => setPillAt(active));
    lastTabIndex = active;
    return () => cancelAnimationFrame(id);
  }, [active]);
  return (
    <nav className="tabbar" style={{ '--tab-i': pillAt } as React.CSSProperties}>
      {active >= 0 && <span className="tabbar__pill" aria-hidden />}
      {TABS.map(({ to, label, Icon, end }) => (
        <NavLink key={to} to={to} end={end} aria-label={label} className={({ isActive }) => (isActive ? 'on' : undefined)}>
          {({ isActive }) => (
            <i>
              <Icon size={23} weight={isActive ? 'fill' : 'regular'} />
            </i>
          )}
        </NavLink>
      ))}
    </nav>
  );
}

/* แถบเมนูด้านซ้ายสำหรับ iPad
   จอกว้างแถบล่างยืดเต็มจอ ไอคอนห่างกันมาก ขอบไม่ตรงกับเนื้อหาที่อยู่กลางจอ
   แท็บเดียวกับแถบล่าง แต่มีป้ายชื่อใต้ไอคอนเพราะที่เหลือ · แสดง/ซ่อนด้วย CSS ใน student-tablet.css
   (มือถือและกรอบเดโมบนคอมยังใช้แถบล่างเหมือนเดิม) */
function SideRail() {
  return (
    <nav className="siderail" aria-label={t('เมนู')}>
      {TABS.map(({ to, label, Icon, end }) => (
        <NavLink key={to} to={to} end={end} className={({ isActive }) => (isActive ? 'on' : undefined)}>
          {({ isActive }) => (
            <>
              <Icon size={26} weight={isActive ? 'fill' : 'regular'} aria-hidden />
              <span>{label}</span>
            </>
          )}
        </NavLink>
      ))}
    </nav>
  );
}

/**
 * ติดธง data-scrolled ให้ตัวที่เลื่อน — หัวเรื่องใช้โชว์เส้นคั่นเฉพาะตอนมีเนื้อหาข้างหลัง
 * ใช้ onScroll ตรงๆ แทน useEffect+ref เพราะ ref ผูกพลาดได้ตอน remount ข้ามบทบาท
 * (เจอจริง: effect ไม่รันหลังสลับหน้า attribute เลยไม่ลง) — onScroll อยู่กับ element เสมอ
 */
function markScrolled(e: React.UIEvent<HTMLDivElement>) {
  const el = e.currentTarget;
  // แผงน้ำเงินหดเมื่อเลื่อนเกินระยะที่มันหด ไม่ใช่ 4px — เหตุผลอยู่หัว lib/steadyHeader.ts
  el.dataset.scrolled = el.scrollTop > collapseThreshold(el) ? 'true' : 'false';
}

export function Shell({ children, footer, overlay }: { children: ReactNode; footer?: ReactNode; overlay?: ReactNode }) {
  return (
    <div className="canvas">
      <DemoBar />
      <PhoneFrame rail>
        <StatusBar />
        <SandboxStrip />
        <SideRail />
        <div className="screen" onScroll={markScrolled}><div className="screenfill">{children}</div></div>
        {footer}
        <TabBar />
        <RoleFab />
        <ToastView />
        {overlay}
      </PhoneFrame>
    </div>
  );
}

/** หน้าที่ไม่มี tab bar (S3, S7, S8 …) */
export function PlainShell({ children, footer, overlay }: { children: ReactNode; footer?: ReactNode; overlay?: ReactNode }) {
  return (
    <div className="canvas">
      <DemoBar />
      {/* หน้าย่อย (รายละเอียดเคส ฯลฯ) มีแถบซ้ายด้วยบน iPad — ไม่งั้นเมนูหายๆ โผล่ๆ ทุกครั้งที่กดเข้าเคส */}
      <PhoneFrame rail>
        <StatusBar />
        <SandboxStrip />
        <SideRail />
        {/* แถบปุ่มล่างอยู่ท้ายพื้นที่เลื่อนและติดขอบล่าง (liquid.css) — เนื้อหาไหลลอดใต้แถบ ใช้จอได้เต็ม
            เดิมอยู่นอกพื้นที่เลื่อน กินจอราว 210px บนหน้าเคส · เลื่อนสุดแล้วไม่มีอะไรจมใต้แถบ เพราะแถบกินที่ท้ายเนื้อหาเอง */}
        <div className="screen screen--plain" onScroll={markScrolled}><div className="screenfill">{children}</div>{footer}</div>
        <ToastView />
        {overlay}
      </PhoneFrame>
    </div>
  );
}
