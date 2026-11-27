import {
  Archive, Bell, CaretRight, ChartLineUp, ClipboardText, GearSix, House, IdentificationCard, List, ListChecks,
  MagnifyingGlass, SealCheck, SignOut, Table, UserCircle, Users, X,
} from '@phosphor-icons/react';
import type { Icon } from '@phosphor-icons/react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { cloudEnabled } from '../../lib/cloud';
import { thaiShort } from '../../lib/date';
import { t } from '../../lib/i18n';
import { usePhone } from '../../hooks/usePhone';
import { groupShort } from '../../domain/group';
import type { TodaySummary } from '../../domain/today';
import { LinkRequestsPanel, useLinkRequests } from './LinkRequestsPanel';
import type { TeacherNav } from './TeacherShell';
import logoMark from '../../assets/logo-mark.svg';
import '../../styles/teacher-wide.css';

/**
 * แถบซ้ายแบบ IG สำหรับจอกว้าง (iPad / คอม ≥ 781px)
 *
 * คอมกางเห็นชื่อเมนู · iPad และตอนเปิดแผงค้นหา/แจ้งเตือน พับเหลือไอคอน
 * เมนูหลักเหลือ 7 ปุ่ม ของที่ใช้ไม่บ่อย (สมุดของกลุ่ม · รุ่นที่จบ · ตั้งค่า · ออกจากระบบ) อยู่ใต้ "เพิ่มเติม"
 * มือถือไม่ใช้แถบนี้ (CSS ซ่อน) — มีแถบล่างของตัวเองใน TeacherShell
 */

/** หน้าใน "สมุดของกลุ่ม" — สี่หน้านี้มีแท็บบนหัวให้สลับกันได้ */
export const BOOK_NAV: Array<{ key: TeacherNav; label: string; to: string; Icon: Icon }> = [
  { key: 'sect2', label: t('แผนการรักษา'), to: '/teacher/sect2', Icon: ClipboardText },
  { key: 'sect3', label: t('ความรู้และทักษะ'), to: '/teacher/sect3', Icon: ListChecks },
  { key: 'exams', label: t('การสอบ'), to: '/teacher/exams', Icon: SealCheck },
  { key: 'sa', label: t('ประเมินตนเอง'), to: '/teacher/sa', Icon: ClipboardText },
];
const MORE_KEYS: TeacherNav[] = ['sect2', 'sect3', 'exams', 'sa', 'alumni', 'settings'];

type Panel = null | 'notif' | 'more';

