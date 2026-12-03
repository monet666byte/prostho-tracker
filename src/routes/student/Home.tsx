import { ArrowBendUpLeft, Bell, BookOpen, Camera, CaretDown, CaretRight, Check, CheckCircle, HandTap, Hourglass, Lock, MagnifyingGlass, MapPin, Medal, PencilSimple, Plus } from '@phosphor-icons/react';
import { Fragment, useEffect, useLayoutEffect, useRef, useState, useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { PendingBadge, SelfBadge, StaleBadge, TypeBadge } from '../../components/ui/Bits';
import { ActivityChips, PatientSelect, SameAsLast, NoPatientWait, applyNoPatientWait, EMPTY_NO_PATIENT_WAIT, type NoPatientWaitValue } from '../../components/student/CheckInFields';
import { checkInNow } from '../../components/student/checkInNow';
import { useScanCheckIn } from '../../components/student/ScanCheckIn';
import { ConfirmSheet } from '../../components/student/ConfirmSheet';
import { recordStepLabel } from '../../components/student/stepLabel';
import { Shell } from '../../components/student/Shell';
import { SyncBanner } from '../../components/student/SyncBanner';
import { WaitSheet } from '../../components/student/WaitSheet';
import { useWaitFeature } from '../../data/waitFeature';
import { useWipFeature } from '../../data/wipFeature';
import { useCheckInPatients } from '../../components/student/useCheckInPatients';
import { useCheckIns, usePatientNamesOn, usePending, useSect2, useSect3, useSelfAssessment, useStepsOnDates, useStudent, useWorkpieces } from '../../hooks/data';
import { daysUntil, thaiShort, toISODate, weekMonday } from '../../lib/date';
import { firstNameOnly } from '../../domain/group';
import { personName, t, tSexAge, tText } from '../../lib/i18n';
import { patientFirstName, patientTitle } from '../../lib/privacy';
import { workLabel, workMeta } from '../../domain/catalog';
import type { PeriodWip, Settings, WorkpieceView } from '../../domain/types';
import { cheerLine, dailyQuote } from '../../domain/cheer';
import { activeStepGroup, caseCountTotals, groupByReqRow, currentProc, daysSinceUpdate, isStale, maxProgression, needsWaitNudge, nextProc, procLabel, progression, isActiveWork, stepFraction, stepGroups, stepsPassed } from '../../domain/rules';
import { currentActor, useApp } from '../../store/app';
import { tapFeedback } from '../../lib/haptic';
import { HERO, heroCaseId, openCaseFromCard } from '../../lib/caseHero';
import { NO_PATIENT_ACTIVITY, periodLabels, returnOpen, returnReasonText } from '../../domain/checkin';
import { isSect2Evaluated } from '../../domain/sect2';
import { isSect3Evaluated } from '../../domain/sect3';
import { FIRSTS } from './Achievements';
import { groupShort } from '../../domain/group';
import { saYearNow } from '../../domain/saFeedback';
import { saOpenFor, saProgress, type SAValue } from '../../domain/selfAssessment';
import { studentYear } from '../../domain/cohort';

// การ์ดความสำเร็จท้ายหน้าแรก — ซ่อนรอเสนอภาคก่อน
const SHOW_ACHIEVEMENT_CARD = false;

/** ตัวเลขนับขึ้นจาก 0 ตอนเปิดแอป (แผงงานถัดไป) — ไม่เล่นเมื่อ run = false */
function useCountUp(target: number, run: boolean, ms = 850, delay = 150) {
  const [v, setV] = useState(run ? 0 : target);
  useEffect(() => {
    if (!run) { setV(target); return; }
    let raf = 0;
    const t0 = performance.now() + delay;
    const tick = (now: number) => {
      const p = Math.min(1, Math.max(0, (now - t0) / ms));
      setV(Math.round(target * (1 - Math.pow(1 - p, 3))));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target, run]);
  return v;
}

/**
 * บรรทัดรองใต้ชื่อคนไข้บนการ์ด: ชนิดงาน + ซี่/ฟันบน-ล่าง (ห้ามตัด — คนไข้คนเดียวมีบนกับล่างเป็นคนละชิ้นได้)
 * กับท่อนท้ายที่ตัดด้วย … ได้: ใช้ชื่อ = HN · ไม่ใช้ชื่อ (นำร่อง) หัวเรื่องเป็น HN อยู่แล้ว ท้ายเลยเป็นเพศ/อายุ
 */
function caseMetaParts(w: WorkpieceView, namesOn: boolean): { kind: string; tail: string } {
  const where = w.tooth ? `${t('ซี่')} ${w.tooth}` : w.arch ? (w.arch === 'upper' ? t('ฟันบน') : t('ฟันล่าง')) : '';
  const kind = [workLabel(w), where].filter(Boolean).join(' ');
  const tail = namesOn ? (w.patient.hn ? `HN ${w.patient.hn}` : '') : (w.patient.sexAge ? tSexAge(w.patient.sexAge) : '');
  return { kind, tail };
}

/**
 * การ์ด "งานถัดไป" หนึ่งเคส (หนึ่งหน้าในการ์ดที่ปัดได้)
 * หัว: ชื่อคนไข้ (แตะเปิดเคส) + ชนิดงาน · Step มุมขวา
 * เส้น step มีหมุดแค่สามตัว: เริ่ม · ตอนนี้ · ปิดเคส — แตะหมุดหัว/ท้ายเพื่อดูว่าขั้นนั้นคืออะไร
 * ส่วนกลาง: ชื่อขั้น + บรรทัด "ขั้นย่อย x จาก y" (แตะกางรายการ) · ปุ่มบันทึก
 */
function PanelSlide({
  w, pending, stale, onPass, onWip, wipToday, intro, hero, onOpen,
}: {
  w: WorkpieceView;
  pending: boolean;
  stale: boolean;
  onPass: () => void;
  /** ปุ่ม "ยังไม่เสร็จ" — ไม่ส่งมา = ยังไม่เช็คอินวันนี้ หรือเซิร์ฟเวอร์ยังไม่รัน 0035 */
  onWip?: () => void;
  /** วันนี้กด "ยังไม่เสร็จ" ของเคสนี้ไปแล้ว */
  wipToday?: PeriodWip;
  /** เล่นแอนิเมชันเปิดแอป (เฉพาะหน้าแรกของแผง ครั้งแรกที่เปิดแอป) */
  intro: boolean;
  /** การ์ดใบที่โชว์อยู่ — ชิ้นส่วนของมันเลื่อนไปเป็นหัวหน้าเคสตอนเปิด (ต้องมีใบเดียว) */
  hero: boolean;
  onOpen: () => void;
}) {
  const namesOn = usePatientNamesOn();
  const [peek, setPeek] = useState<'start' | 'end' | null>(null);
  const [open, setOpen] = useState(false);
  const next = nextProc(w);
  const max = maxProgression(w);
  const groups = stepGroups(w);
  const active = activeStepGroup(w);
  const startG = groups[0];
  const endG = groups[groups.length - 1];
  const nowProg = active ? active.progression : Math.max(progression(w), 0);
  const at = (prog: number) => `${(prog / Math.max(1, max)) * 100}%`;
  // หมุดหัว/ท้ายอยู่ชิดหมุด "ตอนนี้" เกินไป ป้ายจะทับกัน → ซ่อนแค่ป้าย หมุดยังแตะได้
  const tight = (prog: number) => Math.abs(prog - nowProg) / Math.max(1, max) < 0.2;
  const { kind, tail } = caseMetaParts(w, namesOn);
  const stepShown = useCountUp(nowProg, intro);
  // ตำแหน่งขั้นย่อยที่กำลังทำ (ที่ 3 จาก 4) — ตรงกับวงประในรายการขั้นของหน้าเคส
  const subAt = next && active ? active.procs.findIndex((p) => p.index === next.index) + 1 : 0;
  const vt = (name: string) => (hero ? { viewTransitionName: name } : undefined);

  return (
    <div className={`hp__slide t-${w.type}`}>
      <div className="hp__top">
        <div className="hc__head">
          {/* แตะชื่อ = เปิดเคส (แทนลูกศรเดิม) · การ์ดขยายเป็นหัวหน้าเคส */}
          <Link
            to={`/app/work/${w.id}`} className="hc__name" style={vt(HERO.name)}
            onClick={(e) => { e.preventDefault(); onOpen(); }}
            aria-label={`${patientTitle(w.patient, namesOn, t)} · ${t('เปิดรายละเอียดเคส')}`}
          >
            {/* ชื่อต้นอย่างเดียว (ไม่มีคำนำหน้า/นามสกุล) — ชื่อเต็มอยู่ในหน้าเคส */}
            {patientFirstName(w.patient, namesOn, t)}
          </Link>
          {/* ชนิดงาน + ซี่/บนล่าง ห้ามตัด (คนไข้คนเดียวมีได้หลายชิ้น) · HN/เพศอายุไว้ท้าย ตัดด้วย … ได้ */}
          <div className="hc__meta">
            <span className="hc__kind">{kind}</span>
            {tail && <span className="hc__tail">&nbsp;· {tail}</span>}
          </div>
        </div>
        <span className="hp__step" style={vt(HERO.step)}>Step {stepShown} <span className="hp__of">/ {max}</span></span>
      </div>
      {(pending || stale) && (
        <div style={{ display: 'flex', gap: 6, marginTop: 4 }}>
          {pending && <PendingBadge />}
          {stale && <StaleBadge days={daysSinceUpdate(w)} />}
        </div>
      )}

      <div className="hp__track" style={vt(HERO.track)}>
        <span className="hp__rail" />
        <span className="hp__fill" style={{ width: `${stepFraction(w) * 100}%` }} />
        {startG && startG.progression !== nowProg && (
          <button
            className={`hp__node hp__node--done${peek === 'start' ? ' is-sel' : ''}${tight(startG.progression) ? ' is-tight' : ''}`}
            style={{ left: at(startG.progression) }}
            onClick={() => setPeek(peek === 'start' ? null : 'start')}
            aria-label={t('ดู step {n}', { n: startG.progression })}
          >
            <span className="hp__dot" /><span className="hp__lbl">{t('เริ่ม')}</span>
          </button>
        )}
        <button
          className={`hp__node hp__node--now${peek === null ? ' is-sel' : ''}`}
          style={{ left: at(nowProg) }}
          onClick={() => setPeek(null)}
          aria-label={t('ดู step ที่กำลังทำ')}
        >
          <span className="hp__dot" /><span className="hp__lbl">{t('ตอนนี้')}</span>
        </button>
        {endG && endG.progression !== nowProg && (
          <button
            className={`hp__node hp__node--todo${peek === 'end' ? ' is-sel' : ''}${tight(endG.progression) ? ' is-tight' : ''}`}
            style={{ left: at(endG.progression) }}
            onClick={() => setPeek(peek === 'end' ? null : 'end')}
            aria-label={t('ดู step {n}', { n: endG.progression })}
          >
            <span className="hp__dot" /><span className="hp__lbl">{t('ปิดเคส')}</span>
          </button>
        )}
      </div>

      {peek === 'start' && startG && (
        <div className="hp__info">
          <div className="hp__kicker">Step {startG.progression} · {t('ผ่านแล้ว')} ✓</div>
          <div className="hp__name">{startG.procs.map((p) => p.name).join(' · ')}</div>
          <button className="hp__ghost" onClick={() => setPeek(null)}>{t('กลับไป step ปัจจุบัน')}</button>
        </div>
      )}
      {peek === 'end' && endG && (
        <div className="hp__info">
          <div className="hp__kicker">Step {endG.progression} · {t('ยังไม่ถึง')}</div>
          <div className="hp__name">{endG.procs.map((p) => p.name).join(' · ')}</div>
          <div className="hp__lock">
            <Lock size={15} weight="bold" />
            {t('อีก {n} step จะถึงขั้นนี้', { n: endG.progression - nowProg })}
          </div>
        </div>
      )}
      {peek === null && (next && active ? (
        <div className="hp__info">
          {/* ป้าย "กำลังทำ" ตัดออก — ชื่อขั้นตัวใหญ่ตรงนี้คือขั้นที่กำลังทำอยู่แล้ว · วงขั้นย่อยเป็นบรรทัดเล็กใต้ชื่อขั้น */}
          <div className="hc__cur">{next.name}</div>
          {active.procs.length > 1 && (
            <button
              className="hc__sub" onClick={() => setOpen(!open)} aria-expanded={open}
              aria-label={t('ขั้นย่อยที่ {a} จาก {b} · แตะเพื่อดูทั้งหมด', { a: subAt, b: active.procs.length })}
            >
              {t('ขั้นย่อย {a} จาก {b}', { a: subAt, b: active.procs.length })}
              <CaretRight size={12} weight="bold" className="hp__chev" data-open={open} />
            </button>
          )}
          {next.selfPerformed && (
            <div className="hp__self">
              <HandTap size={15} weight="fill" />
              {t('step นี้ต้องทำเอง (self-performed)')}
            </div>
          )}
          {active.procs.length > 1 && (
            <>
              {/* กางด้วยการแตะวงแหวน — แถบกางแยกเดิมทำให้แผงสูงและรก */}
              <div className="hp__subs" data-open={open} aria-label={t('ขั้นย่อยทั้งหมดใน step {n}', { n: active.progression })}>
                <div>
                  <ol className="hp__sublist">
                    {active.procs.map((p, k) => {
                      const state = p.index <= w.procIndex ? 'done' : p.index === next.index ? 'now' : 'todo';
                      return (
                        <li key={p.index} className={`hp__sub hp__sub--${state}`}>
                          <span className="hp__subnum">{state === 'done' ? <Check size={12} weight="bold" /> : k + 1}</span>
                          <span className="hp__subname">{p.name}</span>
                          {p.selfPerformed && <SelfBadge compact />}
                          {state === 'now' && <span className="hp__subtag">{t('กำลังทำ')}</span>}
                          {state === 'todo' && p.index === next.index + 1 && <span className="hp__subtag">{t('ถัดไป')}</span>}
                        </li>
                      );
                    })}
                  </ol>
                </div>
              </div>
            </>
          )}
          {wipToday && (
            <div className="hp__wip"><i aria-hidden />{t('วันนี้ทำแล้ว · ยังไม่เสร็จ')}</div>
          )}
          {/* ปุ่มรองซ้าย ปุ่มหลักขวา — ลำดับเดียวกับในแผ่นบันทึก */}
          <div className="hp__actions">
            {onWip && !wipToday && <button className="hp__ghost" onClick={onWip}>{t('ยังไม่เสร็จ')}</button>}
            <button className="hp__btn hc__btn" onClick={onPass} aria-label={recordStepLabel(next.name)}>{t('บันทึกขั้นนี้เสร็จ')}</button>
          </div>
        </div>
      ) : (
        <div className="hp__info">
          <div className="hp__kicker">{t('สถานะ')}</div>
          <div className="hp__name">{currentProc(w) ? procLabel(w.type, currentProc(w)!) : t('ยังไม่เริ่ม')}</div>
        </div>
      ))}
    </div>
  );
}

/** การ์ดงานถัดไปแบบปัดซ้าย-ขวาเปลี่ยนเคส (จุดใต้การ์ดกดได้ · แตะการ์ดใบหลังไปเคสนั้น) */
function CasePanel({
  cases, index, onIndex, pending, settings, onPass, onWip, wipBy, intro, onOpen,
}: {
  cases: WorkpieceView[];
  index: number;
  onIndex: (i: number) => void;
  pending: Set<string>;
  settings: Settings;
  onPass: (id: string) => void;
  onWip?: (id: string) => void;
  wipBy: Map<string, PeriodWip>;
  intro: boolean;
  onOpen: (id: string) => void;
}) {
  const namesOn = usePatientNamesOn();
  const [dx, setDx] = useState(0);
  // ป้าย "ค้าง x วัน" ไม่ขึ้นในแผง — ผู้ใช้ว่ารก ให้แบนเนอร์เตือนใต้แผงบอกแทน
  // แต่ถ้าแบนเนอร์ใช้ไม่ได้ (เซิร์ฟเวอร์ยังไม่มีช่องรอคนไข้) ต้องคงป้ายไว้ ไม่งั้นเคสค้างหายจากหน้าแรกเงียบๆ
  const waitReady = useWaitFeature();
  const drag = useRef<{ x: number; y: number; moved: boolean; horizontal: boolean | null } | null>(null);
  const last = cases.length - 1;
  // แผงสูงเท่าเคสที่โชว์อยู่ — ไม่งั้นเคสสั้นเหลือที่ว่างเท่าเคสที่สูงที่สุด (กางรายการขั้นย่อยแล้วสูงขึ้นตาม)
  const pages = useRef<(HTMLDivElement | null)[]>([]);
  const [height, setHeight] = useState<number | undefined>(undefined);
  useLayoutEffect(() => {
    const el = pages.current[index];
    if (!el) return;
    const fit = () => setHeight(el.offsetHeight);
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [index, cases.length]);

  function down(e: React.PointerEvent) {
    drag.current = { x: e.clientX, y: e.clientY, moved: false, horizontal: null };
  }
  function move(e: React.PointerEvent) {
    const d = drag.current;
    if (!d) return;
    const mx = e.clientX - d.x;
    const my = e.clientY - d.y;
    if (d.horizontal === null && Math.abs(mx) + Math.abs(my) > 8) d.horizontal = Math.abs(mx) > Math.abs(my);
    if (!d.horizontal) return;
    d.moved = true;
    // ขอบซ้ายสุด/ขวาสุดลากได้หนืดๆ ให้รู้ว่าสุดแล้ว
    setDx((index === 0 && mx > 0) || (index === last && mx < 0) ? mx / 3 : mx);
  }
  function up() {
    const d = drag.current;
    if (d?.moved) {
      if (dx < -50 && index < last) onIndex(index + 1);
      else if (dx > 50 && index > 0) onIndex(index - 1);
    }
    setDx(0);
    // ปล่อยนิ้วหลังลาก = ห้ามนับเป็นการแตะลิงก์/ปุ่มในแผง (onClickCapture ด้านล่างอ่านค่านี้)
    setTimeout(() => { drag.current = null; }, 0);
  }

  // การ์ดซ้อนสองชั้นเสมอ: ใบหลังโผล่หัวบอกเคสถัดไป · เกินสองเคสขึ้นป้าย "+n เคส" (ไม่ซ้อนเป็นตั้ง)
  const backIdx = cases.length > 1 ? (index + 1) % cases.length : -1;
  const back = backIdx >= 0 ? cases[backIdx] : null;
  const backMeta = back ? caseMetaParts(back, namesOn) : null;

  return (
    <>
    <section
      className={`hstack${back ? ' hstack--two' : ''}${intro ? ' hp--intro' : ''}`}
      aria-roledescription="carousel" aria-label={t('งานถัดไป')}
    >
      {back && backMeta && (
        <button
          className="hstack__back" onClick={() => onIndex(backIdx)}
          aria-label={t('ดูเคสถัดไป: {p}', { p: patientTitle(back.patient, namesOn, t) })}
        >
          <span className="hstack__peek">
            <b>{patientFirstName(back.patient, namesOn, t)}</b><small>{backMeta.kind}</small>
          </span>
          {cases.length > 2 && <span className="hstack__more">{t('+{n} เคส', { n: cases.length - 2 })}</span>}
        </button>
      )}
      <div className="hcard" style={{ viewTransitionName: HERO.card }}>
      <div
        className="hp__viewport"
        style={{ height }}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onPointerLeave={() => drag.current && up()}
        onClickCapture={(e) => { if (drag.current?.moved) { e.preventDefault(); e.stopPropagation(); } }}
        // ตาข่ายสำหรับเบราว์เซอร์ที่ไม่รู้จัก overflow: clip — โฟกัสปุ่มในแผงห้ามเลื่อนแผงเอง
        onScroll={(e) => { e.currentTarget.scrollLeft = 0; }}
      >
        <div
          className="hp__row"
          style={{
            transform: `translateX(calc(${-index * 100}% + ${dx}px))`,
            transition: dx ? 'none' : undefined,
          }}
        >
          {cases.map((w, i) => (
            <div
              key={w.id} ref={(el) => { pages.current[i] = el; }}
              className="hp__page" aria-hidden={i !== index} inert={i !== index ? true : undefined}
            >
              <PanelSlide
                w={w} pending={pending.has(w.id)} stale={!waitReady && isStale(w, settings)}
                onPass={() => onPass(w.id)} onWip={onWip ? () => onWip(w.id) : undefined} wipToday={wipBy.get(w.id)}
                intro={intro && i === index} hero={i === index} onOpen={() => onOpen(w.id)}
              />
            </div>
          ))}
        </div>
      </div>
      </div>
    </section>
      {/* เกิน 7 เคสจุดเล็กจนนับไม่ได้ → บอกเป็นตัวเลขแทน (ยังปัดได้เหมือนเดิม) */}
      {cases.length > 7 ? (
        <div className="hstack__count" aria-live="polite">{t('{n} / {m} เคส', { n: index + 1, m: cases.length })}</div>
      ) : cases.length > 1 && (
        <div className="hp__dots">
          {cases.map((w, i) => (
            <button
              key={w.id}
              className="hp__pager"
              data-on={i === index}
              onClick={() => onIndex(i)}
              aria-label={t('ดูเคสที่ {n} จาก {m}', { n: i + 1, m: cases.length })}
              aria-current={i === index}
            >
              <span />
            </button>
          ))}
        </div>
      )}
    </>
  );
}

/** แอนิเมชันเปิดแอปเล่นครั้งเดียวต่อการเปิดแอป — กลับมาหน้าแรกซ้ำไม่เล่นอีก */
let introPlayed = false;

export default function Home() {
  const { session, settings, openSheet, showToast, touch } = useApp();
  const namesOn = usePatientNamesOn();
  const student = useStudent(session?.studentId);
  const works = useWorkpieces(session?.studentId);
  const pending = usePending();
  const navigate = useNavigate();
  const waitReady = useWaitFeature();
  /* การ์ดถาม "คนไข้ไม่ว่างไหม" — เคสที่เงียบนานสุด (needsWaitNudge) · กด "ยังทำอยู่" แล้วไม่ถามเคสนั้นซ้ำ
     จนกว่าจะมีการอัปเดตใหม่ (จำคู่ id + เวลาอัปเดตล่าสุดไว้ในเครื่อง) */
  const [nudgeSkip, setNudgeSkip] = useState<Record<string, string>>(() => {
    try { return JSON.parse(localStorage.getItem('pt-wait-nudge') ?? '{}') as Record<string, string>; } catch { return {}; }
  });
  const nudge = waitReady
    ? [...works].filter((w) => needsWaitNudge(w) && nudgeSkip[w.id] !== w.lastUpdatedAt)
      .sort((a, b) => a.lastUpdatedAt.localeCompare(b.lastUpdatedAt))[0]
    : undefined;
  const [waitFor, setWaitFor] = useState<WorkpieceView | null>(null);
  function skipNudge(w: WorkpieceView) {
    const next = { ...nudgeSkip, [w.id]: w.lastUpdatedAt };
    setNudgeSkip(next);
    try { localStorage.setItem('pt-wait-nudge', JSON.stringify(next)); } catch { /* โหมดส่วนตัว — จำไม่ได้ก็ถามใหม่ */ }
  }
  /* แบบประเมินตนเองของปีการศึกษานี้ — การ์ดบนหน้าแรกทำหน้าที่แจ้งเตือนไปในตัว
     3 สถานะ: เปิดแล้วยังไม่เริ่ม (จุดแดง) · กรอกค้าง (บอกความคืบหน้า) · ส่งแล้ว (เงียบ) */
  const selfAssessment = useSelfAssessment(session?.studentId, saYearNow());
  /* จำนวนใบที่ "ประเมินเสร็จแล้ว" บนการ์ดสมุดของฉัน — นับใบเดียวกับที่หน้าสมุดโชว์
     ใบร่างที่อาจารย์กรอกค้างไม่นับ ไม่งั้นเลขบนการ์ดกับในเล่มจะไม่ตรงกัน */
  const pf2 = useSect2(session?.studentId, saYearNow());
  const pf3 = useSect3(session?.studentId, saYearNow());
  const portfolioDone = useMemo(() => {
    const keys = new Set<string>();
    for (const r of pf2) if (isSect2Evaluated(r)) keys.add(`2:${r.formKey}`);
    for (const r of pf3) if (isSect3Evaluated(r)) keys.add(`3:${r.formKey}`);
    return keys.size;
  }, [pf2, pf3]);
  const saDone = selfAssessment?.status === 'submitted';
  /* ภาคเปิดทีละชั้นปีได้ — ปี 6 ต้องไม่เห็นการ์ดนี้ถ้าภาคเปิดแค่ปี 5 */
  const saOpen = saOpenFor(settings, student ? studentYear(student) : null);
  const saNew = saOpen && !selfAssessment;
  const saDueLeft = settings.saDue ? daysUntil(settings.saDue) : null;
  const saDueSoon = !saDone && saDueLeft !== null && saDueLeft <= settings.remindDays;
  const saProg = selfAssessment && !saDone && student
    ? saProgress(selfAssessment.answers as Record<string, SAValue>, studentYear(student))
    : null;
  const saNote = saDone
    ? t('ส่งแล้ว — อาจารย์อ่านก่อนนัดคุย')
    : saDueSoon
      ? (saDueLeft! < 0
          ? t('เลยกำหนดส่งมาแล้ว {n} วัน', { n: -saDueLeft! })
          : t('เหลืออีก {n} วันถึงกำหนดส่ง', { n: saDueLeft! }))
      : saProg
        ? t('กรอกค้างไว้ · ตอบแล้ว {a}/{b} ข้อ', { a: saProg.done, b: saProg.total })
        : t('ภาคเปิดให้ทำแล้ว · แตะเพื่อเริ่ม');

  const active = works.filter(isActiveWork);
  const homeName = firstNameOnly(personName(student, 'นักศึกษา'));
  const recent = [...active].sort((a, b) => b.lastUpdatedAt.localeCompare(a.lastUpdatedAt));
  // การ์ดงานถัดไปปัดดูได้ทีละเคส (ทุกเคสที่กำลังทำ เรียงอัปเดตล่าสุดก่อน)
  const panelCases = recent;
  const [slideAt, setSlideAt] = useState(0);
  // กลับจากหน้าเคสที่เปิดจากการ์ด → ให้การ์ดใบนั้นอยู่หน้าสุด หัวน้ำเงินจะหดกลับลงที่เดิม
  // (รายการเคสโหลดทีหลังได้ จึงรอจนเจอแล้วค่อยตั้งครั้งเดียว)
  const heroPending = useRef(heroCaseId());
  useEffect(() => {
    if (!heroPending.current) return;
    const i = panelCases.findIndex((w) => w.id === heroPending.current);
    if (i >= 0) { setSlideAt(i); heroPending.current = null; }
  }, [panelCases]);
  const [intro, setIntro] = useState(() => {
    if (introPlayed) return false;
    let reduce = false;
    try { reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { /* เบราว์เซอร์เก่า */ }
    return !reduce;
  });
  // ต้องรอให้มีเคสก่อนค่อยนับว่าเล่นแล้ว (เปิดแอปครั้งแรก รายการเคสยังโหลดไม่ทัน)
  const hasCases = recent.length > 0;
  useEffect(() => {
    if (!intro || !hasCases) return;
    introPlayed = true;
    const id = setTimeout(() => setIntro(false), 2600);
    return () => clearTimeout(id);
  }, [intro, hasCases]);
  const slide = Math.min(slideAt, Math.max(0, panelCases.length - 1));
  // รายการ "งานอื่นอีก n ชิ้น" = ทุกเคสที่กำลังทำ ยกเว้นสองใบที่อยู่บนการ์ดแล้ว (ใบหน้า + ใบหลัง)
  const onCards = new Set([panelCases[slide]?.id, panelCases.length > 1 ? panelCases[(slide + 1) % panelCases.length]?.id : undefined]);
  const rest = recent.filter((w) => !onCards.has(w.id));
  // พับไว้ทุกครั้งที่เปิดหน้าแรก — กางเมื่ออยากดู
  const [restOpen, setRestOpen] = useState(false);
  const restColors = [...new Set(rest.map((w) => workMeta(w).color))];
  const totals = caseCountTotals(works, settings);
  const checkins = useCheckIns(session?.studentId);
  const today = toISODate(new Date());
  const todayCheckIn = checkins.find((c) => c.date === today);
  const returnAsk = checkins.filter(returnOpen).sort((a, b) => a.date.localeCompare(b.date))[0];
  const checkedInToday = !!todayCheckIn;
  const todaySteps = useStepsOnDates(session ? [{ studentId: session.studentId, date: today }] : []);
  const todayStepList = todaySteps.get(`${session?.studentId}|${today}`) ?? [];
  const wipOn = useWipFeature();
  const wipBy = new Map((todayCheckIn?.wip ?? []).map((x) => [x.workpieceId, x]));
  /* กิจกรรมของคาบวันนี้ = step ที่เสร็จ + ยังไม่เสร็จ + ชิปที่เลือกเอง (ไม่ต้องกรอกซ้ำ) */
  const todayLabels = todayCheckIn ? periodLabels(todayCheckIn, todayStepList) : [];

  // เตือนเติมกิจกรรมแบบสุภาพ: เปิดแอปช่วงบ่ายแล้วคาบวันนี้ยังว่างอยู่ → toast ครั้งเดียวต่อวัน
  // (ผู้ใช้ขอให้มีตัวตาม แต่ต้องไม่จิกจนรำคาญ — โนติเด้งนอกแอปรอ backend phase 2)
  const todayNeedsDetail = !!todayCheckIn && todayLabels.length === 0;
  useEffect(() => {
    if (!todayNeedsDetail || new Date().getHours() < 12) return;
    try {
      if (localStorage.getItem('pt-fill-nudge') === today) return;
      localStorage.setItem('pt-fill-nudge', today);
    } catch { /* private mode — เตือนซ้ำได้ ไม่เป็นไร */ }
    showToast({ message: t('คาบวันนี้ยังไม่ได้เติมกิจกรรม — ว่างแล้วแวะเติมนิดนึงนะครับ'), tone: 'default' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [todayNeedsDetail]);

  const checkingIn = useRef(false);

  /**
   * แผ่นถามเช็คอินตอนเปิดแอป
   * เหตุผล: ทำงานอย่างอื่นเพลินแล้วลืมว่ายังไม่ได้เช็คอิน — เด้งถามก่อนเลย
   * กติกา: ถามเฉพาะยังไม่เช็คอินวันนี้ · กด "ไว้ก่อน" แล้ววันนั้นไม่กวนซ้ำ
   * (จำการข้ามไว้ในเครื่อง — พรุ่งนี้ค่อยถามใหม่)
   */
  const [askCheckIn, setAskCheckIn] = useState(false);
  const scan = useScanCheckIn();
  // ฟอร์มในแผ่นถาม — เลือกกิจกรรม/คนไข้ได้เลยตั้งแต่ตอนเด้ง
  const [askActs, setAskActs] = useState<string[]>([]);
  const [askPatient, setAskPatient] = useState('');
  const askNoPatient = askActs.includes(NO_PATIENT_ACTIVITY);
  const [askWait, setAskWait] = useState<NoPatientWaitValue>(EMPTY_NO_PATIENT_WAIT);
  const askPatients = useCheckInPatients(works, namesOn);

  async function submitAskCheckIn() {
    if (!session || checkingIn.current) return;
    checkingIn.current = true;
    tapFeedback();
    try {
      const res = await scan.checkIn(() => checkInNow({
        studentId: session.studentId, date: today,
        noPatient: askNoPatient,
        patientId: askNoPatient ? undefined : (askPatient || undefined),
        activities: askActs, note: '', actor: currentActor(),
      }));
      if (!res) return; // ปิดกล้องเอง — แผ่นถามยังเปิดอยู่ให้ลองใหม่
      if (askNoPatient && askWait.ids.length) await applyNoPatientWait(askWait, currentActor());
      setAskWait(EMPTY_NO_PATIENT_WAIT);
      setAskCheckIn(false);
      touch();
      if (!res.scanned) showToast({ message: t('เช็คอินแล้ว {time} น. — โชคดีกับคาบนี้ครับ', { time: res.stamp.checkinAt }), tone: 'success' });
    } finally {
      checkingIn.current = false;
    }
  }
  useEffect(() => {
    // ภาคเปิดสแกน QR แล้วไม่เด้งถาม — เช็คอินต้องเกิดที่หน้าห้อง กดปุ่มเช็คอินเองตอนถึง
    if (!session || checkedInToday || scan.required) return;
    let skipped = '';
    try { skipped = localStorage.getItem('pt-checkin-ask') ?? ''; } catch { /* private mode */ }
    if (skipped !== today) setAskCheckIn(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [checkedInToday, today, scan.required]);

  function skipCheckInAsk() {
    try { localStorage.setItem('pt-checkin-ask', today); } catch { /* private mode */ }
    setAskCheckIn(false);
  }

  // เช็คอินด่วน: แตะการ์ดครั้งเดียวจบ ประทับเวลาทันที — กิจกรรมของคาบมาจาก step ที่บันทึกที่เคส
  // (ผู้ใช้ขอ: 9 โมงต้องรีบทำงาน ไม่มีเวลาวุ่นวายกับมือถือ · กดล่วงหน้าก่อนเริ่มคาบได้)
  async function quickCheckIn() {
    // ref กันแตะรัว — checkedInToday มาจาก liveQuery กว่าจะอัปเดตทันก็แตะไปหลายทีแล้ว
    // (ชั้นข้อมูลใน addCheckIn กันไว้อีกชั้น อันนี้ไว้ให้ปุ่มไม่ยิงซ้ำเปล่าๆ)
    if (!session || checkedInToday || checkingIn.current) return;
    checkingIn.current = true;
    tapFeedback();
    try {
      const res = await scan.checkIn(() => checkInNow({
        studentId: session.studentId, date: today,
        noPatient: false, activities: [], note: '', actor: currentActor(),
      }));
      if (!res) return;
      touch();
      // กิจกรรมของคาบขึ้นเองจาก step ที่บันทึกที่เคส — ไม่ต้องชวนไปเติม
      if (!res.scanned) showToast({ message: t('เช็คอินแล้ว {time} น. — บันทึก step ที่เคสได้เลย', { time: res.stamp.checkinAt }), tone: 'success' });
    } finally {
      checkingIn.current = false;
    }
  }

  return (
    <Shell overlay={<>
      {askCheckIn && !checkedInToday && !scan.required && (
        <div className="backdrop" onClick={skipCheckInAsk}>
          <div className="sheet" onClick={(e) => e.stopPropagation()} style={{ maxHeight: '82%', overflowY: 'auto' }}>
            <h3 style={{ margin: 0, font: '700 17px var(--font-head)' }}>{t('เช็คอินคาบวันนี้')}</h3>
            {/* คำอธิบายวิธีใช้ตัดออก — ปุ่ม "ไว้ก่อน" ข้างล่างบอกอยู่แล้วว่าไม่กรอกก็ได้ */}

            {askActs.length === 0 && (
              <div style={{ marginTop: 12 }}>
                <SameAsLast
                  checkins={checkins}
                  beforeDate={today}
                  patients={askPatients}
                  onUse={(acts, pid) => { setAskActs(acts); setAskPatient(pid); }}
                />
              </div>
            )}
            <div style={{ font: '600 11.5px var(--font-body)', color: 'var(--text-secondary)', marginBottom: 7 }}>{t('กิจกรรมในคาบ')}</div>
            <ActivityChips selected={askActs} onChange={setAskActs} />

            {!askNoPatient && (
              <>
                {/* ป้ายเป็น div ที่ไม่ได้ผูกกับ select — โปรแกรมอ่านหน้าจอจะอ่านแค่ "กล่องรายการ"
                    ไม่บอกว่ากล่องนี้คือช่องอะไร (WCAG 1.3.1 · 3.3.2) */}
                <div style={{ font: '600 11.5px var(--font-body)', color: 'var(--text-secondary)', marginBottom: 7 }}>{t('ผู้ป่วยที่นัด')}</div>
                <PatientSelect value={askPatient} onChange={setAskPatient} patients={askPatients} ariaLabel={t('ผู้ป่วยที่นัด')} style={{ marginBottom: 14 }} />
              </>
            )}
            {askNoPatient && waitReady && (
              <div style={{ marginBottom: 14 }}><NoPatientWait works={works} namesOn={namesOn} value={askWait} onChange={setAskWait} /></div>
            )}

            <button className="btn" style={{ height: 50 }} onClick={submitAskCheckIn}>
              <CheckCircle size={18} weight="fill" />
              {t('เช็คอินเลย')}
            </button>
            <button className="btn btn--sec" style={{ height: 44, marginTop: 8 }} onClick={skipCheckInAsk}>
              {t('ไว้ก่อน — วันนี้ไม่ต้องถามอีก')}
            </button>
          </div>
        </div>
      )}
      <ConfirmSheet />
      {scan.overlay}
      {waitFor && (
        <WaitSheet
          patientId={waitFor.patientId}
          title={patientTitle(waitFor.patient, namesOn, t)}
          works={works.filter((w) => w.patientId === waitFor.patientId)}
          note={waitFor.patient.note}
          onClose={() => setWaitFor(null)}
        />
      )}
    </>}>
      <header className="s-header homehead">
        <div className="s-header--row">
        <div style={{ flex: 1, minWidth: 0 }}>
          {/* หัวเรื่องของหน้าแรก = ชื่อต้นตัวใหญ่ (ไม่มีคำทักทาย) · ต้องเป็น h1 หนึ่งตัวต่อหน้า (WCAG 1.3.1)
              ชื่อยาวเกินจอ → ตัวเล็กลงหนึ่งขั้น แล้วตัดด้วย … · ชื่อเต็มยังอยู่ครบทุกที่ฝั่งอาจารย์และหน้าอื่น */}
          <h1 className="homename" data-long={homeName.length > 11}>{homeName}</h1>
          <div className="homeid">
            {student?.code && <span>{student.code}</span>}
            {student?.code && student?.group && <i aria-hidden />}
            {student?.group && <span>{groupShort(student.group)}</span>}
          </div>
        </div>
        {/* ทางลัดในแคปซูลเดียว: ค้นหา · เพิ่มชิ้นงาน · คลังรูปงาน · แจ้งเตือน (เดิมเป็นแถววงกลม 4 วงใต้เช็คอิน) */}
        <nav className="homecap" aria-label={t('ทางลัด')}>
          <Link to="/app/search" aria-label={t('ค้นหา')}><MagnifyingGlass size={19} /></Link>
          <Link to="/app/new" className="homecap__plus" aria-label={t('เพิ่มชิ้นงาน')}><Plus size={19} weight="bold" /></Link>
          <Link to="/app/photos" aria-label={t('คลังรูปงาน')}><Camera size={19} /></Link>
          <Link to="/app/sync" aria-label={t('แจ้งเตือน')}><Bell size={19} /></Link>
        </nav>
        </div>
      </header>
      <div className="homecheckwrap">
        {/* เช็คอินเป็นบรรทัดสถานะใต้คำทักทาย ไม่ใช่กล่องลอย · จุดแดงที่หมุด + ปุ่ม = ยังไม่เช็คอิน
            อยู่นอกหัวที่ติดจอ — เลื่อนแล้วไหลลอดใต้หัวไปกับเนื้อหา · เดิมอยู่ในหัวแล้วยุบ/กางตามการเลื่อน
            ความสูงหัวเปลี่ยนทั้งก้อน ทั้งหน้าเลยกระโดด ~65px ตอนเลื่อนกลับถึงบนสุด */}
        {(() => {
          const inner = (
            <>
              {checkedInToday ? (
                <span className="homecheck__ok"><Check size={13} weight="bold" /></span>
              ) : (
                <span className="homecheck__pin">
                  <MapPin size={20} />
                  <span className="homecheck__dot" aria-hidden />
                </span>
              )}
              <span style={{ flex: 1, minWidth: 0 }}>
                <span className="homecheck__title">
                  {checkedInToday ? t('เช็คอินคาบวันนี้') : t('ยังไม่เช็คอินคาบวันนี้')}
                </span>              {checkedInToday && (
                  <span className="homecheck__sub">
                    {todayLabels.length > 0
                      ? `${todayLabels[0]}${todayLabels.length > 1 ? ` ${t('+ อีก {n}', { n: todayLabels.length - 1 })}` : ''} · ${todayCheckIn?.status === 'evaluated' ? t('ประเมินแล้ว') : t('รอประเมิน')}`
                      : t('เช็คอินแล้ว {time} น. · บันทึก step ที่เคสได้เลย', { time: todayCheckIn?.checkinAt ?? '' })}
                  </span>
                )}
                {/* บรรทัดให้กำลังใจรายวัน — โผล่หลังเช็คอินแล้วเท่านั้น (อวยพรก่อนเช็คอินมันแปลก) */}
                {checkedInToday && (
                  <span className="homecheck__cheer">{cheerLine(works, checkins, settings, undefined, namesOn)}</span>
                )}
              </span>
              {checkedInToday
                ? <CaretRight size={15} color="var(--text-disabled)" style={{ flex: 'none' }} />
                : <span className="homecheck__go">{t('เช็คอิน')}</span>}
            </>
          );
          // ยังไม่เช็คอิน = แตะเดียวเช็คอินทันที · เช็คอินแล้ว = พาไปหน้าคาบ (เติมกิจกรรม/ดูประวัติ)
          return checkedInToday ? (
            <Link to="/app/checkin" className="homecheck">{inner}</Link>
          ) : (
            <button className="homecheck" onClick={quickCheckIn}>{inner}</button>
          );
        })()}
      </div>


      {/* ทุกกล่องอยู่ในกองเดียว ระยะเท่ากันหมด — ต่อเนื่องแบบ mock ที่ผู้ใช้เลือก */}
      {/* homegrid/homecol: มือถือซ้อนเป็นกองเดียวเหมือนเดิม · iPad แนวนอนแยกซ้าย "งานถัดไป" ขวา "สะสม + ของฉัน"
 */}
      <div className="homegrid" style={{ padding: '6px 16px 0', display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 10 }}>
      <div className="homecol">
      <SyncBanner />

      {panelCases.length > 0 && (
        <CasePanel
          cases={panelCases} index={slide} onIndex={setSlideAt}
          pending={pending} settings={settings} onPass={(id) => openSheet(id)} intro={intro}
          onOpen={(id) => openCaseFromCard(id, () => navigate(`/app/work/${id}`))}
          onWip={wipOn && checkedInToday ? (id) => openSheet(id, 'wip') : undefined} wipBy={wipBy}
        />
      )}

      {/* แถวสรุปใต้การ์ด: งานที่ทำอยู่ · เกณฑ์สะสม · สมุด · ประเมินตนเอง (แทนหัวข้อ "สะสมมาแล้ว" + วงทางลัดเดิม) */}
      <div className="homestat">
        <button onClick={() => navigate('/app/patients')}>
          <b>{active.length}</b><small>{t('งานที่ทำอยู่')}</small>
        </button>
        <button onClick={() => navigate('/app/criteria')}>
          <b style={totals.allComplete ? { color: 'var(--success)' } : undefined}>{totals.done}/{totals.required}</b>
          <small>{t('เกณฑ์สะสม 2 ปี')}</small>
        </button>
        <Link to="/app/portfolio" className="homestat__ic">
          <BookOpen size={21} />{t('สมุด')}
        </Link>
        {(saOpen || saDone) && (
          <Link to="/app/self-assessment" className="homestat__ic">
            <span className="homestat__icbox">
              <PencilSimple size={21} />
              {saNew && <span className="homeqa__new" aria-label={t('ใหม่')} />}
            </span>
            {t('ประเมิน')}
          </Link>
        )}
      </div>

      {/* อาจารย์ขอให้แก้คาบ — การ์ดเตือนครั้งละใบ (คาบเก่าสุดก่อน) · มีใบนี้แล้วการ์ดถามรอคนไข้รอไว้ก่อน */}
      {returnAsk ? (
        <section className="waitnudge" aria-label={t('อาจารย์ขอให้แก้คาบ')}>
          <span className="waitnudge__title">
            <ArrowBendUpLeft size={17} weight="bold" color="var(--warning)" />
            {t('อาจารย์ขอให้แก้คาบ {d}', { d: thaiShort(returnAsk.date) })}
          </span>
          <p className="waitnudge__sub">
            {returnReasonText(returnAsk.returnReasons)}
            {returnAsk.returnNote && <> · “{returnAsk.returnNote}”</>}
          </p>
          <div className="waitnudge__btns">
            <button className="btn" onClick={() => navigate(`/app/checkin?fix=${returnAsk.id}`)}>{t('แก้คาบนี้')}</button>
          </div>
        </section>
      ) : nudge && (
        <section className="waitnudge" aria-label={t('เคสที่ไม่ขยับนาน')}>
          <span className="waitnudge__title">
            <Hourglass size={17} weight="fill" color="var(--warning)" />
            {t('{p} ไม่ขยับมา {n} วัน', { p: patientTitle(nudge.patient, namesOn, t), n: daysSinceUpdate(nudge) })}
          </span>
          <p className="waitnudge__sub">
            {tText(nudge.detail)} · {t('ขั้น {n}', { n: Math.max(progression(nudge), 0) })}
          </p>
          <div className="waitnudge__btns">
            <button className="btn" onClick={() => setWaitFor(nudge)}>{t('คนไข้ไม่ว่าง / รอ')}</button>
            <button className="btn btn--sec" onClick={() => skipNudge(nudge)}>{t('ยังทำอยู่')}</button>
          </div>
        </section>
      )}

      {/* งานอื่นนอกจากสองใบบนการ์ด — พับไว้เป็นแถวเดียว แตะกาง · จัดกลุ่มตามแถวเกณฑ์ หัวกลุ่มบอกว่าจบไปกี่ชิ้นแล้ว
          (ไม่มีงานอื่น = ไม่มีแถวนี้ เพราะทุกเคสอยู่บนการ์ดแล้ว) */}
      {rest.length > 0 && (
      <section className="homegroup homefold" data-open={restOpen}>
      <button className="homefold__hd" onClick={() => setRestOpen(!restOpen)} aria-expanded={restOpen}>
        <span className="homefold__title">{t('งานอื่นอีก {n} ชิ้น', { n: rest.length })}</span>
        <span className="homefold__dots" aria-hidden>{restColors.map((c) => <i key={c} style={{ background: c }} />)}</span>
        <span className="homefold__cv" aria-hidden><CaretDown size={15} weight="bold" /></span>
      </button>
      {restOpen && groupByReqRow(rest, totals.rows).map((g) => (
        <Fragment key={g.row?.group ?? 'other'}>
          <div className="actgroup">
            <span className="dot" style={{ background: g.row?.color ?? 'var(--text-faint)' }} />
            <span className="actgroup__name">{g.row ? t(g.row.label) : t('อื่นๆ')}</span>
            {g.row && <span className="actgroup__count">{t('จบ {a}/{b}', { a: g.row.done, b: g.row.required })}</span>}
          </div>
          {g.items.map((w) => {
            const next = nextProc(w);
            return (
              // ปุ่มผ่าน step อยู่ในการ์ดแล้ว — เดิมลอยนอกการ์ด ขอบขวาของการ์ดนี้เลยสั้นกว่าใบอื่น ดูเบี้ยว
              <div key={w.id} className="minirow">
                <Link to={`/app/work/${w.id}`} className="minirow__body">
                  <span className="minirow__top">
                    <TypeBadge work={w} />
                    <span className="minirow__name">
                      {patientFirstName(w.patient, namesOn, t)}
                      {w.tooth ? ` · ${t('ซี่')} ${w.tooth}` : w.arch ? ` · ${w.arch === 'upper' ? t('บน') : t('ล่าง')}` : ''}
                      {' · '}<span className="mono">{Math.max(progression(w), 0)}/{maxProgression(w)}</span>
                    </span>
                    {isStale(w, settings) && <StaleBadge days={daysSinceUpdate(w)} />}
                    {pending.has(w.id) && <PendingBadge />}
                  </span>
                  {/* ชื่อขั้นถัดไป — เดิมแถวย่อบอกแค่ตัวเลข ต้องกดเข้าไปถึงจะรู้ว่าต้องทำอะไร
                      ผู้ใช้ขอให้เคสอื่นเด่นขึ้น — งานวันนี้ของทุกเคสควรอ่านได้จากหน้าแรก */}
                  {next && <span className="minirow__step">{next.name}</span>}
                </Link>
                {/* วงกลมลอยกลางแถว — เดิมเป็นแท่งสูงเต็มแถวมีเช็ค+เลขซ้อนกัน ดูแปลก
                    เลข step ตัดออกเพราะซ้ำกับ 9/10 ที่อยู่ข้างๆ อยู่แล้ว — เหลือเครื่องหมายถูกอย่างเดียว */}
                {next && (
                  <button className="minirow__pass" onClick={() => openSheet(w.id)} aria-label={t('บันทึกทำ step {n} เสร็จ', { n: next.progression })}>
                    <Check size={19} weight="bold" />
                  </button>
                )}
              </div>
            );
          })}
        </Fragment>
      ))}
      </section>
      )}
      </div>

      <div className="homecol">
      <div className="homegroup">
      {/* แถบกำลังใจแบบสะสม — streak รายสัปดาห์ไม่เข้ากับตารางคลินิก (บางสัปดาห์ไม่มีคาบ)
          เลยนับแบบสะสมอย่างเดียว มีแต่เพิ่ม ไม่มีรีเซ็ต ไม่มีคำว่า "ขาด" */}
      <div className="card growcard">
        <span className="growcard__head">🔥 {t('เก็บสะสมมาเรื่อยๆ')}</span>
        <div className="growcard__row">
          <span className="growcard__stat">
            <b>{checkins.length}</b>{t('ครั้งที่มาคลินิก')}
          </span>
          <span className="growcard__stat">
            <b>{new Set(checkins.map((c) => weekMonday(c.date))).size}</b>{t('สัปดาห์ที่ได้ลงมือ')}
          </span>
          <span className="growcard__stat">
            <b>{works.reduce((a, w) => a + Math.max(0, stepsPassed(w)), 0)}</b>{t('ขั้นที่ผ่านมือคุณ')}
          </span>
        </div>
        <span className="growcard__sub growcard__sub--quote">“{dailyQuote()}”</span>
      </div>
      </div>

      {/* แบบประเมินตนเอง — ปีละครั้งตอนจบเทอม 1 ซ่อนไว้ตลอดปีจนกว่าภาคจะเปิด
          (การ์ดถาวรที่กดไม่ได้ = ขยะบนหน้าแรก)

          การ์ดนี้ทำหน้าที่ "แจ้งเตือน" ด้วย ให้ผูกการเปิดฟอร์มกับ noti
          วินาทีที่อาจารย์กดสวิตช์เปิด นักศึกษาที่ยังไม่เริ่มจะเห็นจุดแดงบนหน้าแรกทันที
          (ทำงานออฟไลน์ ไม่ต้องขอสิทธิ์ ไม่ต้องมีเซิร์ฟเวอร์ — push จริงยังไม่มีในระบบ) */}
      {/* ประเมินตนเอง + สมุดของฉัน อยู่ในการ์ดใบเดียวคั่นเส้น — เดิมแยกสองใบขอบหนา ดูเป็นกองกล่อง */}
      <div className="homelabel">{t('ของฉัน')}</div>
      <div className="card linkgroup homegroup">
      {(saOpen || saDone) && (
        <Link
          to="/app/self-assessment"
          className={`linkgroup__row${saNew ? ' linkgroup__row--new' : ''}`}
        >
          {/* แถวเดียวไม่มีไอคอน · สถานะสั้นชิดขวา — ใกล้กำหนดยังเป็นสีเตือนเหมือนเดิม */}
          <span className="linkgroup__title">
            {t('ประเมินตนเอง')}
            {saNew && <span className="linkgroup__new" aria-label={t('ใหม่')} />}
          </span>
          <span className="linkgroup__note" style={saDueSoon ? { color: 'var(--warning-dark)' } : undefined}>
            {saDone ? t('ส่งแล้ว') : saDueSoon || !saProg ? saNote : `${saProg.done}/${saProg.total}`}
          </span>
          <CaretRight size={14} color="var(--text-disabled)" style={{ flex: 'none' }} />
        </Link>
      )}

      {/* สมุดของฉัน — portfolio ทั้งเล่มที่อาจารย์ประเมินไว้ (Section I/II/III)
          อยู่ต่อจากแบบประเมินตนเองเพราะเป็นเรื่องเดียวกัน: ของที่ "คนอื่นกรอกให้เรา"
          การ์ดถาวร ไม่ซ่อนตอนยังไม่มีใบไหนถูกประเมิน — สมุดเปล่าก็ยังเป็นสมุดของเขา
          และเป็นที่เดียวที่บอกได้ว่าเล่มนี้มีอะไรรออยู่บ้าง */}
      <Link to="/app/portfolio" className="linkgroup__row">
        <span className="linkgroup__title">{t('สมุดของฉัน')}</span>
        <span className="linkgroup__note">{t('ประเมินแล้ว {n} ใบ', { n: portfolioDone })}</span>
        <CaretRight size={14} color="var(--text-disabled)" style={{ flex: 'none' }} />
      </Link>
      </div>

      {/* การ์ดความสำเร็จ — พับไว้ก่อน (รอเสนอภาคก่อนค่อยเปิด)
          เปิดกลับ: เปลี่ยน SHOW_ACHIEVEMENT_CARD เป็น true */}
      {SHOW_ACHIEVEMENT_CARD && (
      <Link to="/app/achievements" className="card achhome">
        <span className="achhome__head">
          <Medal size={16} weight="fill" color="var(--accent)" />
          <span className="achhome__title">{t('ความสำเร็จ')}</span>
          <span className="achhome__count">
            {FIRSTS.filter((f) => f.got).length}/{FIRSTS.length} · mock
          </span>
          <CaretRight size={14} color="var(--text-disabled)" />
        </span>
        <span className="achhome__row" aria-hidden>
          {FIRSTS.map((f) => (
            <span key={f.title} className={`achhome__badge${f.got ? '' : ' achhome__badge--locked'}`} title={f.title}>
              {f.icon}
            </span>
          ))}
        </span>
        <span className="achhome__sub">
          {t('ล่าสุด')}: {FIRSTS.filter((f) => f.got).slice(-1)[0]?.title ?? '—'}
        </span>
      </Link>
      )}
      </div>
      </div>
    </Shell>
  );
}
