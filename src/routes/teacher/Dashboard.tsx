import { Archive, BellRinging, CaretDown, CaretUp, Check, House, PauseCircle, SquaresFour, Users } from '@phosphor-icons/react';
import { Fragment, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { TeacherShell } from '../../components/teacher/TeacherShell';
import { ScopeHead } from '../../components/teacher/ScopeHead';
import { LinkRequestsPanel } from '../../components/teacher/LinkRequestsPanel';
import { PhoneHome } from '../../components/teacher/PhoneHome';
import { usePhone } from '../../hooks/usePhone';
import { openTeacherSearch } from '../../components/teacher/TeacherShell';
import { StepInfo } from '../../components/StepInfo';
import { TodayCard, TodayLines, type TodayLine } from '../../components/teacher/TodayCard';
import { TypeDonut } from '../../components/charts/TypeDonut';
import { TraceDrawer, TraceRow, type TraceContent } from '../../components/teacher/TraceDrawer';
import { DataAge } from '../../components/teacher/DataAge';
import { RequirementSlots } from '../../components/teacher/RequirementSlots';
import { isFollowUpGroup, pendingPeopleByGroup, todaySummary } from '../../domain/today';
import { lastPullAt, pullAll } from '../../data/cloudSync';
import { cloudEnabled } from '../../lib/cloud';
import { KINDS, kindOf, kindsPresent, typeMeta, workLabel, workMeta, type WorkKind } from '../../domain/catalog';
import { alumniOverview, cohortYearly, countByKind, staleRows, summarizeAll, summarizeGroups } from '../../domain/aggregate';
import { bottleneckByStep, riskByGroup, riskRows, worksAtStep } from '../../domain/analytics';
import {
  currentProc, daysSinceUpdate, isReturned, isStale, maxProgression, notCountedPieces, percentParts, procLabel, progression,
  isActiveWork, isWaitingForPatient, type NotCountedReason,
} from '../../domain/rules';
import type { Workpiece } from '../../domain/types';
import {
  useAllCheckIns, useAllPatients, useAllProgressUpdates, useAllStudents, useAllWorkpieces, useGroups, useIdentityLevel, usePatientNamesOn,
  usePendingPushCount, useSyncProblems, useSyncStatus, useTeacher,
} from '../../hooks/data';
import { patientLabel } from '../../lib/privacy';
import { WideHome } from '../../components/teacher/WideHome';
import { defaultYearView, useYearView, type YearView } from '../../hooks/useYearView';
import { YearSeg } from '../../components/teacher/YearSeg';
import { personName, t, tText } from '../../lib/i18n';
import { thaiShort } from '../../lib/date';
import { waitReasonLabel } from '../../lib/waitReason';
import { alumniReady, ensureAlumniSeeded } from '../../data/seed';
import { signOutToReLogin, useApp } from '../../store/app';
import { onUpdateReady, updateReady } from '../../lib/appUpdate';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../data/db';
import type { Teacher } from '../../domain/types';
import { currentAdvisorIds, groupShort, groupYearOf, sortGroupCodes, splitPersonName } from '../../domain/group';
import { cohortLabel, cohortOf, isActiveStudent, isAlumni, studentCohortLabel, studentYear } from '../../domain/cohort';

/* อ้างอิงเดิมทุกเรนเดอร์ — `?? []` สร้างอาร์เรย์ใหม่ทุกครั้ง ทำให้ useMemo ที่พึ่งมันไม่ memo จริง */
const EMPTY_TEACHERS: Teacher[] = [];

export default function Dashboard() {
  const { settings, showToast } = useApp();
  const navigate = useNavigate();
  const phone = usePhone();
  const link = useSyncStatus();
  const unsentCount = usePendingPushCount();
  const syncProblemList = useSyncProblems();
  const hasUpdate = useSyncExternalStore(onUpdateReady, updateReady);

  const allStudents = useAllStudents();
  const allWorks = useAllWorkpieces();
  const everyCheckIn = useAllCheckIns();
  const everyUpdate = useAllProgressUpdates();
  /* หน้าแรกจอกว้าง: บรรทัดผู้ป่วยบนการ์ดใช้ระดับปิดบังเดียวกับหน้าประเมิน */
  const everyPatient = useAllPatients();
  const evalIdLevel = useIdentityLevel('session-eval');
  const namesOn = usePatientNamesOn();
  // ตัวกรองชั้นปี — กรองที่ต้นทางสามลิสต์นี้ ทุกกราฟ/ตารางข้างล่างได้ผลตามอัตโนมัติ
  const myGroup = useApp((st) => st.myGroup);
  // ป้าย "กลุ่มคุณ" บนช่องกลุ่ม — กลุ่มที่ผูกกับบัญชี ถ้ายังไม่รู้ (เดโม/บัญชียังไม่ผูก) ใช้กลุ่มที่เลือกไว้ในแถบซ้าย "กลุ่มที่ดูแล"
  const teacherGroup = useApp((st) => st.teacherGroup);
  const ownGroup = myGroup ?? teacherGroup;
  // เข้าทางเมนู "รุ่นที่จบแล้ว" = ล็อกโหมดนี้ไว้ ไม่ปนกับตัวกรองชั้นปีที่จำไว้ในเครื่อง
  const alumniPage = useLocation().pathname.endsWith('/alumni');
  /* รุ่นที่จบแล้วโหลดตอนกด ไม่ได้โหลดตอนเปิดแอป (ดู ensureAlumniSeeded ใน seed.ts)
     ต้องมีสถานะ "กำลังโหลด" ให้เห็น ไม่งั้นกดเข้ามาจะเจอหน้าว่างแล้วนึกว่าไม่มีข้อมูล */
  const [alumniLoading, setAlumniLoading] = useState(false);
  /* revision ขยับตอนกด "รีเซ็ตข้อมูลเดโม" — ต้องอยู่ใน deps ด้วย
     ไม่งั้นรีเซ็ตขณะเปิดหน้ารุ่นจบค้างไว้ ข้อมูลจะหายแล้วไม่มีอะไรสั่งโหลดกลับ */
  const revision = useApp((st) => st.revision);
  useEffect(() => {
    if (!alumniPage) return;
    let alive = true;
    void (async () => {
      if (await alumniReady()) return;
      if (alive) setAlumniLoading(true);
      await ensureAlumniSeeded();
      if (alive) setAlumniLoading(false);
    })();
    return () => { alive = false; };
  }, [alumniPage, revision]);
  const [savedYearView, setYearView] = useYearView(
    // ปีเริ่มต้น = ปีของกลุ่มที่ตัวเองดูแล นับจากสมาชิกจริง ไม่ใช่แกะจากรหัสกลุ่ม
    // ยังโหลดนักศึกษาไม่เสร็จ · กลุ่มว่าง · กลุ่มที่จบไปแล้ว → 'รวมปี' ไว้ก่อน
    // ต้องรับเฉพาะ 5 กับ 6 เท่านั้น ค่าอื่นไม่มีแท็บรองรับ = เปิดมาเจอหน้าว่าง
    defaultYearView(groupYearOf(myGroup ?? undefined, allStudents)),
  );
  const yearView: YearView = alumniPage ? 'alumni' : savedYearView === 'alumni' ? 'all' : savedYearView;
  // รุ่นที่เลือกดูในโหมด "จบแล้ว" (null = ทุกรุ่นที่จบ) — เก็บย้อนหลังหลายรุ่นจึงต้องเลือกได้
  const [cohortPick, setCohortPick] = useState<number | null>(null);
  // ค้นหานักศึกษาข้ามกลุ่มภายในรุ่นที่กำลังดู
  const [query, setQuery] = useState('');
  const students = useMemo(
    () => {
      // 'จบแล้ว' = ชั้นปีเกิน 6 · 'รวมปี' = เฉพาะที่ยังเรียนอยู่ (ไม่ปนรุ่นที่จบไป)
      if (yearView === 'alumni') {
        const grads = allStudents.filter((s) => isAlumni(s));
        // ดูทีละรุ่นเสมอ — ยังไม่ได้เลือก = รุ่นที่เพิ่งจบล่าสุด (ไม่เอา "ทุกรุ่น")
        const cohorts = [...new Set(grads.map((s) => cohortOf(s)))].sort((a, b) => b - a);
        const pick = cohortPick ?? cohorts[0];
        return grads.filter((s) => cohortOf(s) === pick);
      }
      if (yearView === 'all') return allStudents.filter((s) => isActiveStudent(s));
      return allStudents.filter((s) => String(studentYear(s)) === yearView);
    },
    [allStudents, yearView, cohortPick],
  );
  const stuIds = useMemo(() => new Set(students.map((s) => s.id)), [students]);
  const works = useMemo(() => allWorks.filter((w) => stuIds.has(w.studentId)), [allWorks, stuIds]);

  const group = useApp((st) => st.teacherGroup);
  const setGroup = useApp((st) => st.setTeacherGroup);
  const [stepKind, setStepKind] = useState<WorkKind>('CB');
  // null = ยังไม่ได้เลือกเอง → เปิด step ที่กองมากสุดให้อัตโนมัติ · -1 = ผู้ใช้กดปิด
  const [openStep, setOpenStep] = useState<number | null>(null);
  const [pinged, setPinged] = useState<Record<string, boolean>>({});
  /* กล่องตัวเลขของช่องกลุ่มที่เพิ่งจิ้ม (ไอแพดไม่มี hover) — แตะที่อื่นแล้วปิด */
  const [peek, setPeek] = useState<string | null>(null);
  /* นาฬิกาเดินทุกนาที — ให้บรรทัด "ข้อมูลเก่า" โผล่เองโดยไม่ต้องรอให้หน้าวาดใหม่ด้วยเหตุอื่น */
  const [minuteTick, setMinuteTick] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => setMinuteTick((n) => n + 1), 60_000);
    return () => window.clearInterval(id);
  }, []);
  const studentsRef = useRef<HTMLDivElement>(null);
  const stripRef = useRef<HTMLDivElement>(null);
  const stepsRef = useRef<HTMLDivElement>(null);
  /** เลื่อนไปการ์ดแล้วกะพริบหนึ่งครั้ง — ใช้ร่วมกันระหว่างปุ่มในการ์ดกลุ่มกับบรรทัดในสรุปวันนี้ */
  const scrollFlash = (el: HTMLElement | null, block: ScrollLogicalPosition = 'start') => {
    if (!el) return;
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block });
    el.classList.remove('panel--flash');
    void el.offsetWidth;
    el.classList.add('panel--flash');
  };
  const goToStudents = (code: string) => {
    setGroup(code);
    setQuery('');
    setPeek(null);
    scrollFlash(studentsRef.current);
  };
  useEffect(() => {
    if (!peek) return;
    const close = (e: PointerEvent) => { if (!(e.target as Element).closest?.('.groupcell')) setPeek(null); };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, [peek]);

  const summaries = useMemo(() => summarizeAll(students, works, settings), [students, works, settings]);
  /* จุดคนในกล่องตัวเลขของช่องกลุ่ม — สีเสี่ยงตัวเดียวกับหน้าสรุปกลุ่ม (riskRows) ตัวเลขสองหน้าจึงตรงกัน */
  const activeStudents = useMemo(() => allStudents.filter((s) => isActiveStudent(s)), [allStudents]);
  /* คิดสีเสี่ยงครั้งเดียวจากทุกคนที่ยังเรียน — การ์ดกลุ่มกรองตามชั้นปีที่ดู · สรุปวันนี้ของที่ปรึกษาใช้กลุ่มตัวเองเสมอ (ไม่ขึ้นกับแท็บปี) */
  const riskAll = useMemo(
    () => riskRows(activeStudents, allWorks, settings, everyCheckIn, everyUpdate),
    [activeStudents, allWorks, settings, everyCheckIn, everyUpdate],
  );
  const groupRisk = useMemo(() => riskByGroup(riskAll.filter((r) => stuIds.has(r.student.id))), [riskAll, stuIds]);
  const groups = useMemo(() => summarizeGroups(summaries), [summaries]);
  const selected = groups.find((g) => g.code === group) ?? groups[0];
  const stale = useMemo(() => staleRows(students, works, settings), [students, works, settings]);
  const yearly = useMemo(() => cohortYearly(students, works, settings), [students, works, settings]);

  /* โซน "กลุ่มของฉัน" บนหน้าแรก ไม่ขึ้นกับแท็บชั้นปี (แท็บปีอยู่ในโซนทั้งชั้นปี)
     จึงสรุปจากทุกคนที่ยังเรียนอยู่ ไม่ใช่จาก students ที่กรองตามแท็บแล้ว */
  const activeSummaries = useMemo(() => summarizeAll(activeStudents, allWorks, settings), [activeStudents, allWorks, settings]);
  const activeGroups = useMemo(() => summarizeGroups(activeSummaries), [activeSummaries]);
  const zoneGroup = activeGroups.find((g) => g.code === group) ?? activeGroups.find((g) => g.code === ownGroup) ?? activeGroups[0];
  const zoneGroupCodes = useMemo(() => sortGroupCodes(activeGroups.map((g) => g.code), activeStudents), [activeGroups, activeStudents]);
  /* คนรอประเมินต่อกลุ่ม — เลขต่อท้ายในตัวเลือกกลุ่ม (ตัวนับเดียวกับเลขแดงในแถบซ้าย) */
  const pendingByGroup = useMemo(() => {
    const groupOf = new Map(activeStudents.map((st) => [st.id, st.group]));
    return pendingPeopleByGroup(everyCheckIn, (id) => groupOf.get(id));
  }, [everyCheckIn, activeStudents]);

  // แถวที่แสดงในตาราง: พิมพ์ค้นหา = มองข้ามกลุ่ม หาทั้งรุ่น · ไม่พิมพ์ = เฉพาะกลุ่มที่เลือก
  // หน้าแรกค้นในรุ่นเดียวกับกลุ่มที่ดูอยู่ · หน้ารุ่นที่จบแล้วค้นในรุ่นที่เลือก (summaries)
  const shownStudents = useMemo(() => {
    const q = query.trim().toLowerCase();
    const base = alumniPage ? selected : zoneGroup;
    if (!q) return base?.students ?? [];
    const pool = alumniPage
      ? summaries
      : activeSummaries.filter((s) => !base?.students[0] || cohortOf(s.student) === cohortOf(base.students[0].student));
    return pool.filter((s) => `${s.student.name} ${s.student.nameEn ?? ''} ${s.student.code}`.toLowerCase().includes(q));
  }, [query, selected, summaries, alumniPage, zoneGroup, activeSummaries]);

  // รุ่นที่จบแล้วทั้งหมดในระบบ เรียงใหม่→เก่า ใช้ทำปุ่มเลือกรุ่น
  const alumniCohorts = useMemo(
    () => [...new Set(allStudents.filter((s) => isAlumni(s)).map((s) => cohortOf(s)))].sort((a, b) => b - a),
    [allStudents],
  );


  /* ชื่อที่ปรึกษาต่อกลุ่ม — อ่านจาก advisorIds ของนักศึกษาในกลุ่มนั้น */
  const teachersAll = useLiveQuery(() => db.teachers.toArray(), [], EMPTY_TEACHERS) ?? EMPTY_TEACHERS;
  const advisorsOf = useMemo(() => {
    const byId = new Map(teachersAll.map((tc) => [tc.id, personName(tc)]));
    return (code: string) => {
      const ids = allStudents.find((st) => st.group === code)?.advisorIds ?? [];
      return [...new Set(ids)].map((id) => t(byId.get(id) ?? '')).filter(Boolean).join(' / ');
    };
  }, [teachersAll, allStudents]);

  const isAlumniView = yearView === 'alumni';
  const alumni = useMemo(() => alumniOverview(summaries, works), [summaries, works]);
  const activeByKind = useMemo(() => countByKind(works.filter(isActiveWork)), [works]);

  /* สรุปวันนี้ (โซนกลุ่ม) — นับเฉพาะกลุ่มที่โซนซ้ายแสดงอยู่เสมอ · ไม่มีกลุ่มให้แสดง = สรุปทั้งชั้นปีแทน
     เรื่องระดับชั้นปี (กลุ่มที่ต้องตามเยอะ · งานค้างกองที่ step ไหน) อยู่กล่อง "ต้องดูในชั้นปี" ในโซนขวา (yearToday) */
  const groupScope = !!zoneGroup;
  const session = useApp((st) => st.session);
  const me = useTeacher(session?.teacherId);
  /* อาจารย์ดูแลได้หลายกลุ่ม — หน้าแรกรวมทุกกลุ่มที่ดูแล (กล่องวันนี้รวม + กลุ่มเรียงต่อกัน)
     เปิดดูกลุ่มที่ไม่ได้ดูแล (อาจารย์เวร) = กลุ่มนั้นกลุ่มเดียว · อ่านที่ปรึกษาจาก groups แบบเดียวกับแถบซ้าย */
  const groupsAll = useGroups();
  const myGroupCodes = useMemo(
    () => (session?.teacherId ? groupsAll.filter((g) => currentAdvisorIds(g).includes(session.teacherId!)).map((g) => g.code) : []),
    [groupsAll, session?.teacherId],
  );
  const homeCodes = useMemo(() => {
    if (!zoneGroup) return [];
    const mine = activeGroups.filter((g) => myGroupCodes.includes(g.code)).map((g) => g.code);
    return mine.length > 1 && mine.includes(zoneGroup.code) ? sortGroupCodes(mine, activeStudents) : [zoneGroup.code];
  }, [zoneGroup, activeGroups, myGroupCodes, activeStudents]);
  const multi = homeCodes.length > 1;
  const homeGroups = homeCodes.map((c) => activeGroups.find((g) => g.code === c)).filter((g): g is NonNullable<typeof g> => !!g);
  const riskInput = useMemo(() => riskAll.map((r) => ({ studentId: r.student.id, risk: r.risk, reason: r.reason })), [riskAll]);
  const today = useMemo(() => todaySummary({
    students: zoneGroup ? activeStudents.filter((s) => homeCodes.includes(s.group)) : students,
    works: allWorks,
    checkins: everyCheckIn,
    settings,
    risk: riskInput,
    groups: zoneGroup ? undefined : groups,
    updates: everyUpdate,
  }), [zoneGroup, homeCodes, activeStudents, students, allWorks, everyCheckIn, settings, riskInput, groups, everyUpdate]);
  /* มือถือ (B3): นับเฉพาะกลุ่มที่เลือกอยู่ — ชุดเดียวกับหน้าประเมิน (ประเมินทีละกลุ่ม)
     กลุ่มอื่นที่ดูแลขึ้นเป็นชิปเลขแดงแทน · เดิมนับรวมทุกกลุ่มที่ดูแล หน้าแรกจึงบอก 5 คน แต่หน้าประเมินมีแค่ 3 */
  /* จอกว้างใช้ชุดเดียวกัน (หน้าแรกแบบฟีด) — นับเฉพาะกลุ่มที่ดูอยู่เหมือนมือถือ */
  const phoneToday = useMemo(() => (zoneGroup ? todaySummary({
    students: activeStudents.filter((s) => s.group === zoneGroup.code),
    works: allWorks,
    checkins: everyCheckIn,
    settings,
    risk: riskInput,
    updates: everyUpdate,
  }) : null), [zoneGroup, activeStudents, allWorks, everyCheckIn, settings, riskInput, everyUpdate]);
  /* ทั้งชั้นปีตามแท็บปีในโซนขวา — ใช้แค่บรรทัดระดับชั้นปี */
  const yearToday = useMemo(() => todaySummary({
    students, works: allWorks, checkins: everyCheckIn, settings, risk: riskInput, groups,
  }), [students, allWorks, everyCheckIn, settings, riskInput, groups]);
  const groupName = (code: string, year: number) => (yearView === 'all' ? `${groupShort(code)} ${t('ปี {n}', { n: year })}` : groupShort(code));
  /** บรรทัดระดับชั้นปี — คนต้องตามรวม + กลุ่มที่ต้องตามเยอะสุด (isFollowUpGroup) · งานค้างกองที่ step ไหน */
  const yearLevelLines = (sum: typeof today): TodayLine[] => {
    const out: TodayLine[] = [];
    if (sum.followUp > 0) {
      const top = sum.followUpGroups;
      out.push({
        key: 'follow', tone: 'warn', icon: 'warn',
        text: (
          <>
            {t('ต้องตาม')} <b>{t('{n} คน', { n: sum.followUp })}</b>
            {top.length > 0 && (
              <>
                {' · '}{t('เยอะสุด')}{' '}
                {top.slice(0, 3).map((g, i) => (
                  <Fragment key={g.code}>{i > 0 && ' · '}<b>{groupName(g.code, g.year)}</b> ({g.followUp})</Fragment>
                ))}
                {top.length > 3 && <span className="yearalert__more"> +{top.length - 3}</span>}
              </>
            )}
          </>
        ),
        go: top.length > 0
          ? { label: t('ดูกลุ่ม'), onClick: () => { scrollFlash(stripRef.current, 'center'); setGroup(top[0].code); setPeek(top[0].code); } }
          : undefined,
      });
    }
    if (sum.stale > 0 && sum.staleTop) {
      const top = sum.staleTop;
      out.push({
        key: 'stale', tone: 'warn', icon: 'stale',
        text: <>{t('งานค้างเกิน {d} วัน', { d: settings.stale })} <b>{t('{n} ชิ้น', { n: sum.stale })}</b> · {t('ส่วนใหญ่ติด step {n}', { n: top.progression })}</>,
        go: { label: t('ดูในกราฟ'), onClick: () => { setStepKind(kindOf(top) ?? 'CB'); setOpenStep(top.progression); scrollFlash(stepsRef.current, 'center'); } },
      });
    }
    return out;
  };
  const yearAlertLines = groupScope ? yearLevelLines(yearToday) : [];
  const todayLines: TodayLine[] = [];
  if (today.pendingPeople > 0) {
    todayLines.push({
      key: 'eval', tone: 'do', icon: 'eval',
      text: <>{t('รอประเมิน')} <b>{t('{n} คน', { n: today.pendingPeople })}</b> · {today.oldestPendingDays > 0 ? t('เก่าสุด {d} วันก่อน', { d: today.oldestPendingDays }) : t('วันนี้')}</>,
      go: { label: t('ไปประเมิน'), onClick: () => navigate('/teacher/evaluate') },
    });
  }
  if (groupScope) {
    if (today.followUp > 0 || today.stale > 0) {
      todayLines.push({
        key: 'risk', tone: 'warn', icon: today.followUp > 0 ? 'warn' : 'stale',
        text: today.followUp > 0
          ? <>{t('ต้องตาม')} <b>{t('{n} คน', { n: today.followUp })}</b>{today.stale > 0 && <> · {t('งานค้างเกิน {d} วัน', { d: settings.stale })} {t('{n} ชิ้น', { n: today.stale })}</>}</>
          : <>{t('งานค้างเกิน {d} วัน', { d: settings.stale })} <b>{t('{n} ชิ้น', { n: today.stale })}</b></>,
        go: { label: t('ดูรายชื่อ'), onClick: () => goToStudents(zoneGroup!.code) },
      });
    }
    /* เคสที่นักศึกษาบอกว่าหยุดเพราะคนไข้ — สีเทา รู้ไว้ ไม่นับในต้องตาม/ค้าง (isWaitingForPatient) */
    if (today.waitingList.length > 0) {
      todayLines.push({
        key: 'wait', tone: 'muted', icon: 'wait',
        text: <>{t('รอคนไข้')} <b>{t('{n} เคส', { n: today.waitingList.length })}</b></>,
      });
    }
  } else {
    todayLines.push(...yearLevelLines(today));
  }
  /* ข้อมูลบนจอเก่าแล้ว = เตือนก่อนทุกบรรทัด — ไม่งั้นอาจารย์อ่าน "ไม่มีอะไรน่าห่วง" จากข้อมูลเมื่อวาน
     นับจากรอบที่ดึงครบทุกตารางจริงเท่านั้น (cloudSync.lastPullAt) · โหมดเดโมไม่มีเซิร์ฟเวอร์ จึงไม่เตือน */
  void minuteTick;
  const pulledAt = cloudEnabled ? lastPullAt() : Date.now();
  const staleHours = pulledAt === null ? Infinity : (Date.now() - pulledAt) / 3_600_000;
  if (staleHours >= 12) {
    todayLines.unshift({
      key: 'old', tone: 'warn', icon: 'sync',
      text: pulledAt === null
        ? <>{t('ยังซิงก์ข้อมูลไม่สำเร็จตั้งแต่เปิดแอป')} · {t('ตัวเลขอาจไม่ใช่ล่าสุด')}</>
        : <>{t('ข้อมูลล่าสุดเมื่อ')} <b>{staleHours >= 48 ? t('{n} วันก่อน', { n: Math.floor(staleHours / 24) }) : t('{n} ชม. ก่อน', { n: Math.floor(staleHours) })}</b> · {t('ตัวเลขอาจไม่ใช่ล่าสุด')}</>,
      go: {
        label: t('ซิงก์เลย'),
        onClick: () => {
          showToast({ message: t('กำลังดึงข้อมูลล่าสุด…'), tone: 'default' });
          void pullAll().then(() => {
            const ok = lastPullAt() !== null && Date.now() - (lastPullAt() as number) < 60_000;
            setMinuteTick((n) => n + 1);
            showToast(ok
              ? { message: t('ข้อมูลล่าสุดแล้ว'), tone: 'success' }
              : { message: t('ยังดึงข้อมูลไม่ครบ — ลองใหม่เมื่อเน็ตกลับมา'), tone: 'warning' });
          });
        },
      },
    });
  }
  /* งานของอาจารย์เองที่ยังไม่ถึงเซิร์ฟเวอร์ — เดิมไม่มีหน้าไหนบอก: คะแนนที่ถูกปฏิเสธ หรือค้างเพราะต่อไม่ติด
     หายจากสายตาไปเลย ทั้งที่นักศึกษายังไม่เห็น · ของที่กำลังส่งตามปกติ (ค้างแค่ชั่วอึดใจ) ไม่นับ
     นับเฉพาะ "เซิร์ฟเวอร์ปฏิเสธ" กับ "ค้างเพราะต่อไม่ได้/หมดเวลาเข้าสู่ระบบ" · อยู่บนสุดเสมอ */
  const stuck = syncProblemList.length + (link.link === 'ok' ? 0 : unsentCount);
  if (cloudEnabled && (stuck > 0 || link.link === 'auth')) {
    todayLines.unshift(link.link === 'auth'
      ? {
          key: 'auth', tone: 'warn', icon: 'offline',
          text: <>{t('ต้องเข้าสู่ระบบใหม่')}{unsentCount > 0 && <> · {t('งาน')} <b>{t('{n} รายการ', { n: unsentCount })}</b> {t('รอส่งอยู่ในเครื่องนี้')}</>}</>,
          go: { label: t('เข้าสู่ระบบ'), onClick: () => { void signOutToReLogin().then(() => navigate('/login')); } },
        }
      : {
          key: 'unsent', tone: 'warn', icon: 'offline',
          text: <>{t('งาน')} <b>{t('{n} รายการ', { n: stuck })}</b> {t('ยังไม่ถึงเซิร์ฟเวอร์')} · {t('คนอื่นยังไม่เห็น')}</>,
          go: { label: t('ดูรายการ'), onClick: () => navigate('/teacher/settings') },
        });
  }
  /* แอปรุ่นที่เปิดค้างอยู่เก่ากว่าที่ขึ้นเว็บแล้ว — เครื่องอาจารย์มักเปิดแท็บค้างทั้งวัน · ไม่บังคับโหลดใหม่เอง (อาจกำลังกรอกใบประเมินค้าง)
     อยู่ใต้เรื่องการส่งข้อมูล (เร่งน้อยกว่า) · ฝั่งนักศึกษาคือแถบสีฟ้าบนหน้าแรก (components/student/SyncBanner) */
  if (hasUpdate) {
    const line: TodayLine = {
      key: 'update', tone: 'do', icon: 'sync',
      text: <>{t('มีแอปรุ่นใหม่')} · {t('งานที่ค้างไม่หาย')}</>,
      go: { label: t('อัปเดตเลย'), onClick: () => window.location.reload() },
    };
    const at = todayLines.findIndex((l) => l.key !== 'unsent' && l.key !== 'auth');
    todayLines.splice(at === -1 ? todayLines.length : at, 0, line);
  }
  if (!today.needsAttention && !todayLines.some((l) => l.key === 'unsent' || l.key === 'auth' || l.key === 'update')) {
    todayLines.unshift({ key: 'calm', tone: 'good', icon: 'good', text: t('วันนี้ไม่มีอะไรน่าห่วง') });
  }
  if (today.doneThisWeek > 0 && todayLines.length < 3) {
    todayLines.push({ key: 'done', tone: 'good', icon: 'good', text: <>{t('สัปดาห์นี้จบเคส')} <b>{t('{n} ชิ้น', { n: today.doneThisWeek })}</b></> });
  }
  /* ยังไม่มีช่องทางแจ้งเตือนจริง (push/LINE รอ phase 2) — toast ต้องไม่โกหก
     ว่าส่งแล้ว ไม่งั้นอาจารย์เข้าใจผิดว่าเด็กได้รับ (ตระกูลเดียวกับปุ่มส่งรายงานปลอมที่ตัดไป) */
  const ping = (key: string, name: string) => {
    setPinged((p) => ({ ...p, [key]: true }));
    showToast({ message: t('จดไว้แล้วว่าจะเตือน {n} — ระบบแจ้งเตือนจริงยังไม่เปิดใช้ ต้องบอกปากเปล่าก่อนนะครับ', { n: name }), tone: 'warning' });
  };
  const openStudent = (st: { id: string; group: string }) => { setGroup(st.group); navigate(`/teacher/review?student=${st.id}`); };
  /* ปุ่ม "ประเมิน" ข้างชื่อ — เปิดหน้าประเมินที่คาบของคนนั้นเลย (เดิมพาไปหน้ารวมแล้วต้องไล่หาชื่อเอง) */
  const evaluateStudent = (st: { id: string; group: string }) => { setGroup(st.group); navigate(`/teacher/evaluate?student=${st.id}`); };

  /* รายคนใต้บรรทัด "รอประเมิน" / "ต้องตาม" — มาจาก pendingList / followUpList ตัวเดียวกับตัวเลขบนบรรทัด
     โชว์ไม่เกิน QUEUE_MAX คน ที่เหลือเป็นแถว "อีก N คน" */
  const QUEUE_MAX = 5;
  const studentById = new Map(allStudents.map((s) => [s.id, s]));
  const initialOf = (name: string) => (splitPersonName(name)[0].replace(/^(นศ|อ)\.\s*/, '').trim()[0] ?? '?');
  const moreRow = (n: number, onClick: () => void) => n > 0 && (
    <button className="todaykid todaykid--more" onClick={onClick}>{t('อีก {n} คน', { n })} ›</button>
  );
  const evalLine = todayLines.find((l) => l.key === 'eval');
  if (evalLine && today.pendingList.length) {
    evalLine.items = (
      <>
        {today.pendingList.slice(0, QUEUE_MAX).map((p) => {
          const st = studentById.get(p.studentId);
          if (!st) return null;
          const name = personName(st);
          return (
            <div key={p.studentId} className="todaykid">
              <span className="todaykid__av" aria-hidden>{initialOf(name)}</span>
              <div className="todaykid__who">
                <button className="todaykid__name" onClick={() => openStudent(st)}>{name}</button>
                <div className="todaykid__meta">
                  {(!groupScope || multi) && `${groupShort(st.group)} · `}
                  {/* กิจกรรมเช็คอินเก็บตามที่เขียนไว้ ไม่ผ่าน t() (ดู domain/checkin.ts) */}
                  {p.activities.length ? p.activities.join(' · ') : t('{n} คาบ', { n: p.count })}
                </div>
              </div>
              <span className="todaykid__age">{p.oldestDays > 0 ? t('{n} วันก่อน', { n: p.oldestDays }) : t('วันนี้')}</span>
              <button className="todaykid__btn" onClick={() => evaluateStudent(st)}>{t('ประเมิน')}</button>
            </div>
          );
        })}
        {moreRow(today.pendingList.length - QUEUE_MAX, () => navigate('/teacher/evaluate'))}
      </>
    );
  }
  const riskLine = todayLines.find((l) => l.key === 'risk');
  if (riskLine && today.followUpList.length) {
    riskLine.items = (
      <>
        {today.followUpList.slice(0, QUEUE_MAX).map((f) => {
          const st = studentById.get(f.studentId);
          if (!st) return null;
          const name = personName(st);
          const top = f.stale[0];
          const key = top?.workId ?? f.studentId;
          return (
            <div key={f.studentId} className="todaykid">
              <span className="todaykid__av todaykid__av--warn" aria-hidden>{initialOf(name)}</span>
              <div className="todaykid__who">
                <button className="todaykid__name" onClick={() => openStudent(st)}>{name}</button>
                <div className="todaykid__meta">
                  {multi && `${groupShort(st.group)} · `}
                  {f.stale.length
                    ? f.stale.slice(0, 2).map((w) => (
                      <span key={w.workId} className="stalepill">
                        <i style={{ background: workMeta(w).color }} />
                        {workLabel(w)} · step {w.progression}
                      </span>
                    ))
                    : f.reason}
                </div>
              </div>
              {top && <span className="staledays staledays--pill">{top.days}<small>{t('วัน')}</small></span>}
              <button
                className="textbtn textbtn--icon"
                style={{ color: pinged[key] ? 'var(--success-dark)' : undefined }}
                title={pinged[key] ? t('เตือนแล้ว') : t('เตือน')}
                aria-label={pinged[key] ? t('เตือนแล้ว') : t('เตือน')}
                onClick={() => ping(key, name)}
              >
                {pinged[key] ? <Check size={15} weight="bold" /> : <BellRinging size={15} />}
              </button>
            </div>
          );
        })}
        {moreRow(today.followUpList.length - QUEUE_MAX, () => goToStudents(zoneGroup!.code))}
      </>
    );
  }

  const waitLine = todayLines.find((l) => l.key === 'wait');
  if (waitLine) {
    waitLine.items = (
      <>
        {today.waitingList.slice(0, QUEUE_MAX).map((w) => {
          const st = studentById.get(w.studentId);
          if (!st) return null;
          const name = personName(st);
          return (
            <div key={w.workId} className="todaykid todaykid--muted">
              <span className="todaykid__av todaykid__av--muted" aria-hidden>{initialOf(name)}</span>
              <div className="todaykid__who">
                <button className="todaykid__name" onClick={() => openStudent(st)}>{name}</button>
                <div className="todaykid__meta">
                  {multi && `${groupShort(st.group)} · `}
                  <span className="stalepill"><i style={{ background: workMeta(w).color }} />{workLabel(w)}</span>
                  {' '}{waitReasonLabel(w.reason)}
                </div>
              </div>
              <span className="todaykid__age">{w.until ? t('นัด {d}', { d: thaiShort(w.until) }) : t('ยังไม่มีนัด')}</span>
            </div>
          );
        })}
        {moreRow(today.waitingList.length - QUEUE_MAX, () => goToStudents(zoneGroup!.code))}
      </>
    );
  }

  /* กราฟคงค้างกรองตามชนิดงาน — CD กับ Complicated APD ขั้นตอนชุดเดียวกัน กรองชิ้นก่อนแล้วส่ง WorkType ไปหาจำนวนขั้น */
  const stepBuckets = useMemo(
    () => bottleneckByStep(works.filter((w) => kindOf(w) === stepKind), settings, KINDS[stepKind].type),
    [works, settings, stepKind],
  );
  const maxStepBucket = Math.max(1, ...stepBuckets.map((b) => b.count));
  const busiest = [...stepBuckets].sort((a, b) => b.count - a.count)[0] ?? { progression: 0, count: 0, label: '' };
  const shownStep = openStep === null ? (busiest.count > 0 ? busiest.progression : -1) : openStep;

  /* ── ลิ้นชัก "ตัวเลขนี้มาจากไหน" — เก็บแค่ว่าเปิดตัวเลขไหน แล้วสร้างเนื้อหาใหม่ทุกเรนเดอร์ (ข้อมูล sync เข้ามาระหว่างเปิดก็ตามทัน)
     ทุกรายการมาจาก domain/ ชุดเดียวกับตัวเลขบนหน้า (test:invariants "ลิ้นชักที่มาของตัวเลข") ── */
  type TraceKey =
    | { kind: 'group'; code: string }
    | { kind: 'pct' | 'req'; studentId: string }
    | { kind: 'step'; work: WorkKind; step: number }
    | { kind: 'stale' };
  const [traceKey, setTraceKey] = useState<TraceKey | null>(null);
  const yearScopeLabel = yearView === 'all' ? t('ทั้งชั้นปี · รวมปี') : t('ทั้งชั้นปี · ปี {n}', { n: yearView });
  const stepText = (w: Workpiece) => (progression(w) < 0 ? t('ยังไม่เริ่ม') : `step ${progression(w)}/${maxProgression(w)}`);
  const reasonText: Record<NotCountedReason, string> = {
    off: t('ปิดสวิตช์นับเข้าเกณฑ์'),
    pending: t('รออาจารย์ตรวจรับว่าเข้าเกณฑ์'),
    type: t('ประเภทนี้ไม่เข้าเกณฑ์'),
  };
  const traceContent = ((): TraceContent | null => {
    if (!traceKey) return null;
    if (traceKey.kind === 'group') {
      const g = activeGroups.find((x) => x.code === traceKey.code) ?? groups.find((x) => x.code === traceKey.code);
      if (!g) return null;
      const list = [...g.students].sort((a, b) => a.percent - b.percent);
      return {
        eyebrow: t('กลุ่ม {g} · ปี {y}', { g: groupShort(g.code), y: g.year }),
        title: t('ความคืบหน้า {p}% มาจาก {n} คน', { p: g.percent, n: list.length }),
        body: (
          <>
            <div className="trace__rows">
              {list.map((x) => (
                <TraceRow
                  key={x.student.id}
                  color="var(--accent)"
                  main={personName(x.student)}
                  sub={x.student.code}
                  value={`${x.percent}%`}
                  onClick={() => setTraceKey({ kind: 'pct', studentId: x.student.id })}
                />
              ))}
            </div>
            <div className="trace__sum"><span>{t('เฉลี่ย {n} คน', { n: list.length })}</span><b>{g.percent}%</b></div>
          </>
        ),
        how: (
          <>
            <p>{t('เอา % ความคืบหน้าของแต่ละคน (แบบในตาราง) มาเฉลี่ย ทุกคนน้ำหนักเท่ากัน ไม่ว่าจะมีชิ้นงานกี่ชิ้น')}</p>
            <p>{t('กดชื่อเพื่อดูว่า % ของคนนั้นมาจากชิ้นงานไหน')}</p>
          </>
        ),
      };
    }
    if (traceKey.kind === 'pct' || traceKey.kind === 'req') {
      const st = studentById.get(traceKey.studentId);
      if (!st) return null;
      const mine = allWorks.filter((w) => w.studentId === st.id);
      const who = `${personName(st)} · ${st.code}`;
      if (traceKey.kind === 'pct') {
        const parts = percentParts(mine);
        return {
          eyebrow: `${who} · ${t('ความคืบหน้า')}`,
          title: t('{p}% มาจาก {n} ชิ้นงาน', { p: parts.average, n: parts.rows.length }),
          body: parts.rows.length ? (
            <>
              <div className="trace__rows">
                {parts.rows.map(({ workpiece: w, percent }) => (
                  <TraceRow
                    key={w.id}
                    color={workMeta(w).color}
                    main={tText(w.detail)}
                    sub={`${workLabel(w)} · ${stepText(w)}${isReturned(w) ? ` · ${t('คืนเคส')}` : ''}`}
                    value={`${percent}%`}
                    muted={isReturned(w)}
                  />
                ))}
              </div>
              <div className="trace__sum"><span>{t('เฉลี่ย {n} ชิ้น', { n: parts.rows.length })}</span><b>{parts.average}%</b></div>
            </>
          ) : <p className="trace__empty">{t('ยังไม่มีชิ้นงาน')}</p>,
          how: (
            <>
              <p>{t('แต่ละชิ้นคิดตามสูตรในชีตเดิม แล้วเฉลี่ยทุกชิ้นที่มี รวมชิ้นที่จบแล้วและที่คืนเคสแล้ว')}</p>
              <div className="trace__formula">{t('(ขั้นที่ถึง + 1) ÷ (ขั้นทั้งหมด + 1)')}</div>
              <ul>
                <li>{t('ชิ้นที่ยังไม่เริ่มนับเป็น 0%')}</li>
                <li>{t('ชิ้นที่อยู่ step 0 ได้มากกว่า 0% เพราะสูตรบวก 1')}</li>
              </ul>
            </>
          ),
        };
      }
      const s0 = activeSummaries.find((x) => x.student.id === st.id) ?? summaries.find((x) => x.student.id === st.id);
      const excluded = notCountedPieces(mine).filter((x) => !isReturned(x.workpiece));
      return {
        eyebrow: `${who} · ${t('เกณฑ์สะสม 2 ปี')}`,
        title: s0 ? t('{a} จาก {b} ช่อง', { a: s0.reqDone, b: s0.reqTotal }) : t('เกณฑ์สะสม 2 ปี'),
        body: (
          <>
            <RequirementSlots works={mine} settings={settings} />
            {excluded.length > 0 && (
              <div>
                <h4 className="trace__h4">{t('ชิ้นงานที่ไม่นับ · {n}', { n: excluded.length })}</h4>
                <div className="trace__rows">
                  {excluded.map(({ workpiece: w, reason }) => (
                    <TraceRow
                      key={w.id}
                      color={workMeta(w).color}
                      main={tText(w.detail)}
                      sub={`${workLabel(w)} · ${stepText(w)}`}
                      value={reasonText[reason]}
                      tone="warn"
                    />
                  ))}
                </div>
              </div>
            )}
          </>
        ),
        how: (
          <ul>
            <li>{t('นับเฉพาะชิ้นที่จบขั้นสุดท้ายแล้ว')}</li>
            <li>{settings.pairCountsAsOne ? t('CD/RPD คู่บน-ล่างนับเป็น 1 เคส เมื่อจบทั้งคู่') : t('CD/RPD นับต่อ arch')}</li>
            <li>{t('ทำเกินช่องไม่ล้นไปเติมช่องอื่น')}</li>
            <li>{t('Crown/Bridge ต้องเป็น Post-core อย่างน้อย {n} ชิ้น', { n: settings.req.postCoreMin })}</li>
            <li>{t('RPD นับ Co-Cr หรือ Simple APD · ต้องเป็น Co-Cr อย่างน้อย {n} ชิ้น', { n: settings.req.coCrMin })}</li>
            <li>{t('CD นับ CD หรือ Complicated APD รวมกัน')}</li>
            <li>{t('ไม่นับ: ปิดสวิตช์นับเข้าเกณฑ์ · เคสที่คืนแล้ว')}</li>
            <li>{t('เคสที่ไม่นับเกณฑ์สะสม ก็ไม่นับเกณฑ์รายปี')}</li>
          </ul>
        ),
      };
    }
    if (traceKey.kind === 'step') {
      const list = worksAtStep(works.filter((w) => kindOf(w) === traceKey.work), KINDS[traceKey.work].type, traceKey.step);
      return {
        eyebrow: `${yearScopeLabel} · ${KINDS[traceKey.work].label}`,
        title: t('{n} ชิ้นงานอยู่ที่ step {s}', { n: list.length, s: traceKey.step }),
        body: (
          <div className="trace__rows">
            {list.map((w) => {
              const st = studentById.get(w.studentId);
              return (
                <TraceRow
                  key={w.id}
                  color={typeMeta(w.type).color}
                  main={st ? `${personName(st)} · ${groupShort(st.group)}` : w.studentId}
                  sub={tText(w.detail)}
                  value={t('{n} วัน', { n: daysSinceUpdate(w) })}
                  tone={isStale(w, settings) ? 'warn' : undefined}
                  onClick={st ? () => openStudent(st) : undefined}
                />
              );
            })}
          </div>
        ),
        how: (
          <>
            <p>{t('ชิ้นงานที่ยังทำอยู่ แยกตาม step ล่าสุดที่บันทึก · ตัวเลขขวาคือจำนวนวันที่ไม่มีการบันทึกใหม่')}</p>
            <p>{t('ไม่นับ: ชิ้นที่จบแล้ว · เคสที่คืนแล้ว')}</p>
          </>
        ),
      };
    }
    return {
      eyebrow: yearScopeLabel,
      title: t('{n} ชิ้นงานไม่ขยับ {d} วันขึ้นไป', { n: stale.length, d: settings.stale }),
      body: (
        <div className="trace__rows">
          {stale.map((r) => (
            <TraceRow
              key={r.workpiece.id}
              color={typeMeta(r.workpiece.type).color}
              main={`${personName(r.student)} · ${groupShort(r.student.group)}`}
              sub={`${tText(r.workpiece.detail)} · ${stepText(r.workpiece)}`}
              value={t('{n} วัน', { n: r.days })}
              tone="warn"
              onClick={() => openStudent(r.student)}
            />
          ))}
        </div>
      ),
      how: (
        <>
          <p>{t('ชิ้นงานที่ยังทำอยู่ และไม่มีการบันทึก step ใหม่ {d} วันขึ้นไป (ตั้งได้ในหน้าตั้งค่า)', { d: settings.stale })}</p>
          <p>{t('ไม่นับ: ชิ้นที่จบแล้ว · เคสที่คืนแล้ว')}</p>
        </>
      ),
    };
  })();

  /* หน้าแรกเน้นกลุ่มที่ดูแล: กลุ่มเดียว = ตารางครบทุกคน · หลายกลุ่ม = กลุ่มละ 4 คนที่ช้าสุด + ปุ่มดูครบ
     พิมพ์ค้นหา = ผลค้นหาทั้งรุ่น */
  const HOME_TABLE_ROWS = 4;
  const slowestFirst = <T extends { percent: number }>(list: T[]) => [...list].sort((a, b) => a.percent - b.percent);
  const riskById = useMemo(() => new Map(riskAll.map((r) => [r.student.id, r])), [riskAll]);
  const allWorksById = useMemo(() => new Map(allWorks.map((w) => [w.id, w])), [allWorks]);
  const homeStudentCount = homeGroups.reduce((n, g) => n + g.students.length, 0);
  /* จบเคสปีนี้ — ตัวเดียวกับการ์ดในหน้าสรุปกลุ่ม (riskRows.completedThisYear) */
  const homeDoneThisYear = homeGroups.reduce((n, g) => n + g.students.reduce((m, st) => m + (riskById.get(st.student.id)?.completedThisYear ?? 0), 0), 0);
  const followIn = (code: string) => today.followUpList.filter((f) => studentById.get(f.studentId)?.group === code).length;
  const pendingIn = (code: string) => today.pendingList.filter((p) => studentById.get(p.studentId)?.group === code).length;
  /* ทั้งชั้นปีเหลือแถบเดียวใต้โซนกลุ่ม · กางดูได้ (ของเดิมอยู่ครบ) · จำว่ากางไว้ในเครื่อง */
  const [yearOpen, setYearOpenState] = useState(() => {
    try { return localStorage.getItem('pt-home-year') === 'open'; } catch { return false; }
  });
  const setYearOpen = (v: boolean) => {
    setYearOpenState(v);
    try { localStorage.setItem('pt-home-year', v ? 'open' : 'closed'); } catch { /* โหมดส่วนตัว */ }
  };

  /** ตารางนักศึกษา — ใช้ทั้งโซนกลุ่มบนหน้าแรกและหน้ารุ่นที่จบแล้ว
   *  now = คอลัมน์ "กำลังทำ" (เคสที่แตะล่าสุดจาก riskRows.pieces — ชุดเดียวกับการ์ดในสรุปกลุ่ม) */
  const renderStudentTable = (rows = shownStudents, now = false) => (
    <table className="tbl">
      <thead>
        <tr>
          <th>{t('นักศึกษา')}</th>
          {now && <th>{t('กำลังทำ')}</th>}
          {!isAlumniView && <th style={{ width: 130 }}>{t('ความคืบหน้า')}</th>}
          {/* 76px ทำหัวไทยตัดคำห้อยสองบรรทัด */}
          <th style={{ width: 94, whiteSpace: 'nowrap' }}>{t('เกณฑ์สะสม 2 ปี')}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((s) => {
          const [fn, ln] = splitPersonName(personName(s.student));
          return (
            <tr key={s.student.id}>
              <td>
                {/* ชื่อบรรทัดบน นามสกุลล่าง + กดแล้วไปหน้าตรวจงานรายคน */}
                <button
                  onClick={() => openStudent(s.student)}
                  title={t('ดูงานรายคน + คอมเมนต์')}
                  className="cellbtn"
                  style={{ background: 'none', border: 'none', textAlign: 'left', cursor: 'pointer' }}
                >
                  <div style={{ font: '600 12px/1.35 var(--font-body)', color: 'var(--accent)', textDecoration: 'underline', textUnderlineOffset: 3 }}>
                    {fn}
                    {ln && <div style={{ fontWeight: 500 }}>{ln}</div>}
                  </div>
                </button>
                <div className="mono" style={{ font: '400 9.5px var(--font-mono)', color: 'var(--text-faint)' }}>
                  {s.student.code}
                  {/* งานค้างเหลือจุดแดงท้ายรหัส · ตัดคอลัมน์ "ชิ้นงาน" กับ "ค้าง" */}
                  {!isAlumniView && s.stale > 0 && (
                    <span className="staledot" title={t('งานค้างเกิน {d} วัน {n} ชิ้น', { d: settings.stale, n: s.stale })} aria-label={t('งานค้างเกิน {d} วัน {n} ชิ้น', { d: settings.stale, n: s.stale })} />
                  )}
                  {/* ผลค้นหามาจากหลายกลุ่ม — ต้องบอกว่าใครอยู่กลุ่มไหน ไม่งั้นกดต่อไม่ถูก */}
                  {query && ` · ${groupShort(s.student.group)}`}
                </div>
              </td>
              {now && (() => {
                const pc = riskById.get(s.student.id)?.pieces[0];
                const w = pc ? allWorksById.get(pc.id) : undefined;
                return (
                  <td className="nowcell">
                    {pc ? (
                      <>
                        <span className="stalepill"><i style={{ background: workMeta(pc).color }} />{workLabel(pc)}</span>
                        <span className="nowcell__step">{t('ขั้น {n}', { n: pc.progression })} · {pc.name}</span>
                        <div className="nowcell__age">
                          {w && isWaitingForPatient(w)
                            ? <><PauseCircle size={12} weight="fill" /> {t('รอคนไข้')}</>
                            : pc.days === 0 ? t('อัปเดตวันนี้') : t('อัปเดต {n} วันก่อน', { n: pc.days })}
                        </div>
                      </>
                    ) : <span className="nowcell__age">{t('ไม่มีเคสในมือ')}</span>}
                  </td>
                );
              })()}
              {!isAlumniView && (
                <td>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                    <span className="bar" style={{ height: 6 }}>
                      <i style={{ width: `${s.percent}%`, background: 'var(--accent)' }} />
                    </span>
                    <button className="tracenum mono" style={{ font: '600 10.5px var(--font-mono)', color: 'var(--text-muted)' }} onClick={() => setTraceKey({ kind: 'pct', studentId: s.student.id })} aria-label={t('ที่มาของ {p}%', { p: s.percent })}>{s.percent}%</button>
                  </div>
                </td>
              )}
              <td>
                {isAlumniView ? (
                  /* รุ่นเก่าดูแค่เกณฑ์สะสม — ตรงกับตัวนับ "ครบเกณฑ์สะสม" ด้านบน (alumniOverview) */
                  <button className="tracenum mono" style={{ color: s.reqDone >= s.reqTotal ? 'var(--success-dark)' : 'var(--warning-dark)', fontWeight: 600 }} onClick={() => setTraceKey({ kind: 'req', studentId: s.student.id })}>
                    {s.reqDone >= s.reqTotal ? `${t('ครบ')} ` : ''}{s.reqDone}/{s.reqTotal}
                  </button>
                ) : (
                  <button className="tracenum mono" style={{ color: s.allComplete ? 'var(--success-dark)' : 'var(--text-secondary)', fontWeight: s.allComplete ? 600 : 500 }} onClick={() => setTraceKey({ kind: 'req', studentId: s.student.id })}>
                    {s.reqDone}/{s.reqTotal}
                  </button>
                )}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );

  /* มือถือ: หน้าแรกแบบ B3 — งานประเมินขึ้นก่อน ส่วนสรุปทั้งชั้นปี/ตารางอยู่ในแท็บกลุ่มและเพิ่มเติม
     จอใหญ่ใช้หน้าเดิมทั้งหมด · ตัวเลขมาจาก today ตัวเดียวกัน */
  if (phone && !alumniPage && phoneToday && zoneGroup) {
    const cur = zoneGroup.code;
    const studentName = (id: string) => personName(activeStudents.find((st) => st.id === id), '');
    const groupLabel = (code: string) => `${groupShort(code)} · ${t('ปี {n}', { n: activeGroups.find((g) => g.code === code)?.year ?? '' })}`;
    const otherPending = myGroupCodes
      .filter((code) => code !== cur && (pendingByGroup.get(code) ?? 0) > 0)
      .map((code) => ({ code, n: pendingByGroup.get(code)! }));
    const groupOfStudent = (id: string) => activeStudents.find((st) => st.id === id)?.group;
    return (
      <TeacherShell active="overview">
        <PhoneHome
          name={me ? personName(me) : ''}
          groupCodes={zoneGroupCodes}
          groupLabel={groupLabel}
          current={cur}
          onPickGroup={(code) => { setGroup(code); setQuery(''); }}
          otherPending={otherPending}
          summary={phoneToday}
          studentName={studentName}
          onSearch={openTeacherSearch}
          onStart={() => { setGroup(cur); navigate('/teacher/evaluate'); }}
          onOpenEval={(id) => { const g = groupOfStudent(id); if (g) setGroup(g); navigate(`/teacher/evaluate?student=${id}`); }}
          onOpenStudent={(id) => { const g = groupOfStudent(id); if (g) openStudent({ id, group: g }); }}
          onOpenRevise={(checkinId, id) => { const g = groupOfStudent(id); if (g) setGroup(g); navigate(`/teacher/evaluate?revise=${checkinId}`); }}
        />
      </TeacherShell>
    );
  }

  /* จอกว้าง: หน้าแรกแบบฟีด (IG) — กลุ่มที่ดูอยู่กลุ่มเดียว ตัวเลขชุดเดียวกับมือถือ
     หน้า "รุ่นที่จบแล้ว" ยังใช้หน้าเดิม */
  if (!phone && !alumniPage && phoneToday && zoneGroup) {
    const cur = zoneGroup.code;
    const byId = new Map(activeStudents.map((st) => [st.id, st]));
    const patientsById = new Map(everyPatient.map((pt) => [pt.id, pt]));
    const groupOfStudent = (id: string) => byId.get(id)?.group;
    const latestPending = new Map<string, (typeof everyCheckIn)[number]>();
    everyCheckIn.forEach((c) => {
      if (c.status !== 'pending') return;
      const prev = latestPending.get(c.studentId);
      if (!prev || c.date > prev.date) latestPending.set(c.studentId, c);
    });
    const members = zoneGroup.students;
    const target = members.length * settings.req.perYear;
    const doneYear = members.reduce((m, st) => m + (riskById.get(st.student.id)?.completedThisYear ?? 0), 0);
    return (
      <TeacherShell active="overview">
        <WideHome
          name={me ? personName(me) : ''}
          teacherId={session?.teacherId}
          group={cur}
          groupLine={`${t('กลุ่ม {g}', { g: groupShort(cur) })} · ${t('ปี {n}', { n: zoneGroup.year })}`}
          summary={phoneToday}
          members={members}
          doneThisYear={doneYear}
          doneTarget={target}
          percent={zoneGroup.percent}
          checkinOf={(id) => latestPending.get(id)}
          patientText={(c) => {
            if (c.noPatient) return t('ไม่มีผู้ป่วย');
            const pt = c.patientId ? patientsById.get(c.patientId) : undefined;
            if (!pt) return null;
            const lb = patientLabel(pt, evalIdLevel, namesOn);
            const hn = lb.hn && /\d/.test(lb.hn) ? ` (HN ${lb.hn})` : '';
            return `${t('ผู้ป่วย')} ${t(lb.name)}${hn}`;
          }}
          studentName={(id) => personName(byId.get(id), '')}
          studentCode={(id) => byId.get(id)?.code ?? ''}
          onStart={() => { setGroup(cur); navigate('/teacher/evaluate'); }}
          onOpenEval={(id) => { const g = groupOfStudent(id); if (g) setGroup(g); navigate(`/teacher/evaluate?student=${id}`); }}
          onOpenStudent={(id) => { const g = groupOfStudent(id); if (g) openStudent({ id, group: g }); }}
          onOpenRevise={(checkinId, id) => { const g = groupOfStudent(id); if (g) setGroup(g); navigate(`/teacher/evaluate?revise=${checkinId}`); }}
          onOpenGroup={() => { setGroup(cur); navigate('/teacher/group'); }}
        />
      </TeacherShell>
    );
  }

  return (
    <TeacherShell active={alumniPage ? 'alumni' : 'overview'}>
      <main className="main">
        {isAlumniView ? (
          <ScopeHead
            scope="year"
            icon={Archive}
            title={t('รุ่นที่จบแล้ว')}
            /* บรรทัดเตือนของรุ่นที่จบแล้ว กันเข้าใจผิดว่าเป็นรุ่นที่ยังเรียนอยู่ */
            sub={t('ดูได้อย่างเดียว แก้ไขไม่ได้ · {a} คน · {b} กลุ่ม', { a: students.length, b: groups.length })}
            right={!alumniLoading && alumniCohorts.length > 0 && (
              <div className="seg seg--sm seg--tight" aria-label={t('เลือกรุ่น')}>
                {alumniCohorts.map((c) => (
                  <button key={c} data-on={(cohortPick ?? alumniCohorts[0]) === c} onClick={() => setCohortPick(c)}>{cohortLabel(c)}</button>
                ))}
              </div>
            )}
          />
        ) : (
          /* หน้าแรกเหลือชื่อหน้า — แท็บชั้นปีอยู่หัวโซน "ทั้งชั้นปี" เพราะมันคุมแค่ของในโซนนั้น */
          <ScopeHead scope="setup" icon={House} title={t('หน้าแรก')} />
        )}

        {yearView === 'alumni' && alumniLoading && (
          <div className="panel" style={{ display: 'grid', gap: 8, placeItems: 'center', padding: 26 }}>
            <div className="skel" style={{ width: 190, height: 13, borderRadius: 7 }} />
            <div className="skel" style={{ width: 250, height: 10, borderRadius: 5 }} />
            <span style={{ font: '500 11.5px var(--font-body)', color: 'var(--text-muted)', marginTop: 4 }}>
              {t('กำลังเปิดข้อมูลรุ่นที่จบแล้ว…')}
            </span>
            <span style={{ font: '400 10.5px var(--font-body)', color: 'var(--text-faint)' }}>
              {t('เปิดครั้งแรกครั้งเดียว ครั้งต่อไปเข้าได้ทันที')}
            </span>
          </div>
        )}

        {isAlumniView && phone ? (
          /* มือถือ: ตัวเลขสามตัวไม่มีกรอบ + รายชื่อการ์ดเดียว — หน้าตาเดียวกับสรุปกลุ่ม · ตัวเลขชุดเดียวกับจอใหญ่ (alumniOverview) */
          <>
            <div className="tpg__stats">
              <div><b>{alumni.students}</b><span>{t('นักศึกษา · {n} กลุ่ม', { n: groups.length })}</span></div>
              <div><b>{alumni.reqComplete}<small> / {alumni.students}</small></b><span>{t('ครบเกณฑ์สะสม')}</span></div>
              <div data-tone={alumni.unfinished ? 'warn' : undefined}><b>{alumni.unfinished}</b><span>{t('ชิ้นงานที่ไม่จบ')}</span></div>
            </div>
            <div className="tpg__find" ref={studentsRef}>
              <select value={selected?.code ?? ''} onChange={(e) => { setGroup(e.target.value); setQuery(''); }} aria-label={t('เลือกกลุ่ม')}>
                {groups.map((g) => <option key={g.code} value={g.code}>{groupShort(g.code)}</option>)}
              </select>
              <input type="search" value={query} placeholder={t('ค้นชื่อ/รหัส ทั้งรุ่น')} onChange={(e) => setQuery(e.target.value)} />
            </div>
            <div className="tpg__card">
              {shownStudents.map((s) => (
                <button key={s.student.id} className="tpg__row" onClick={() => openStudent(s.student)}>
                  <span className="tpg__who">
                    <b>{personName(s.student)}<span className="mono">{s.student.code}</span></b>
                    {query && <small>{groupShort(s.student.group)}</small>}
                  </span>
                  <span className="tpg__num" data-tone={s.reqDone >= s.reqTotal ? 'ok' : undefined}>{s.reqDone}/{s.reqTotal}</span>
                </button>
              ))}
            </div>
          </>
        ) : isAlumniView ? (
          <>
            {/* รุ่นที่จบแล้ว: ตัวเลขที่มีความหมายกับรุ่นเก่า
                เดิมใช้ชุดของรุ่นที่ยังเรียน → กำลังทำ/ค้าง/รอประเมิน เป็น 0 ทั้งแถว */}
            <div className="kpis kpis--strip">
              <div className="kpi">
                <div className="kpi__value">{alumni.students}</div>
                <div className="kpi__label">{t('นักศึกษา · {n} กลุ่ม', { n: groups.length })}</div>
              </div>
              <div className="kpi">
                <div className="kpi__value" style={{ color: alumni.students && alumni.reqComplete === alumni.students ? 'var(--success)' : undefined }}>
                  {alumni.reqComplete}<span className="kpi__of"> / {alumni.students}</span>
                </div>
                <div className="kpi__label">{t('ครบเกณฑ์สะสม')}</div>
              </div>
              <div className="kpi">
                <div className="kpi__value">{alumni.done}<span className="kpi__of"> / {alumni.total}</span></div>
                <div className="kpi__label">{t('ชิ้นงานที่จบ')}</div>
              </div>
              <div className="kpi">
                <div className="kpi__value" style={{ color: alumni.unfinished ? 'var(--warning)' : undefined }}>{alumni.unfinished}</div>
                <div className="kpi__label">{t('ชิ้นงานที่ไม่จบ (ไม่นับคืนเคส)')}</div>
              </div>
            </div>
            <div className="panel" ref={studentsRef} style={{ scrollMarginTop: 16 }}>
              <div className="tblhead">
                <h3>{t('นักศึกษา')}</h3>
                <select
                  className="tblhead__group"
                  value={selected?.code ?? ''}
                  onChange={(e) => { setGroup(e.target.value); setQuery(''); }}
                  aria-label={t('เลือกกลุ่ม')}
                >
                  {groups.map((g) => (
                    <option key={g.code} value={g.code}>{groupShort(g.code)}</option>
                  ))}
                </select>
                <input
                  className="tblhead__search"
                  type="search"
                  value={query}
                  placeholder={t('ค้นชื่อ/รหัส ทั้งรุ่น')}
                  onChange={(e) => setQuery(e.target.value)}
                />
              </div>
              {query && <p className="sub">{t('ผลค้นหาทั้งรุ่น · {n} คน', { n: shownStudents.length })}</p>}
              {renderStudentTable()}
            </div>
          </>
        ) : (
          /* หน้าแรกเน้นกลุ่มที่ดูแล — โซนกลุ่มเต็มความกว้าง · ทั้งชั้นปีย่อเหลือแถบเดียวข้างล่าง (กางดูได้)
             อาจารย์ที่ดูแลหลายกลุ่ม: กล่องวันนี้รวมทุกกลุ่ม (มีป้ายกลุ่มต่อคน) + กลุ่มเรียงต่อกัน */
          <div className="homefocus">
            <section className="zone zone--group" aria-label={zoneGroup ? t('กลุ่ม {g}', { g: groupShort(zoneGroup.code) }) : t('กลุ่มที่ดูแล')}>
              <div className="zone__head">
                <span className="zone__ic" aria-hidden><Users size={18} weight="bold" /></span>
                <div className="zone__title">
                  <h2>
                    {multi
                      ? t('กลุ่มของฉัน · {n} กลุ่ม', { n: homeGroups.length })
                      : zoneGroup
                        ? (zoneGroup.code === ownGroup || myGroupCodes.includes(zoneGroup.code) ? t('กลุ่มของฉัน · {g}', { g: groupShort(zoneGroup.code) }) : t('กลุ่ม {g}', { g: groupShort(zoneGroup.code) }))
                        : t('กลุ่มที่ดูแล')}
                  </h2>
                  {multi ? (
                    <small>{t('ปี {y} · {g} · {n} คน', { y: homeGroups[0].year, g: homeGroups.map((g) => groupShort(g.code)).join(' + '), n: homeStudentCount })}</small>
                  ) : zoneGroup && (
                    <small>
                      {t('ปี {y} · {n} คน · ความคืบหน้า', { y: zoneGroup.year, n: zoneGroup.students.length })}{' '}
                      <button className="tracenum" onClick={() => setTraceKey({ kind: 'group', code: zoneGroup.code })}>{zoneGroup.percent}%</button>
                      {advisorsOf(zoneGroup.code) && ` · ${advisorsOf(zoneGroup.code)}`}
                    </small>
                  )}
                  <DataAge />
                </div>
                {/* ตัวเดียวกับตัวเลือกกลุ่มในแถบซ้าย (teacherGroup) — เลือกกลุ่มที่ไม่ได้ดูแล = ดูกลุ่มนั้นกลุ่มเดียว */}
                <select
                  className="zone__select"
                  value={zoneGroup?.code ?? ''}
                  onChange={(e) => { setGroup(e.target.value); setQuery(''); }}
                  aria-label={t('เลือกกลุ่มที่ดู')}
                >
                  {zoneGroupCodes.map((code) => (
                    <option key={code} value={code}>
                      {groupShort(code)} · {t('ปี {n}', { n: activeGroups.find((g) => g.code === code)?.year ?? '' })}
                      {code !== zoneGroup?.code && pendingByGroup.get(code) ? ` · ${t('รอประเมิน {n}', { n: pendingByGroup.get(code)! })}` : ''}
                    </option>
                  ))}
                </select>
              </div>

              {/* นักศึกษาขอผูกบัญชี (0023) — ไม่มีคำขอ = ไม่แสดง · อยู่หน้าแรกเพราะอาจารย์ที่ปรึกษาเปิดหน้านี้ก่อนเสมอ */}
              <LinkRequestsPanel />

              {/* ตัวเลข 3 ช่องของกลุ่มที่ดูแล — ตัวเดียวกับกล่องวันนี้ (todaySummary) และการ์ดในหน้าสรุปกลุ่ม */}
              {homeGroups.length > 0 && (
                <div className="kpis kpis--strip homekpis">
                  <div className="kpi">
                    <div className="kpi__value" style={{ color: today.followUp ? 'var(--danger)' : 'var(--success)' }}>
                      {today.followUp}<span className="kpi__of"> / {t('{n} คน', { n: homeStudentCount })}</span>
                    </div>
                    <div className="kpi__label">{t('ต้องตาม')}{today.waitingList.length > 0 && ` · ${t('รอคนไข้ {n} เคส', { n: today.waitingList.length })}`}</div>
                  </div>
                  <div className="kpi">
                    <div className="kpi__value" style={{ color: today.pendingPeople ? 'var(--warning)' : 'var(--success-dark)' }}>
                      {today.pendingPeople}<span className="kpi__of"> {t('คน')}</span>
                    </div>
                    <div className="kpi__label">
                      {t('รอประเมิน')}
                      {today.pendingPeople > 0 && <> · <button className="kpi__link" onClick={() => navigate('/teacher/evaluate')}>{t('ไปประเมิน')} ›</button></>}
                    </div>
                  </div>
                  <div className="kpi">
                    <div className="kpi__value" style={{ color: homeDoneThisYear >= homeStudentCount * settings.req.perYear ? 'var(--success)' : undefined }}>
                      {homeDoneThisYear}<span className="kpi__of"> / {t('เป้า {n} ชิ้น', { n: homeStudentCount * settings.req.perYear })}</span>
                    </div>
                    <div className="kpi__label">{t('จบเคสปีนี้ · เกณฑ์รายปี คนละ {n} ชิ้น', { n: settings.req.perYear })}</div>
                  </div>
                </div>
              )}

              <div className="homefocus__grid">
                <TodayCard
                  name={me ? personName(me) : ''}
                  summary={today}
                  /* ยังไม่มีรายชื่อในเครื่อง (เครื่องใหม่กำลังซิงก์) = ยังไม่รู้ ห้ามขึ้น "ไม่มีอะไรน่าห่วง" */
                  lines={activeStudents.length ? todayLines.slice(0, 4) : []}
                />

                <div className="homefocus__right" ref={studentsRef} style={{ scrollMarginTop: 16 }}>
                  {(query || !multi) ? (
                    <div className="panel">
                      <div className="tblhead">
                        <h3>{zoneGroup && !query ? t('นักศึกษาใน {g}', { g: groupShort(zoneGroup.code) }) : t('นักศึกษา')}</h3>
                        {!query && zoneGroup && <span className="tblhead__hint">{t('ครบ {n} คน · เรียงจากช้าสุด', { n: zoneGroup.students.length })}</span>}
                        <input
                          className="tblhead__search"
                          type="search"
                          value={query}
                          placeholder={t('ค้นชื่อ/รหัส ทั้งรุ่น')}
                          onChange={(e) => setQuery(e.target.value)}
                        />
                      </div>
                      {query && <p className="sub">{t('ผลค้นหาทั้งรุ่น · {n} คน', { n: shownStudents.length })}</p>}
                      {renderStudentTable(query ? shownStudents : slowestFirst(shownStudents), !query)}
                    </div>
                  ) : (
                    <>
                      <input
                        className="tblhead__search homefocus__search"
                        type="search"
                        value={query}
                        placeholder={t('ค้นชื่อ/รหัส ทั้งรุ่น')}
                        onChange={(e) => setQuery(e.target.value)}
                      />
                      {homeGroups.map((g) => (
                        <section key={g.code} className="panel homegsec" aria-label={t('กลุ่ม {g}', { g: groupShort(g.code) })}>
                          <div className="homegsec__head">
                            <b>{groupShort(g.code)}</b>
                            <small>{[advisorsOf(g.code), t('{n} คน', { n: g.students.length })].filter(Boolean).join(' · ')}</small>
                            <span className="homegsec__mini">
                              <span>{t('ต้องตาม')} <em className={followIn(g.code) ? 'is-warn' : undefined}>{followIn(g.code)}/{g.students.length}</em></span>
                              {/* มีคนรอ = เลขแดง แตะแล้วไปประเมินกลุ่มนั้น · ไม่มี = เลข 0 ธรรมดา */}
                              {pendingIn(g.code) > 0 ? (
                                <button className="homegsec__due" onClick={() => { setGroup(g.code); navigate('/teacher/evaluate'); }}>
                                  {t('รอประเมิน')} <em>{pendingIn(g.code)}</em>
                                </button>
                              ) : (
                                <span>{t('รอประเมิน')} <em>0</em></span>
                              )}
                            </span>
                          </div>
                          {renderStudentTable(slowestFirst(g.students).slice(0, HOME_TABLE_ROWS), true)}
                          {g.students.length > HOME_TABLE_ROWS && (
                            <button className="homemore" onClick={() => { setGroup(g.code); navigate('/teacher/group'); }}>
                              {t('ดูครบ {n} คนในสรุปกลุ่ม {g}', { n: g.students.length, g: groupShort(g.code) })} ›
                            </button>
                          )}
                        </section>
                      ))}
                    </>
                  )}
                </div>
              </div>
            </section>

            {/* ทั้งชั้นปีบรรทัดเดียว — ตัวเลขชุดเดียวกับกล่อง "ต้องดูในชั้นปี" (yearToday) */}
            <div className="yearstrip">
              <span className="yearstrip__t"><SquaresFour size={16} weight="fill" /> {yearView === 'all' ? t('ทุกชั้นปี') : t('ทั้งชั้นปี {n}', { n: yearView })}</span>
              <span>{t('ต้องตาม')} <b>{t('{n} คน', { n: yearToday.followUp })}</b></span>
              {yearToday.followUpGroups.length > 0 && (
                <span>{t('กลุ่มที่ต้องดู')} <b>{yearToday.followUpGroups.slice(0, 3).map((g) => groupName(g.code, g.year)).join(' · ')}</b>{yearToday.followUpGroups.length > 3 && ` +${yearToday.followUpGroups.length - 3}`}</span>
              )}
              {yearToday.stale > 0 && (
                <span>{t('งานค้างเกิน {d} วัน', { d: settings.stale })} <b>{t('{n} ชิ้น', { n: yearToday.stale })}</b>{yearToday.staleTop && ` · ${t('ส่วนใหญ่ติด step {n}', { n: yearToday.staleTop.progression })}`}</span>
              )}
              <span className="yearstrip__gap" />
              <button className="yearstrip__btn" aria-expanded={yearOpen} onClick={() => setYearOpen(!yearOpen)}>
                {yearOpen ? <>{t('พับ')} <CaretUp size={13} weight="bold" /></> : <>{t('กางดู')} <CaretDown size={13} weight="bold" /></>}
              </button>
              <button className="yearstrip__link" onClick={() => navigate('/teacher/analytics')}>{t('วิเคราะห์รวม')} ›</button>
            </div>

            {yearOpen && (
            <section className="zone zone--year" aria-label={t('ทั้งชั้นปี')}>
              <div className="zone__head">
                <span className="zone__ic" aria-hidden><SquaresFour size={18} weight="fill" /></span>
                <div className="zone__title">
                  <h2>{t('ทั้งชั้นปี')}</h2>
                  <small>{t('{g} กลุ่ม · {n} คน', { g: groups.length, n: students.length })}</small>
                  <DataAge />
                </div>
                <YearSeg view={yearView} onChange={setYearView} />
              </div>

              {/* เรื่องระดับชั้นปีที่เคยอยู่ในกล่องวันนี้ (ตอนกด "ทั้งหมด") — ย้ายมาอยู่ในโซนของมัน */}
              {yearAlertLines.length > 0 && (
                <section className="panel yearalert" aria-label={t('ต้องดูในชั้นปี')}>
                  <h3>{t('ต้องดูในชั้นปี')}</h3>
                  <TodayLines lines={yearAlertLines} />
                </section>
              )}

              <div className="panel groupstrip" ref={stripRef}>
                {/* ช่องไม่มีกรอบ แถวละปี · ต่ำกว่า 55% เป็นช่องสีส้ม
                    กลุ่มที่อาจารย์ดูแลมีป้าย "กลุ่มคุณ" · กลุ่มที่เลือกดูอยู่มีกรอบบาง */}
                {(yearView === 'all' ? [5, 6] : [null]).map((yr) => {
                  const list = yr === null ? groups : groups.filter((g) => g.year === yr);
                  if (!list.length) return null;
                  return (
                    <div key={yr ?? 'one'} className={`grouprow${yr === null ? ' grouprow--single' : ''}`}>
                      {yr !== null && (
                        <div className="grouprow__label">
                          {t('ปี {n}', { n: yr })}
                          {list[0]?.students[0] && <small>{studentCohortLabel(list[0].students[0].student)}</small>}
                        </div>
                      )}
                      {list.map((g, gi) => {
                        const mine = g.code === ownGroup;
                        const advisors = advisorsOf(g.code);
                        const risk = groupRisk.get(g.code);
                        const follow = risk ? risk.high + risk.medium : 0;
                        const flagged = isFollowUpGroup(follow, g.students.length);
                        /* ตัวเลขอยู่ในกล่องเล็กตอนชี้เมาส์/จิ้ม · ช่องเหลือชื่อกลุ่ม + หลอด (% เคสในมือ)
                           กลุ่มที่ต้องตามตั้งแต่ ⅓ เป็นช่องแดงอิฐให้เห็นโดยไม่ต้องชี้ */
                        return (
                          /* ห่อด้วย div — ปุ่ม "ดูรายชื่อ" ในการ์ดต้องไม่อยู่ในปุ่มช่อง (ปุ่มซ้อนปุ่มใช้ไม่ได้) */
                          <div
                            key={g.code}
                            className={`groupcell groupcell--bar${flagged ? ' groupcell--follow' : ''}${mine ? ' groupcell--mine' : ''}${g.code === zoneGroup?.code ? ' groupcell--on' : ''}${peek === g.code ? ' groupcell--peek' : ''}`}
                            style={{ '--gi': gi, '--gr': yr === 6 ? 1 : 0 } as React.CSSProperties}
                          >
                            <button
                              className="groupcell__hit"
                              aria-pressed={g.code === zoneGroup?.code}
                              aria-label={`${groupShort(g.code)} · ${t('ต้องตาม {n}', { n: follow })} · ${t('เคสในมือไปได้เฉลี่ย {n}%', { n: g.percent })}`}
                              onClick={() => { setGroup(g.code); setPeek(g.code); }}
                            >
                              {mine && <span className="groupcell__mine">{t('กลุ่มคุณ')}</span>}
                              <span className="groupcell__code">{groupShort(g.code)}</span>
                              {/* ช่องสูงเผื่อหลอดตอนขยายไว้แล้ว — ชี้เมาส์แล้วแถว/การ์ดไม่ยืดหด */}
                              <span className="groupcell__slot" aria-hidden>
                                <span className="groupcell__bar"><i style={{ width: `${Math.max(0, Math.min(100, g.percent))}%` }} /><em>{g.percent}%</em></span>
                              </span>
                            </button>
                            <span className="groupcell__tip" role="tooltip">
                              <b>{groupShort(g.code)}</b>
                              {t('{n} คน', { n: g.students.length })}
                              {risk && risk.levels.length > 0 && (
                                <>
                                  <span className="groupcell__ppl">
                                    {risk.levels.map((lv, i) => <i key={i} data-risk={lv} style={{ '--k': i } as React.CSSProperties} />)}
                                  </span>
                                  <small>
                                    {t('ทัน {a}/{b}', { a: risk.ok, b: risk.levels.length })}
                                    {/* สองสี: แดง = ต้องตาม (เสี่ยงสูง + จับตา) */}
                                    {risk.high + risk.medium > 0 && ` · ${t('ต้องตาม {n}', { n: risk.high + risk.medium })}`}
                                  </small>
                                </>
                              )}
                              <small>{t('เคสในมือไปได้เฉลี่ย {n}%', { n: g.percent })}</small>
                              {advisors && <small>{advisors}</small>}
                              {/* จิ้ม/กดแล้วเท่านั้น (ชี้เมาส์เฉยๆ การ์ดดูอย่างเดียว) — พาไปตารางนักศึกษาของกลุ่มนี้ในโซนซ้าย */}
                              {peek === g.code && (
                                <>
                                  <button className="groupcell__go" onClick={() => goToStudents(g.code)}>{t('ดูรายชื่อ')} ›</button>
                                  <button className="groupcell__go" onClick={() => setTraceKey({ kind: 'group', code: g.code })}>{t('ที่มาของ {p}%', { p: g.percent })} ›</button>
                                </>
                              )}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  );
                })}
              </div>

              {/* วงงานที่กำลังทำ · เลขจบเคสสะสมเป็นบรรทัดเล็กใต้วง */}
              <section className="panel donutpanel" aria-label={t('งานที่กำลังทำ')}>
                <TypeDonut
                  items={activeByKind}
                  foot={t('จบแล้วปี {y} · {a} จาก {b} ชิ้น', { y: yearly.year, a: yearly.piecesDone, b: yearly.piecesGoal })}
                />
              </section>

              <div className="panel" ref={stepsRef} style={{ scrollMarginTop: 16 }}>
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
                  <div style={{ flex: 1, minWidth: 140 }}>
                    <h3>{t('ชิ้นงานคงค้าง จำแนกตามขั้นงาน')}</h3>
                  </div>
                  <div className="seg seg--sm">
                    {kindsPresent(works).map((k) => (
                      <button key={k} data-on={stepKind === k} onClick={() => { setStepKind(k); setOpenStep(null); }}>
                        {KINDS[k].label}
                        {/* จำนวนชิ้นงานต่อประเภทอยู่ในแท็บเลย — ไม่ต้องมีการ์ดแยกอีกใบ */}
                        {/* นับเฉพาะงานที่ยังทำอยู่ ตรงกับผลรวมแท่งในกราฟ — เดิมนับรวมที่จบ/คืนแล้ว (132 กับแท่งรวม 75) */}
                        <b className="seg__count">{activeByKind.find((x) => x.kind === k)?.count ?? 0}</b>
                      </button>
                    ))}
                  </div>
                </div>
                <div className="vbars">
                  {stepBuckets.map((b) => (
                    <div
                      key={b.progression}
                      data-clickable="true"
                      data-on={shownStep === b.progression}
                      onClick={() => setOpenStep(shownStep === b.progression ? -1 : b.progression)}
                      title={t('กดดูขั้นตอนใน step {n}', { n: b.progression })}
                    >
                      <span className="tick">{b.count || ''}</span>
                      <span
                        className="bar-v"
                        style={{
                          height: Math.max(2, (b.count / maxStepBucket) * 92),
                          background: b.count === maxStepBucket && b.count > 0 ? 'var(--danger-chart)' : KINDS[stepKind].color,
                        }}
                      />
                      <span className="tick">{b.progression}</span>
                    </div>
                  ))}
                </div>

                {openStep !== null && openStep >= 0 && (
                  <div style={{ marginTop: 12 }}>
                    <StepInfo
                      progression={shownStep}
                      type={KINDS[stepKind].type}
                      meta={t('{n} ชิ้นงานกำลังอยู่ที่ step นี้', { n: stepBuckets[shownStep].count })}
                      onClose={() => setOpenStep(-1)}
                    />
                    {stepBuckets[shownStep].count > 0 && (
                      <button className="tracego" onClick={() => setTraceKey({ kind: 'step', work: stepKind, step: shownStep })}>
                        {t('ดู {n} ชิ้นงานที่อยู่ step นี้', { n: stepBuckets[shownStep].count })} ›
                      </button>
                    )}
                  </div>
                )}
                <p className="pretty" style={{ margin: '12px 0 0', font: '400 12px/1.6 var(--font-body)', color: 'var(--text-secondary)' }}>
                  <span>
                    {busiest.count > 0
                      ? t('กองมากสุด step {p} · {c} ชิ้น', { p: busiest.progression, c: busiest.count })
                      : t('ยังไม่มีชิ้นงานที่กำลังทำในประเภทนี้')}
                  </span>
                </p>
              </div>

              <div className="panel">
                <h3>{t('ชิ้นงานที่ไม่มีความเคลื่อนไหวนานที่สุด')}<span className="h3count"> · <button className="tracenum" onClick={() => setTraceKey({ kind: 'stale' })} aria-label={t('ดูทั้ง {n} ชิ้น', { n: stale.length })}>{stale.length}</button></span></h3>
                <table className="tbl">
                  <tbody>
                    {stale.slice(0, 5).map((r) => {
                      const cur = currentProc(r.workpiece);
                      const key = r.workpiece.id;
                      return (
                        <tr key={key}>
                          <td style={{ font: '600 11.5px var(--font-body)', width: 90 }}>
                            {personName(r.student)}
                            <span className="mono" style={{ display: 'block', font: '400 9px var(--font-mono)', color: 'var(--text-faint)' }}>
                              {groupShort(r.student.group)}
                            </span>
                          </td>
                          <td>
                            {/* ชื่องานยาวเหลือบรรทัดเดียว … ชื่อเต็มชี้ดูได้ */}
                            <div className="staledetail" title={tText(r.workpiece.detail)}>{tText(r.workpiece.detail)}</div>
                            {/* ป้ายสั้น "● Post-core · step 6" · ชื่อขั้นเต็มอยู่ใน title */}
                            <span className="stalepill" title={cur ? procLabel(r.workpiece.type, cur) : undefined}>
                              <i style={{ background: workMeta(r.workpiece).color }} />
                              {workLabel(r.workpiece)} · {cur ? `step ${cur.progression}` : t('ยังไม่เริ่ม')}
                            </span>
                          </td>
                          <td style={{ width: 64 }}>
                            <span className="staledays staledays--pill">{r.days}<small>{t('วัน')}</small></span>
                          </td>
                          <td style={{ width: 44 }}>
                            <button
                              className="textbtn textbtn--icon"
                              style={{ color: pinged[key] ? 'var(--success-dark)' : undefined }}
                              title={pinged[key] ? t('เตือนแล้ว') : t('เตือน')}
                              aria-label={pinged[key] ? t('เตือนแล้ว') : t('เตือน')}
                              onClick={() => ping(key, personName(r.student))}
                            >
                              {/* ไอคอนอย่างเดียว — คำว่า "เตือน" ซ้ำทุกแถว และจอแคบโดนตัดเหลือ "เตือ" */}
                              {pinged[key] ? <Check size={15} weight="bold" /> : <BellRinging size={15} />}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
            )}
          </div>
        )}

        <TraceDrawer content={traceContent} onClose={() => setTraceKey(null)} />
      </main>
    </TeacherShell>
  );
}

/** ปีของกลุ่มอาจารย์ → แท็บเริ่มต้น · รับแค่ 5/6 นอกนั้นเป็น 'รวมปี' (ดู useYearView) */