export function TeacherRail({
  active, pendingEval, canSeeRoster, teacherName, teacherGroup, groupCodes, groupOption, onPickGroup,
  searchOpen, onSearch, onCloseSearch, onAdvisor, onSignOut, fixed, studentName,
}: {
  active: TeacherNav;
  pendingEval: number;
  canSeeRoster: boolean;
  teacherName: string;
  teacherGroup: string;
  groupCodes: string[];
  /** ข้อความในตัวเลือกกลุ่ม — ตัวเดียวกับแถบเดิม (ปี/จบแล้ว/รอประเมิน n) */
  groupOption: (code: string) => string;
  onPickGroup: (code: string) => void;
  searchOpen: boolean;
  onSearch: () => void;
  onCloseSearch: () => void;
  onAdvisor?: () => void;
  onSignOut: () => void;
  /** นศ. แก้คาบตามที่ขอแล้ว (กลุ่มที่ดูอยู่) — ชุดเดียวกับกระดิ่งบนมือถือ */
  fixed: TodaySummary['fixedList'];
  studentName: (id: string) => string;
}) {
  const phone = usePhone();
  const navigate = useNavigate();
  const [panel, setPanel] = useState<Panel>(null);
  const links = useLinkRequests(!phone);
  const bellCount = fixed.length + links.rows.length;
  const moreRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!panel) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setPanel(null); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [panel]);
  // เปิดค้นหา = ปิดแผงอื่น (แผงเดียวต่อครั้งแบบ IG)
  useEffect(() => { if (searchOpen) setPanel(null); }, [searchOpen]);

  const toggle = (p: Exclude<Panel, null>) => { if (searchOpen) onCloseSearch(); setPanel((cur) => (cur === p ? null : p)); };
  const mini = searchOpen || panel === 'notif';
  const go = (to: string) => { setPanel(null); navigate(to); };

  const item = (key: TeacherNav, to: string, label: string, Ic: Icon, extra?: ReactNode, end?: boolean) => {
    const on = key === active && !panel && !searchOpen;
    return (
      <NavLink to={to} end={end} className={`igr__nav${on ? ' on' : ''}`} title={label} onClick={() => { setPanel(null); if (searchOpen) onCloseSearch(); }}
        aria-current={key === active ? 'page' : undefined}>
        <Ic size={26} weight={on ? 'fill' : 'regular'} aria-hidden />
        {extra}
        <span className="igr__lbl">{label}</span>
      </NavLink>
    );
  };

  return (
    <>
      <nav className={`igr${mini ? ' igr--mini' : ''}`} aria-label={t('เมนู')}>
        <div className="igr__brand">
          {/* โลโก้ import ผ่าน bundler เหตุผลเดียวกับใน TeacherShell (ลิงก์เดโมไฟล์เดียว) */}
          <img src={logoMark} alt="" width={32} height={32} />
          <b className="igr__lbl">Prosth MU</b>
        </div>
        {item('overview', '/teacher', t('หน้าแรก'), House, undefined, true)}
        <button className={`igr__nav${searchOpen ? ' on box' : ''}`} onClick={onSearch} title={t('ค้นหา')} aria-expanded={searchOpen}>
          <MagnifyingGlass size={26} weight={searchOpen ? 'bold' : 'regular'} aria-hidden />
          <span className="igr__lbl">{t('ค้นหา')}</span>
        </button>
        {item('evaluate', '/teacher/evaluate', t('ประเมินรายคาบ'), Table,
          pendingEval > 0 ? <span className="igr__badge" aria-label={t('รอประเมิน {n}', { n: pendingEval })}>{pendingEval}</span> : undefined)}
        {item('mygroup', '/teacher/group', t('สรุปกลุ่ม'), Users)}
        <button className={`igr__nav${panel === 'notif' ? ' on box' : ''}`} onClick={() => toggle('notif')} title={t('แจ้งเตือน')}
          aria-expanded={panel === 'notif'}
          aria-label={bellCount ? t('แจ้งเตือน — {n} เรื่อง', { n: bellCount }) : t('แจ้งเตือน')}>
          <Bell size={26} weight={panel === 'notif' ? 'fill' : 'regular'} aria-hidden />
          {bellCount > 0 && <span className="igr__dot" aria-hidden />}
          <span className="igr__lbl">{t('แจ้งเตือน')}</span>
        </button>
        {item('cohort', '/teacher/analytics', t('ทั้งชั้นปี'), ChartLineUp)}
        {canSeeRoster && item('roster', '/teacher/roster', t('รายชื่อ'), IdentificationCard)}
        {item('settings', '/teacher/settings', teacherName, UserCircle)}

        <div className="igr__spacer" />

        {/* กลุ่มที่ดู — ตัวเลือกของระบบซ้อนทับป้าย แตะแล้วได้รายการกลุ่มทันที */}
        <label className="igr__grp" title={t('กลุ่มที่ดูแล')}>
          <span className="igr__grpcode">{groupShort(teacherGroup)}</span>
          <span className="igr__lbl">{groupOption(teacherGroup)}</span>
          <select value={teacherGroup} onChange={(e) => onPickGroup(e.target.value)} aria-label={t('กลุ่มที่ดูแล')}>
            {groupCodes.map((code) => <option key={code} value={code}>{groupOption(code)}</option>)}
          </select>
        </label>

        <div className="igr__morewrap" ref={moreRef}>
          <button className={`igr__nav${panel === 'more' || (MORE_KEYS.includes(active) && active !== 'settings') ? ' on' : ''}`}
            onClick={() => toggle('more')} aria-expanded={panel === 'more'} title={t('เพิ่มเติม')}>
            <List size={26} weight={panel === 'more' ? 'bold' : 'regular'} aria-hidden />
            <span className="igr__lbl">{t('เพิ่มเติม')}</span>
          </button>
          {panel === 'more' && (
            <div className="igr__menu" role="menu" aria-label={t('เพิ่มเติม')}>
              <div className="igr__mh">{t('สมุดของกลุ่ม')}</div>
              {BOOK_NAV.map(({ key, label, to, Icon: Ic }) => (
                <button key={key} role="menuitem" className={key === active ? 'on' : undefined} onClick={() => go(to)}>
                  <Ic size={22} weight={key === active ? 'fill' : 'regular'} aria-hidden /><span>{label}</span>
                </button>
              ))}
              <hr />
              <button role="menuitem" className={active === 'alumni' ? 'on' : undefined} onClick={() => go('/teacher/alumni')}>
                <Archive size={22} aria-hidden /><span>{t('รุ่นที่จบแล้ว')}</span>
              </button>
              <button role="menuitem" className={active === 'settings' ? 'on' : undefined} onClick={() => go('/teacher/settings')}>
                <GearSix size={22} aria-hidden /><span>{t('ตั้งค่า')}</span>
              </button>
              {onAdvisor && (
                <button role="menuitem" onClick={() => { setPanel(null); onAdvisor(); }}>
                  <Users size={22} aria-hidden /><span>{t('เลือกกลุ่มที่ปรึกษาของฉัน')}</span>
                </button>
              )}
              <hr />
              <button role="menuitem" onClick={() => { setPanel(null); onSignOut(); }}
                title={cloudEnabled ? t('ล้างข้อมูลออกจากเครื่องนี้ด้วย (ถ้า sync ครบแล้ว) · ปิดแอปเฉย ๆ ไม่ล้าง') : undefined}>
                <SignOut size={22} aria-hidden /><span>{t('ออกจากระบบ')}</span>
              </button>
            </div>
          )}
        </div>
      </nav>

      {panel && <button className="igr__scrim" aria-label={t('ปิด')} onClick={() => setPanel(null)} />}

      {panel === 'notif' && (
        <aside className="igr__drawer" role="dialog" aria-label={t('แจ้งเตือน')}>
          <div className="igr__dh">
            <h2>{t('แจ้งเตือน')}</h2>
            <button className="igr__x" onClick={() => setPanel(null)} aria-label={t('ปิด')}><X size={18} weight="bold" /></button>
          </div>
          {fixed.length > 0 && (
            <section>
              <div className="igr__dsub"><b>{t('นศ. แก้คาบตามที่ขอแล้ว')}</b><span>{t('แตะ = ประเมิน')}</span></div>
              {fixed.map((f) => (
                <button key={f.checkinId} className="igr__drow" onClick={() => go(`/teacher/evaluate?student=${encodeURIComponent(f.studentId)}`)}>
                  <span className="igr__nb" aria-hidden />
                  <span className="igr__dt">
                    <b>{studentName(f.studentId)}</b>
                    <span>{t('คาบ {d}', { d: thaiShort(f.date) })}{f.editedAt ? ` · ${t('แก้เมื่อ {d}', { d: thaiShort(f.editedAt) })}` : ''}</span>
                  </span>
                  <CaretRight size={18} className="igr__chev" aria-hidden />
                </button>
              ))}
            </section>
          )}
          {cloudEnabled && <div className="igr__links"><LinkRequestsPanel alwaysShow data={links} /></div>}
          {bellCount === 0 && !links.error && (
            <div className="igr__empty">
              <b>{t('ยังไม่มีเรื่องใหม่')}</b>
              <span>{t('จุดแดงจะขึ้นเมื่อ นศ. แก้คาบตามที่ขอ หรือ นศ. ขอผูกบัญชีรออาจารย์ยืนยัน')}</span>
            </div>
          )}
        </aside>
      )}
    </>
  );
}

/** แท็บบนหัวของสี่หน้าใน "สมุดของกลุ่ม" — จอกว้างเท่านั้น (มือถือเข้าผ่านแผ่นเพิ่มเติม) */
export function BookTabs({ active }: { active: TeacherNav }) {
  return (
    <div className="igbook">
      <div className="igbook__kick">{t('สมุดของกลุ่ม')}</div>
      <nav className="igbook__tabs" aria-label={t('สมุดของกลุ่ม')}>
        {BOOK_NAV.map(({ key, label, to }) => (
          <NavLink key={key} to={to} className={key === active ? 'on' : undefined} aria-current={key === active ? 'page' : undefined}>{label}</NavLink>
        ))}
      </nav>
    </div>
  );
}
