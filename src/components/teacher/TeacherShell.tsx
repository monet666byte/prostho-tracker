import { Archive, ArrowUUpLeft, CaretDoubleLeft, DotsThree, X, ChartLineUp, ClipboardText, Eye, GearSix, House, IdentificationCard, ListChecks, MagnifyingGlass, Printer, SquaresFour, Table, Users, SealCheck} from '@phosphor-icons/react';
import { useEffect, useState, type ReactNode } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { DemoBar } from '../DemoBar';
import { SandboxStrip } from '../SandboxStrip';
import { RoleFab } from '../RoleFab';
import { ToastView } from '../ToastView';
import { useAllCheckIns, useAllStudents, useGroups, useTeacher } from '../../hooks/data';
import { personName, t } from '../../lib/i18n';
import { useApp } from '../../store/app';
import { noteSignOutOutcome, wipeLocalDataOnSignOut } from '../../data/localWipe';
import { cloudEnabled } from '../../lib/cloud';
import { AdvisorGroupsDialog, useAdvisorPrompt } from './AdvisorGroups';
import { CommandPalette } from './CommandPalette';
import { resetAdvisorsIfNewYear } from '../../lib/advisors';
import { currentAdvisorIds } from '../../domain/group';
import { groupShort, sortGroupCodes } from '../../domain/group';
/* โลโก้ต้อง import ผ่าน bundler ไม่ใช่อ่านจาก public/ ตอนรัน
   เดิมเป็น `${BASE_URL}logo-mark.svg` = ไฟล์แยกที่ต้องวางข้าง index.html
   แต่ build:share ส่งออกไฟล์เดียว และ artifact host รับแค่ index.html
   รูปเลยขึ้นเป็น "?" ในลิงก์เดโมทุกครั้ง — ในเครื่อง dev ไม่เจอเพราะ public/ ถูกเสิร์ฟอยู่
   พอ import แบบนี้ assetsInlineLimit ของโหมด share จะฝังเป็น data URI ให้เอง ไม่ว่าไฟล์จะใหญ่แค่ไหน */
import logoMark from '../../assets/logo-mark.svg';
import { CLINIC_LAST_YEAR, CLINIC_START_YEAR, studentCohortLabel, studentYear } from '../../domain/cohort';
import { fixedReturnList, pendingPeopleByGroup } from '../../domain/today';
import { usePhone } from '../../hooks/usePhone';
import { BookTabs, BOOK_NAV, TeacherRail } from './TeacherRail';

/** คีย์เมนู — ต้องตรงกันทุกหน้าเพื่อไม่ให้เมนูซ้ายเปลี่ยนไปมา */
export type TeacherNav = 'overview' | 'mygroup' | 'cohort' | 'evaluate' | 'sa' | 'sect2' | 'sect3' | 'exams' | 'settings' | 'roster' | 'alumni';

type NavItem = {
  key: TeacherNav; label: string; short?: string; to: string; Icon: typeof SquaresFour;
  /** เลขหัวข้อในสมุด portfolio เล่มจริง — ต่อท้ายชื่อเมนูเป็นตัวอ้างอิงกลับไปที่เล่ม */
  sect?: string;
};

/** งานประจำกลุ่ม — เกาะอยู่ใต้ตัวเลือกกลุ่ม */
const GROUP_NAV: NavItem[] = [
  // ตรวจงานรายคนยุบเป็นหน้าลูกของสรุปกลุ่ม (กดชื่อนักศึกษาในตาราง) — ไม่มีเมนูของตัวเอง
  { key: 'mygroup', label: t('สรุปกลุ่ม'), to: '/teacher/group', Icon: Users },
  { key: 'evaluate', label: t('ประเมินรายคาบ'), short: t('ประเมิน'), to: '/teacher/evaluate', Icon: Table, sect: 'I' },
  /* Section II กับ III แยกเป็นคนละเมนู
     เดิมรวมหน้าเดียวใช้แท็บ เพราะกลัวว่าเห็น "Section III" ลอยมาแล้วงงว่าเลขอื่นหายไปไหน
     พอติดเลขครบทั้งสามหัวข้อ เมนูก็เล่าตัวเองได้ว่าไม่มีเลขไหนหาย และไม่ต้องมีแท็บซ้อนข้างใน
     ชื่อย่อภาษาไทยตามหัวข้อจริงในสมุด (Patient examination and treatment planning /
     Knowledge and skill assessments) ซึ่งยาวเกินกว่าจะใส่เต็มในแถบ 214px */
  { key: 'sect2', label: t('แผนการรักษา'), short: t('แผนรักษา'), to: '/teacher/sect2', Icon: ClipboardText, sect: 'II' },
  { key: 'sect3', label: t('ความรู้และทักษะ'), short: t('ความรู้'), to: '/teacher/sect3', Icon: ListChecks, sect: 'III' },
  /* OSCE + สอบ RPD design ว่าทำเป็นแค่ช่องติ๊กพอ ไม่ต้องมีฟอร์ม
     ไม่ติดเลข section เพราะ OSCE อยู่หน้าแรกสุดของเล่ม ส่วนใบสอบ design อยู่ใน Section II
     ติดเลขจะยิ่งงงกว่าเดิม — ตรงนี้จึงเป็นหมวดของตัวเองว่า "การสอบ" */
  { key: 'exams', label: t('การสอบ'), short: t('สอบ'), to: '/teacher/exams', Icon: SealCheck },
  /* แบบประเมินตนเอง — อยู่ล่างสุดเพราะทำปีละครั้งตอนจบเทอม 1
     ไม่ใช่งานประจำเหมือนสามอันบน · ผลพลอยได้คือ Section I กับ II–III ได้อยู่ติดกันตามลำดับเล่ม */
  { key: 'sa', label: t('ประเมินตนเอง'), short: t('SA'), to: '/teacher/sa', Icon: ClipboardText },
];

/** เมนูตั้งค่าและจัดการข้อมูล — แยกหมวดของตัวเองในแถบซ้าย (ไม่ปนกับงานดูข้อมูลทั้งชั้นปี) */
const SETUP_KEYS: TeacherNav[] = ['settings', 'roster'];

/* หน้าแรกอยู่บนสุดของแถบ แยกจากสองหมวด — หน้านี้มีทั้งโซนกลุ่มและโซนทั้งชั้นปี จึงไม่ใช่ของหมวดไหน */
const HOME_NAV: NavItem = { key: 'overview', label: t('หน้าแรก'), to: '/teacher', Icon: House };

/** ระดับชั้นปี */
const COHORT_NAV: NavItem[] = [
  { key: 'cohort', label: t('วิเคราะห์รวม'), short: t('วิเคราะห์'), to: '/teacher/analytics', Icon: ChartLineUp },
  { key: 'alumni', label: t('รุ่นที่จบแล้ว'), short: t('จบแล้ว'), to: '/teacher/alumni', Icon: Archive },
  /* ชื่อเมนู/หัวหน้าเป็น "ตั้งค่า" — หน้านี้มีทั้งเกณฑ์ · ระบบ · สำรองข้อมูล · PDPA แล้ว */
  { key: 'settings', label: t('ตั้งค่า'), short: t('ตั้งค่า'), to: '/teacher/settings', Icon: GearSix },
  /* รายชื่อ+นำเข้า: เฉพาะหัวหน้ารายวิชา — เมนูถูกซ่อนจากคนอื่น (canSeeRoster) และ Roster.tsx ตรวจซ้ำอีกชั้น */
  { key: 'roster', label: t('รายชื่อ & นำเข้า'), short: t('รายชื่อ'), to: '/teacher/roster', Icon: IdentificationCard },
];

/** เปิดช่องค้นหา (⌘K) จากหน้าไหนก็ได้ — หน้าแรกมือถือมีปุ่มค้นหาของตัวเอง แต่ตัวค้นหาอยู่ในเชลล์ */
const SEARCH_EVENT = 'pt-teacher-search';
export function openTeacherSearch() {
  window.dispatchEvent(new Event(SEARCH_EVENT));
}

/** ถามเรื่องกลุ่มที่ปรึกษาไปแล้วในการเปิดแอปครั้งนี้ — อยู่นอกคอมโพเนนต์เพราะเชลล์ถูกสร้างใหม่ทุกครั้งที่เปลี่ยนหน้า */
let advisorPromptShown = false;

/* แถบซ้ายพับเหลือไอคอน — จำไว้ในเครื่อง · ค่าเริ่มต้นกางไว้ (อ่านชื่อเมนูได้ทันที) */
const RAIL_KEY = 'pt-side-rail';
function readRail(): boolean {
  try { return localStorage.getItem(RAIL_KEY) === '1'; } catch { return false; }
}
let advisorResetTried = false;

export function TeacherShell({ active, children }: { active: TeacherNav; children: ReactNode }) {
  const navigate = useNavigate();
  const { session, signOut, teacherGroup, setTeacherGroup, myGroup, cloudUser } = useApp();
  // หน้า "รายชื่อ & นำเข้า" เปิดให้เฉพาะหัวหน้ารายวิชา — ไม่โชว์เมนูที่กดแล้วเจอทางตัน (โหมดเดโมเห็นได้ทุกคน)
  const canSeeRoster = !cloudEnabled || !!cloudUser?.isAdmin;
  // เปิดดูกลุ่มที่ไม่ใช่ของตัวเอง — ไม่ห้าม (อาจารย์เวรต้องข้ามกลุ่มได้) แต่ต้องรู้ตัวตลอดเวลา
  /* อาจารย์ดูแลได้หลายกลุ่ม — "กำลังดูกลุ่มอื่น" = ไม่อยู่ในกลุ่มไหนเลยที่ดูแล
     อ่านสดจากตาราง groups (ตัวที่กฎบนเซิร์ฟเวอร์ใช้) จึงอัปเดตทันทีหลังเลือก/ถอนตัว */
  const groupsAll = useGroups();
  const myGroups = session?.teacherId
    ? groupsAll.filter((g) => currentAdvisorIds(g).includes(session.teacherId)).map((g) => g.code)
    : [];
  const homeGroup = myGroup && myGroups.includes(myGroup) ? myGroup : myGroups[0] ?? myGroup;
  const offGroup = !!homeGroup && !myGroups.includes(teacherGroup) && teacherGroup !== homeGroup;
  /* อาจารย์ที่ปรึกษา (0024) — มีรุ่นที่กลุ่มยังไม่มีที่ปรึกษา และเรายังไม่ได้ดูแลกลุ่มไหนในรุ่นนั้น → ถามเอง
     เปิดครั้งเดียวต่อการเปิดแอป (ปิดแล้วไม่เด้งซ้ำตอนเปลี่ยนหน้า) · ตอบ "ไม่ได้เป็นที่ปรึกษา" = ไม่ถามรุ่นนั้นอีก */
  const needAdvisorPrompt = useAdvisorPrompt();
  const [advisorDialog, setAdvisorDialog] = useState<null | 'prompt' | 'manage'>(null);
  const [rail, setRail] = useState(readRail);
  /* ค้นหาได้ทุกอย่าง — ⌘K / Ctrl+K จากหน้าไหนก็ได้ · เชลล์ถูกสร้างใหม่ทุกหน้า สถานะเปิดจึงไม่ค้างข้ามหน้า */
  const [paletteOpen, setPaletteOpen] = useState(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((o) => !o);
      }
    };
    const onSearch = () => setPaletteOpen(true);
    window.addEventListener('keydown', onKey);
    window.addEventListener(SEARCH_EVENT, onSearch);
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener(SEARCH_EVENT, onSearch); };
  }, []);
  /* มือถือ: แถบล่าง 3 ปุ่ม (วันนี้ · กลุ่ม · เพิ่มเติม) แทนแถบเมนูบนที่เลื่อนข้าง ~11 แท็บ
     เมนูที่เหลือ + ตัวเลือกกลุ่ม + ออกจากระบบ อยู่ในแผ่น "เพิ่มเติม" */
  const [moreOpen, setMoreOpen] = useState(false);
  const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);
  const toggleRail = () => setRail((r) => {
    try { localStorage.setItem(RAIL_KEY, r ? '0' : '1'); } catch { /* โหมดส่วนตัว — จำไม่ได้ก็ไม่เป็นไร */ }
    return !r;
  });
  useEffect(() => {
    if (needAdvisorPrompt && !advisorPromptShown) {
      advisorPromptShown = true;
      setAdvisorDialog('prompt');
    }
  }, [needAdvisorPrompt]);
  // ขึ้นปีการศึกษาใหม่ → ล้างที่ปรึกษาของปีก่อน (ครั้งเดียวต่อการเปิดแอป · เซิร์ฟเวอร์ไม่ทำซ้ำถ้าล้างแล้ว)
  useEffect(() => {
    if (cloudEnabled && session?.teacherId && !advisorResetTried) {
      advisorResetTried = true;
      void resetAdvisorsIfNewYear();
    }
  }, [session?.teacherId]);
  const teacher = useTeacher(session?.teacherId);
  const students = useAllStudents();
  const checkins = useAllCheckIns();
  const groupById = new Map(students.map((st) => [st.id, st.group]));
  // งานค้างของอาจารย์ = นักศึกษาที่เช็คอินแล้วยังไม่ได้ประเมิน (นับเป็นคน — หน่วยที่อาจารย์คิด)
  const pendingByGroup = pendingPeopleByGroup(checkins, (id) => groupById.get(id));
  const pendingEval = pendingByGroup.get(teacherGroup) ?? 0;
  /* ปีของกลุ่ม = ชั้นปีของนักศึกษาในกลุ่มนั้น (คำนวณจากรุ่น) — ห้ามอ่านจากเลขในรหัสกลุ่ม
     เพราะรหัสใหม่คือ TH54-PT1 ที่ 54 = เลขรุ่น เดิมแปลเป็น "ปี 54" แล้วโชว์ "จบแล้ว" ทุกกลุ่ม
 */
  /**
   * ป้ายกลุ่มในตัวเลือก — ต้องแยกออกจากกันได้ทุกบรรทัด
   *
   * เดิมเขียนแค่ "PT1 · จบแล้ว" ทุกรุ่นที่จบ ผลคือในเดโมมี 27 บรรทัดที่ข้อความเหมือนกันเป๊ะ
   * (TH7-PT1 / TH8-PT1 / TH9-PT1 …) อาจารย์เลือกไม่ได้ว่าอันไหนรุ่นไหน
   * → รุ่นที่จบแล้วและรุ่นที่ยังไม่เริ่มต้องมีเลขรุ่นกำกับ
   *
   * และรุ่นที่รับรายชื่อไว้ล่วงหน้า (ยังไม่ถึง 1 มิ.ย.) ห้ามเขียน "ปี 4"
   * — หลักสูตรนี้ไม่มีปี 4 คนอ่านจะคิดว่าระบบคิดชั้นปีผิด
   */
  const labelOfGroup = (code: string): string => {
    const st = students.find((s) => s.group === code);
    if (!st) return '—';
    const y = studentYear(st);
    if (y > CLINIC_LAST_YEAR) return `${t('จบแล้ว')} ${studentCohortLabel(st)}`;
    if (y < CLINIC_START_YEAR) return `${t('ยังไม่เริ่ม')} ${studentCohortLabel(st)}`;
    return `${t('ปี')} ${y}`;
  };

  const doSignOut = async () => {
    const res = await wipeLocalDataOnSignOut();
    await signOut();
    /* ห้ามใช้ showToast ที่นี่ — ToastView อยู่ข้างใน TeacherShell ตัวนี้เอง
       พอ navigate ไป /login เชลล์ถูกถอด toast ตายไปพร้อมกัน
       ข้อความจึงไม่มีทางถึงตาผู้ใช้ */
    noteSignOutOutcome(res);
    navigate('/login');
  };

  /* ตัวเรียงอยู่ใน domain/group.ts (sortGroupCodes) เพราะเป็นกฎ ไม่ใช่การจัดหน้า —
     และเทสต์ได้ตรง ๆ · เหตุผลว่าเรียงแบบนี้ทำไม อยู่ที่นั่น */
  const groupCodes = sortGroupCodes([...new Set(students.map((s) => s.group))], students);
  const groupOption = (code: string) =>
    `${groupShort(code)} · ${labelOfGroup(code)}${code !== teacherGroup && pendingByGroup.get(code) ? ` · ${t('รอประเมิน {n}', { n: pendingByGroup.get(code)! })}` : ''}`;
  /* จอกว้าง (≥ 781px): แถบซ้ายแบบ IG แทนแถบเดิม (แถบเดิมยังอยู่ในหน้า แต่ CSS ซ่อน) */
  const phone = usePhone();
  const fixed = phone ? [] : fixedReturnList(checkins, new Set(students.filter((s) => s.group === teacherGroup).map((s) => s.id)));
  const nameOf = (id: string) => personName(students.find((s) => s.id === id), id);
  const inBook = !phone && BOOK_NAV.some((b) => b.key === active);

  return (
    <div className="deskwrap deskwrap--t">
      <SandboxStrip />
      <DemoBar />
      <div className="window">
        <aside className={`side${rail ? ' side--rail' : ''}`}>
          <div className="side__logo">
            {/* logo-mark = โลโก้รุ่นเส้นหนาสำหรับขนาดเล็ก (สร้างจาก scripts/make-icons.mjs) */}
            <img
              src={logoMark}
              alt=""
              width={30}
              height={30}
              style={{ borderRadius: 9, flex: 'none' }}
            />
            {/* ชื่อแอปฝั่งอาจารย์ — แก้ได้ทีเดียวที่นี่ถ้าภาคขอเปลี่ยน */}
            <b>Prosth MU</b>
            <button
              className="side__railbtn"
              onClick={toggleRail}
              aria-expanded={!rail}
              aria-label={rail ? t('กางแถบเมนู') : t('พับแถบเมนู')}
              title={rail ? t('กางแถบเมนู') : t('พับแถบเมนู')}
            >
              <CaretDoubleLeft size={14} weight="bold" />
            </button>
          </div>

          <div className="sidebox sidebox--home">
            <button className="side__search" onClick={() => setPaletteOpen(true)} title={rail ? t('ค้นหา') : undefined} aria-keyshortcuts={isMac ? 'Meta+K' : 'Control+K'}>
              <MagnifyingGlass size={17} />
              <span className="navlabel">{t('ค้นหา')}</span>
              <span className="navlabel--short">{t('ค้นหา')}</span>
              <kbd className="side__kbd">{isMac ? '⌘K' : 'Ctrl K'}</kbd>
            </button>
            <NavLink to={HOME_NAV.to} end className={active === HOME_NAV.key ? 'on' : undefined} title={rail ? HOME_NAV.label : undefined}>
              <HOME_NAV.Icon size={17} weight={active === HOME_NAV.key ? 'fill' : 'regular'} />
              <span className="navlabel">{HOME_NAV.label}</span>
              <span className="navlabel--short">{HOME_NAV.label}</span>
            </NavLink>
          </div>

          {/* แถบซ้ายแบบ B
              กล่องขาวสองใบบนพื้นเทา: งานของกลุ่ม (หัวกล่องคือตัวเลือกกลุ่ม) · ดูทั้งชั้นปี
              ตั้งค่า & ข้อมูล แยกออกมาเป็นหมวดของตัวเอง ไม่ปนกับงานดูข้อมูล */}
          <div className="sidebox sidebox--group">
          <label className="mygroup">
            {/* ป้าย "กลุ่มที่ดูแล" ซ่อนจากจอ แต่โปรแกรมอ่านหน้าจอยังอ่านเป็นชื่อช่องเลือก */}
            <span className="mygroup__label sronly">{t('กลุ่มที่ดูแล')}</span>
            <select value={teacherGroup} onChange={(e) => setTeacherGroup(e.target.value)}>
              {groupCodes.map((code) => (
                /* ชั้นปีเกิน 6 = รุ่นที่เรียนจบไปแล้ว — เขียน "จบแล้ว" ไม่ใช่ "ปี 7" ซึ่งไม่มีจริง */
                <option key={code} value={code}>
                  {/* กลุ่มอื่นที่มีคนรอประเมินมีเลขต่อท้าย — ดูกลุ่มหนึ่งอยู่ก็รู้ว่ากลุ่มอื่นมีงานรอ
                      กลุ่มที่เลือกอยู่ไม่ต่อท้าย: มีเลขแดงข้างเมนูประเมินแล้ว และช่องแคบ ต่อแล้วโดนตัด */}
                  {`${groupShort(code)} · ${labelOfGroup(code)}${code !== teacherGroup && pendingByGroup.get(code) ? ` · ${t('รอประเมิน {n}', { n: pendingByGroup.get(code)! })}` : ''}`}
                </option>
              ))}
            </select>
          </label>
          {/* พับแถบแล้วเหลือรหัสกลุ่ม · กดแล้วกางออกให้เลือกกลุ่ม */}
          <button className="side__railgroup" onClick={toggleRail} title={t('กลุ่มที่ดูแล')}>{groupShort(teacherGroup)}</button>
          {cloudEnabled && session?.teacherId && (
            <button className="linkbtn" onClick={() => setAdvisorDialog('manage')}
              style={{ margin: '-4px 0 8px 12px', font: '500 10.5px var(--font-body)', color: 'var(--accent)', textAlign: 'left' }}>
              {t('เลือกกลุ่มที่ปรึกษาของฉัน')}
            </button>
          )}

          <div className="side__cluster">
            {GROUP_NAV.map(({ key, label, short, to, Icon }) => (
              <NavLink key={key} to={to} className={key === active ? 'on' : undefined} title={rail ? label : undefined}>
                <Icon size={17} weight={key === active ? 'fill' : 'regular'} />
                <span className="navlabel">{label}</span>
                <span className="navlabel--short">{short ?? label}</span>
                {/* เลข I / II / III ข้างเมนูตัดออก — ชื่อเมนูบอกอยู่แล้ว */}
                {key === 'evaluate' && pendingEval > 0 && (
                  <span className="count" title={t('นักศึกษา {n} คนรอประเมิน', { n: pendingEval })}>{pendingEval}</span>
                )}
              </NavLink>
            ))}
          </div>

          </div>

          <div className="sidebox">
            <div className="side__section">{t('ทั้งชั้นปี')}</div>
            {COHORT_NAV.filter((n) => !SETUP_KEYS.includes(n.key)).map(({ key, label, short, to, Icon }) => (
              <NavLink key={key} to={to} className={key === active ? 'on' : undefined} title={rail ? label : undefined}>
                <Icon size={17} weight={key === active ? 'fill' : 'regular'} />
                <span className="navlabel">{label}</span>
                <span className="navlabel--short">{short ?? label}</span>
              </NavLink>
            ))}
          </div>
          <div className="side__section side__section--loose">{t('ตั้งค่า & ข้อมูล')}</div>
          {COHORT_NAV.filter((n) => SETUP_KEYS.includes(n.key) && (n.key !== 'roster' || canSeeRoster)).map(({ key, label, short, to, Icon }) => (
            <NavLink key={key} to={to} className={key === active ? 'on' : undefined} title={rail ? label : undefined}>
              <Icon size={17} weight={key === active ? 'fill' : 'regular'} />
              <span className="navlabel">{label}</span>
              <span className="navlabel--short">{short ?? label}</span>
            </NavLink>
          ))}

          {/* กล่อง "ขนาดตัวหนังสือ" กับป้าย BETA ย้ายไปหน้าตั้งค่าแล้ว — แถบซ้ายเหลือชื่อ + ออกจากระบบ */}
          <div className="side__foot" style={{ marginTop: 'auto', display: 'grid', gap: 8 }}>
            <div className="card" style={{ padding: 12, boxShadow: 'none' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                <span style={{ font: '600 12.5px var(--font-head)' }}>{personName(teacher, 'อาจารย์')}</span>
              </div>
              {/* บรรทัด "อาจารย์ที่ปรึกษากลุ่ม · PT7" ตัดออก — ซ้ำกับกล่องกลุ่มด้านบน */}
              {/* เครื่องอาจารย์ถือข้อมูลทั้งชั้นปี 96 คน — ข้อนี้สำคัญกว่าฝั่งนักศึกษา
                  ล้างเฉพาะตอน sync ครบ · "ปิดแอป" ไม่เข้าทางนี้ (ASVS V14.3.1) */}
              <button
                onClick={doSignOut}
                className="linkbtn"
                style={{ marginTop: 4, font: '500 10.5px var(--font-body)', color: 'var(--text-faint)' }}
                title={cloudEnabled ? t('ล้างข้อมูลออกจากเครื่องนี้ด้วย (ถ้า sync ครบแล้ว) · ปิดแอปเฉย ๆ ไม่ล้าง') : undefined}
              >
                {t('ออกจากระบบ')}
              </button>
            </div>
          </div>
        </aside>

        {!phone && <TeacherRail
          active={active}
          pendingEval={pendingEval}
          canSeeRoster={canSeeRoster}
          teacherName={personName(teacher, t('อาจารย์'))}
          teacherGroup={teacherGroup}
          groupCodes={groupCodes}
          groupOption={groupOption}
          onPickGroup={setTeacherGroup}
          searchOpen={paletteOpen}
          onSearch={() => setPaletteOpen((o) => !o)}
          onCloseSearch={() => setPaletteOpen(false)}
          onAdvisor={cloudEnabled && session?.teacherId ? () => setAdvisorDialog('manage') : undefined}
          onSignOut={doSignOut}
          fixed={fixed}
          studentName={nameOf}
        />}
        {inBook ? <div className="igcol"><BookTabs active={active} />{children}</div> : children}
      </div>
      {offGroup && (
        <div className="offgroup" role="status">
          <Eye size={15} weight="fill" style={{ flex: 'none' }} />
          <span>
            {t('กำลังดูกลุ่ม {other} — ไม่ใช่กลุ่มที่ปรึกษาของคุณ ({mine})', {
              other:groupShort(teacherGroup),
              mine: groupShort(homeGroup!),
            })}
            <b>{t(' · การเข้าดูถูกบันทึกไว้')}</b>
          </span>
          <button onClick={() => setTeacherGroup(homeGroup!)}>
            <ArrowUUpLeft size={13} weight="bold" />
            {t('กลับกลุ่มฉัน')}
          </button>
        </div>
      )}
      {/* หน้าประเมินมีแถบบันทึกติดล่างของตัวเอง — ไม่ซ้อนแถบเมนู (กลับหน้าแรกด้วยปุ่มย้อนกลับบนหัว) */}
      {active !== 'evaluate' && (
        <nav className="ttabs" aria-label={t('เมนู')}>
          <NavLink to="/teacher" end className={active === 'overview' ? 'on' : undefined} aria-label={t('วันนี้')}>
            <House size={23} weight={active === 'overview' ? 'fill' : 'regular'} />
          </NavLink>
          <NavLink to="/teacher/group" className={active === 'mygroup' ? 'on' : undefined} aria-label={t('กลุ่ม')}>
            <Users size={23} weight={active === 'mygroup' ? 'fill' : 'regular'} />
          </NavLink>
          {/* จุดแดง = กลุ่มที่ดูมีคนรอประเมิน */}
          <NavLink to="/teacher/evaluate"
            aria-label={pendingEval > 0 ? t('ประเมินรายคาบ — รอ {n} คน', { n: pendingEval }) : t('ประเมินรายคาบ')}>
            <Table size={23} weight="regular" />
            {pendingEval > 0 && <span className="ttabs__dot" aria-hidden />}
          </NavLink>
          <button
            className={active !== 'overview' && active !== 'mygroup' ? 'on' : undefined}
            onClick={() => setMoreOpen(true)}
            aria-label={t('เพิ่มเติม')}
            aria-expanded={moreOpen}
          >
            <DotsThree size={26} weight="bold" />
          </button>
        </nav>
      )}
      {moreOpen && (
        <div className="tsheet" role="dialog" aria-modal="true" aria-label={t('เพิ่มเติม')}>
          <button className="tsheet__scrim" aria-label={t('ปิด')} onClick={() => setMoreOpen(false)} />
          <div className="tsheet__body">
            <span className="tsheet__grab" aria-hidden />
            <div className="tsheet__head">
              <b>{personName(teacher, t('อาจารย์'))}</b>
              <button className="tsheet__x" onClick={() => setMoreOpen(false)} aria-label={t('ปิด')}><X size={16} weight="bold" /></button>
            </div>
            <label className="tsheet__group">
              <span>{t('กลุ่มที่ดู')}</span>
              <select value={teacherGroup} onChange={(e) => setTeacherGroup(e.target.value)}>
                {groupCodes.map((code) => (
                  <option key={code} value={code}>
                    {`${groupShort(code)} · ${labelOfGroup(code)}${code !== teacherGroup && pendingByGroup.get(code) ? ` · ${t('รอประเมิน {n}', { n: pendingByGroup.get(code)! })}` : ''}`}
                  </option>
                ))}
              </select>
            </label>
            <div className="tsheet__list" onClick={(e) => { if ((e.target as HTMLElement).closest('a')) setMoreOpen(false); }}>
              {[...GROUP_NAV.filter((n) => n.key !== 'mygroup'), ...COHORT_NAV.filter((n) => n.key !== 'roster' || canSeeRoster)].map(({ key, label, to, Icon }) => (
                <NavLink key={key} to={to} className={key === active ? 'on' : undefined}>
                  <Icon size={20} weight={key === active ? 'fill' : 'regular'} />
                  <span>{label}</span>
                  {key === 'evaluate' && pendingEval > 0 && <span className="count">{pendingEval}</span>}
                </NavLink>
              ))}
              <button onClick={() => { setMoreOpen(false); setPaletteOpen(true); }}>
                <MagnifyingGlass size={20} /><span>{t('ค้นหา')}</span>
              </button>
              {cloudEnabled && session?.teacherId && (
                <button onClick={() => { setMoreOpen(false); setAdvisorDialog('manage'); }}>
                  <Users size={20} /><span>{t('เลือกกลุ่มที่ปรึกษาของฉัน')}</span>
                </button>
              )}
            </div>
            <button className="tsheet__out" onClick={doSignOut}>{t('ออกจากระบบ')}</button>
          </div>
        </div>
      )}
      {advisorDialog && (
        <AdvisorGroupsDialog mode={advisorDialog} onClose={() => setAdvisorDialog(null)} />
      )}
      <CommandPalette
        drawer={!phone}
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        pages={[
          ...[HOME_NAV, ...GROUP_NAV, ...COHORT_NAV.filter((n) => n.key !== 'roster' || canSeeRoster)].map(({ key, label, to, Icon }) => ({ key, label, to, Icon })),
          { key: 'report', label: t('รายงานประจำเดือน'), to: '/teacher/report', Icon: Printer },
        ]}
      />
      <ToastView variant="desk" />
      <RoleFab low />
    </div>
  );
}
