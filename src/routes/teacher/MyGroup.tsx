import { Fragment, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Kanban, Printer, Table, Users } from '@phosphor-icons/react';
import { TeacherShell } from '../../components/teacher/TeacherShell';
import { ScopeHead } from '../../components/teacher/ScopeHead';
import { CaseBoard } from '../../components/teacher/CaseBoard';
import { DivergingBars } from '../../components/charts/Diverging';
import { Heatmap } from '../../components/charts/Heatmap';
import { averageProfile, heatmapRows, riskRows } from '../../domain/analytics';
import { typeMeta, workLabel, workMeta } from '../../domain/catalog';
import {
  useAllCheckIns, useAllProgressUpdates, useAllStudents, useAllWorkpieces,
} from '../../hooks/data';
import { personName, t } from '../../lib/i18n';
import { useApp } from '../../store/app';
import { usePhone } from '../../hooks/usePhone';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../data/db';
import type { Teacher } from '../../domain/types';
import { groupShort, splitPersonName } from '../../domain/group';
import { summarizeAll, summarizeGroups } from '../../domain/aggregate';
import { todaySummary } from '../../domain/today';
import { WideGroup } from '../../components/teacher/WideGroup';
import { studentYear } from '../../domain/cohort';

/** หน้า "กลุ่มของฉัน" — งานประจำวันของอาจารย์ที่ปรึกษา ทุกอย่างในหน้านี้เป็นของกลุ่มเดียว */
/* อ้างอิงเดิมทุกเรนเดอร์ — `?? []` สร้างอาร์เรย์ใหม่ทุกครั้ง ทำให้ useMemo ที่พึ่งมันไม่ memo จริง */
const EMPTY_TEACHERS: Teacher[] = [];
/* มุมมองนักศึกษาในกลุ่ม (ตาราง / กระดานเคสตาม step) — จำไว้ในเครื่อง */
const GROUP_VIEW_KEY = 'pt-group-view';

export default function MyGroup() {
  const { settings } = useApp();
  const group = useApp((st) => st.teacherGroup);
  const students = useAllStudents();
  const works = useAllWorkpieces();
  const checkinsAll = useAllCheckIns();
  const updatesAll = useAllProgressUpdates();
  const navigate = useNavigate();
  const phone = usePhone();
  const [openRow, setOpenRow] = useState<string | null>(null);
  const [view, setViewState] = useState<'table' | 'board'>(() => {
    try { return localStorage.getItem(GROUP_VIEW_KEY) === 'board' ? 'board' : 'table'; } catch { return 'table'; }
  });
  const setView = (v: 'table' | 'board') => {
    setViewState(v);
    setPeek(null);
    try { localStorage.setItem(GROUP_VIEW_KEY, v); } catch { /* โหมดส่วนตัว — จำไม่ได้ก็ไม่เป็นไร */ }
  };
  /* การ์ดงานในมือตอนชี้แถว — แถวไม่ขยับ มีแค่พื้นขาว + การ์ดโผล่
     จอสัมผัสไม่มี hover จึงไม่ขึ้นการ์ด — ใช้ ▾ กางแถวแทนเหมือนเดิม */
  const panelRef = useRef<HTMLDivElement>(null);
  const [peek, setPeek] = useState<{ id: string; x: number; y: number; ax: number } | null>(null);
  const canHover = typeof window !== 'undefined' && window.matchMedia?.('(hover: hover)').matches;
  const peekRow = (id: string, cell: HTMLElement | null) => {
    const panel = panelRef.current;
    if (!canHover || !panel || !cell) return;
    const pb = panel.getBoundingClientRect();
    const cb = cell.getBoundingClientRect();
    const W = 240;
    const want = cb.left - pb.left + 12;
    const x = Math.max(8, Math.min(pb.width - W - 8, want));
    setPeek({ id, x, y: cb.top - pb.top - 8, ax: want - x + 24 });
  };

  const risks = useMemo(
    () => riskRows(students, works, settings, checkinsAll, updatesAll),
    [students, works, settings, checkinsAll, updatesAll],
  );
  const groupRisks = useMemo(() => risks.filter((r) => r.student.group === group), [risks, group]);
  const flagged = groupRisks.filter((r) => r.risk !== 'ok');

  const gHigh = flagged.filter((r) => r.risk === 'high').length;
  const gWatch = flagged.filter((r) => r.risk === 'medium').length;
  const gStuck = groupRisks.filter((r) => r.stuckPeriods >= 2).length;
  /* คนที่ยังไม่มีเคสเลยต้องแยกเป็นสาเหตุของตัวเอง
     silentDays ของคนที่ไม่มีเคสและไม่เคยเช็คอินคือค่าตั้งต้น 999 จึงเข้าช่อง "เงียบเกิน N วัน"
     ทั้งที่ยังไม่เคยเริ่ม — อาจารย์อ่านว่า "หายไป" แล้วไปตามผิดเรื่อง */
  const gNoCase = flagged.filter((r) => r.piecesTotal === 0).length;
  const gSilent = groupRisks.filter(
    (r) => r.piecesTotal > 0 && r.silentDays >= settings.stale && r.stuckPeriods < 2,
  ).length;

  const studentGroupById = useMemo(() => new Map(students.map((st) => [st.id, st.group])), [students]);
  const pendingList = checkinsAll.filter(
    (c) => c.status === 'pending' && studentGroupById.get(c.studentId) === group,
  );
  const pendingEval = pendingList.length;
  const pendingPeople = new Set(pendingList.map((c) => c.studentId)).size;

  const teachersAll = useLiveQuery(() => db.teachers.toArray(), [], EMPTY_TEACHERS) ?? EMPTY_TEACHERS;
  const advisors = useMemo(() => {
    const byId = new Map(teachersAll.map((tc) => [tc.id, personName(tc)]));
    const ids = students.find((st) => st.group === group)?.advisorIds ?? [];
    return [...new Set(ids)].map((id) => t(byId.get(id) ?? '')).filter(Boolean).join(' / ');
  }, [teachersAll, students, group]);

  const groupStudents = useMemo(
    () => students.filter((st) => st.group === group).sort((a, b) => a.code.localeCompare(b.code)),
    [students, group],
  );
  const groupProfile = useMemo(() => averageProfile(groupStudents, works, settings), [groupStudents, works, settings]);
  const cohortProfile = useMemo(() => averageProfile(students, works, settings), [students, works, settings]);
  const heat = useMemo(() => heatmapRows(groupStudents, works, settings), [groupStudents, works, settings]);
  const groupIds = useMemo(() => new Set(groupStudents.map((st) => st.id)), [groupStudents]);
  const groupWorks = useMemo(() => works.filter((w) => groupIds.has(w.studentId)), [works, groupIds]);
  const groupCheckins = useMemo(() => checkinsAll.filter((c) => groupIds.has(c.studentId)), [checkinsAll, groupIds]);
  /* จอกว้าง: % รายคน/ทั้งกลุ่ม (ตัวเดียวกับหน้าแรก) + รายการ "อยู่ step เดิมมาสักพัก" (ตัวเดียวกับหน้าแรก) */
  const groupSummaries = useMemo(() => (phone ? [] : summarizeAll(groupStudents, works, settings)), [phone, groupStudents, works, settings]);
  const wideToday = useMemo(() => (phone ? null : todaySummary({
    students: groupStudents, works, checkins: checkinsAll, settings, risk: [], updates: updatesAll,
  })), [phone, groupStudents, works, checkinsAll, settings, updatesAll]);

  if (!phone) {
    const pctById = new Map(groupSummaries.map((x) => [x.student.id, x.percent]));
    const gsum = summarizeGroups(groupSummaries).find((g) => g.code === group);
    const first = groupStudents[0];
    const eyebrow = [groupShort(group), first ? t('ปี {n}', { n: studentYear(first) }) : '', t('{n} คน', { n: groupStudents.length }),
      advisors ? `${t('อาจารย์ที่ปรึกษา')} ${advisors}` : ''].filter(Boolean).join(' · ');
    const byId = new Map(groupStudents.map((st) => [st.id, st]));
    return (
      <TeacherShell active="mygroup">
        <WideGroup
          eyebrow={eyebrow}
          rows={groupRisks}
          percentOf={(id) => pctById.get(id) ?? 0}
          groupPercent={gsum?.percent ?? 0}
          pendingPeople={pendingPeople}
          doneThisYear={groupRisks.reduce((sum, r) => sum + r.completedThisYear, 0)}
          doneTarget={groupRisks.length * settings.req.perYear}
          perYear={settings.req.perYear}
          view={view}
          onView={setView}
          board={(
            <CaseBoard works={groupWorks} students={groupStudents} checkins={groupCheckins} settings={settings}
              onOpen={(st) => navigate(`/teacher/review?student=${st.id}`)} />
          )}
          compare={(
            <DivergingBars axes={groupProfile} reference={cohortProfile}
              label={`${t('กลุ่ม')} ${groupShort(group)}`} referenceLabel={t('ค่าเฉลี่ยทั้งชั้นปี')} />
          )}
          heatmap={<Heatmap rows={heat} />}
          summary={wideToday}
          studentName={(id) => personName(byId.get(id), '')}
          onOpenStudent={(id) => navigate(`/teacher/review?student=${id}`)}
          onEvaluate={() => navigate('/teacher/evaluate')}
          onReport={group ? () => navigate(`/teacher/report?scope=group&group=${encodeURIComponent(group)}`) : undefined}
        />
      </TeacherShell>
    );
  }

  return (
    <TeacherShell active="mygroup">
      <main className="main">
        {/* ชื่อกลุ่ม/ปี/จำนวนคนอยู่ในบรรทัดรองของหัว (ScopeHead) · ต่อท้ายชื่อที่ปรึกษา */}
        <ScopeHead
          scope="group"
          icon={Users}
          title={t('สรุปกลุ่ม')}
          sub={advisors ? `${t('อาจารย์ที่ปรึกษา')} ${advisors}` : undefined}
          phoneSub={null}
          right={group && !phone ? (
            <button className="btn btn--sec scopehead__btn" onClick={() => navigate(`/teacher/report?scope=group&group=${encodeURIComponent(group)}`)}>
              <Printer size={15} /> {t('รายงานประจำเดือน')}
            </button>
          ) : undefined}
        />

        {/* มือถือ: ตัวเลขสามตัวไม่มีกรอบ คำเดียวใต้เลข — สาเหตุรายคนอยู่ในแถวด้านล่างแล้ว */}
        {phone && (
          <div className="tpg__stats">
            <div data-tone={gHigh + gWatch > 0 ? 'warn' : undefined}>
              <b>{gHigh + gWatch}</b><span>{t('ต้องตาม')}</span>
            </div>
            <button onClick={() => navigate('/teacher/evaluate')} disabled={!pendingPeople}>
              <b>{pendingPeople}</b><span>{t('รอประเมิน')}</span>
            </button>
            <div>
              <b>{groupRisks.reduce((sum, r) => sum + r.completedThisYear, 0)}<small> / {groupRisks.length * settings.req.perYear}</small></b>
              <span>{t('จบเคส')}</span>
            </div>
          </div>
        )}

        {/* หน้าสรุปกลุ่มแบบ "ตัดของซ้ำ" — ตัวเลข 3 กล่องมีกรอบสี → การ์ดเดียวคั่นเส้น แบบหน้าภาพรวม */}
        {!phone && <div className="kpis kpis--strip" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
          {/* ยุบการ์ด "ติด step/เงียบหาย" มาเป็นบรรทัดสาเหตุของ "ต้องตาม" — สองการ์ดเดิมชี้คนกลุ่มเดียวกัน */}
          <div className="kpi">
            <div className="kpi__value" style={{ color: gHigh ? 'var(--danger)' : 'var(--success)' }}>
              {gHigh + gWatch}
              <span className="kpi__of"> / {t('{n} คน', { n: groupRisks.length })}</span>
            </div>
            <div className="kpi__label">
              {/* ขึ้นเฉพาะสาเหตุที่มีคน — เดิมเรียงครบ 4 สาเหตุแม้เป็น 0 ("เงียบเกิน 14 วัน 0 · ยังไม่มีเคส 0") ยาวจนตัดสองบรรทัด */}
              {[t('ต้องตาม'), ...[
                [gStuck, t('ติด step เดิม {n}', { n: gStuck })],
                [gSilent, t('เงียบเกิน {b} วัน {n}', { b: settings.stale, n: gSilent })],
                [gNoCase, t('ยังไม่มีเคส {n}', { n: gNoCase })],
                [Math.max(0, gHigh + gWatch - gStuck - gSilent - gNoCase), t('ช้ากว่าแผน {n}', { n: Math.max(0, gHigh + gWatch - gStuck - gSilent - gNoCase) })],
              ].filter(([n]) => (n as number) > 0).map(([, label]) => label)].join(' · ')}
            </div>
          </div>
          <div className="kpi">
            <div className="kpi__value" style={{ color: pendingPeople ? 'var(--warning)' : 'var(--success-dark)' }}>
              {pendingPeople}
              <span className="kpi__of"> {t('คน')}</span>
            </div>
            <div className="kpi__label">
              {t('รอประเมิน')}{pendingEval > pendingPeople ? ` · ${t('{n} รายการ · ', { n: pendingEval }).replace(/ · $/, '')}` : ''}
              {pendingPeople > 0 && <> · <button className="kpi__link" onClick={() => navigate('/teacher/evaluate')}>{t('ไปประเมิน')} ›</button></>}
            </div>
          </div>
          <div className="kpi">
            {/* สีเขียว = สำเร็จ — ใช้เมื่อถึงเป้าเท่านั้น ระหว่างทางเป็นสีตัวเลขปกติ */}
            <div className="kpi__value" style={{ color: groupRisks.reduce((sum, r) => sum + r.completedThisYear, 0) >= groupRisks.length * settings.req.perYear ? 'var(--success)' : undefined }}>
              {groupRisks.reduce((sum, r) => sum + r.completedThisYear, 0)}
              <span className="kpi__of"> / {t('เป้า {n} ชิ้น', { n: groupRisks.length * settings.req.perYear })}</span>
            </div>
            <div className="kpi__label">{t('จบเคสปีนี้')} · {t('เกณฑ์รายปี คนละ {n} ชิ้น', { n: settings.req.perYear })}</div>
          </div>
        </div>}

        {/* มือถือ: รายชื่อแถวละคน (ตารางเดิมล้นขอบจอ) · แตะแถว = ตรวจงานรายคน ซึ่งมีงานทุกชิ้นของคนนั้น */}
        {phone && (
          <>
            <div className="tpg__lab">
              <button onClick={() => setView(view === 'board' ? 'table' : 'board')}>{view === 'board' ? t('ตาราง') : t('กระดาน')}</button>
            </div>
            {view === 'board' ? (
              <div className="tpg__card tpg__card--pad">
                <CaseBoard
                  works={groupWorks}
                  students={groupStudents}
                  checkins={groupCheckins}
                  settings={settings}
                  onOpen={(st) => navigate(`/teacher/review?student=${st.id}`)}
                />
              </div>
            ) : (
              <div className="tpg__card">
                {groupRisks.map((r) => {
                  const main = r.pieces[0];
                  return (
                    <button key={r.student.id} className="tpg__row" onClick={() => navigate(`/teacher/review?student=${r.student.id}`)}>
                      <span className="tpg__dot" data-risk={r.risk === 'ok' ? 'ok' : 'warn'}
                        role="img" aria-label={r.risk === 'ok' ? t('ตามแผน') : t('ต้องตาม')} />
                      <span className="tpg__who">
                        <b>{personName(r.student)}<span className="mono">{r.student.code}</span></b>
                        <small>
                          {main ? (
                            <>
                              <i style={{ color: workMeta(main).ink }}>{workLabel(main)}</i>
                              {' · '}{t('ขั้น {n}', { n: Math.min(main.max, main.progression + 1) })}
                            </>
                          ) : t('ไม่มีเคสในมือ')}
                        </small>
                      </span>
                      <span className="tpg__num" title={t('จบแล้ว {a} จากทั้งหมด {b} ชิ้นในมือ', { a: r.piecesDone, b: r.piecesTotal })}>
                        {r.piecesDone}/{r.piecesTotal}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
            {group && (
              <button className="tpg__foot" onClick={() => navigate(`/teacher/report?scope=group&group=${encodeURIComponent(group)}`)}>
                {t('พิมพ์รายงานประจำเดือน')}
              </button>
            )}
          </>
        )}

        {!phone && <div className="panel grppanel" ref={panelRef} style={{ marginTop: 18 }} onMouseLeave={() => setPeek(null)}>
          <div className="grphead">
            <h3>{t('นักศึกษาในกลุ่ม')}</h3>
            <div className="seg seg--sm" role="group" aria-label={t('มุมมอง')}>
              <button data-on={view === 'table'} aria-pressed={view === 'table'} onClick={() => setView('table')}>
                <Table size={14} weight="bold" />{t('ตาราง')}
              </button>
              <button data-on={view === 'board'} aria-pressed={view === 'board'} onClick={() => setView('board')}>
                <Kanban size={14} weight="bold" />{t('กระดาน')}
              </button>
            </div>
          </div>
          {view === 'board' ? (
            <CaseBoard
              works={groupWorks}
              students={groupStudents}
              checkins={groupCheckins}
              settings={settings}
              onOpen={(st) => navigate(`/teacher/review?student=${st.id}`)}
            />
          ) : (<>
          {/* ไม่มีบรรทัดอธิบายแล้ว — ชื่อขีดเส้นใต้สีฟ้าบอกว่ากดได้อยู่แล้ว และลำดับการเรียง
             เห็นได้จากจุดสีในตาราง · รายละเอียดสีอยู่หลังปุ่ม ⓘ */}
          <p className="sub">{t('สีจุด: เขียว = ตามแผน · แดง = ต้องตาม')}</p>
          <table className={`tbl grptable${peek ? ' grptable--peek' : ''}`}>
            <thead>
              <tr>
                <th style={{ width: 14 }} />
                <th style={{ width: 120 }}>{t('นักศึกษา')}</th>
                <th style={{ width: 66 }}>{t('ชิ้นงานรวม')}</th>
                <th>{t('งานที่กำลังทำ')}</th>
              </tr>
            </thead>
            <tbody>
              {groupRisks.length === 0 && (
                <tr><td colSpan={4} className="faint" style={{ padding: 18 }}>{t('ทุกคนอยู่ในแผน')} 🎉</td></tr>
              )}
              {groupRisks.map((r) => {
                const main = r.pieces[0];
                const open = openRow === r.student.id;
                return (
                  <Fragment key={r.student.id}>
                    <tr
                      className={peek?.id === r.student.id ? 'grprow--focus' : undefined}
                      onMouseEnter={(e) => peekRow(r.student.id, e.currentTarget.querySelector<HTMLElement>('.worknow'))}
                      onClick={() => (r.pieces.length > 1 || r.donePieces.length > 0) && setOpenRow(open ? null : r.student.id)}
                      onKeyDown={(e) => {
                        if ((e.key === 'Enter' || e.key === ' ') && (r.pieces.length > 1 || r.donePieces.length > 0)) {
                          e.preventDefault();
                          setOpenRow(open ? null : r.student.id);
                        }
                      }}
                      tabIndex={r.pieces.length > 1 || r.donePieces.length > 0 ? 0 : undefined}
                      aria-expanded={r.pieces.length > 1 || r.donePieces.length > 0 ? open : undefined}
                      style={{ cursor: r.pieces.length > 1 || r.donePieces.length > 0 ? 'pointer' : undefined }}
                    >
                      <td>
                        <span
                          role="img"
                          /* สองสี: แดง = ต้องตาม (เสี่ยงสูง + จับตา) ตรงกับเลข "ต้องตาม" ด้านบน · title ยังบอกระดับละเอียด */
                          aria-label={r.risk === 'ok' ? t('ตามแผน') : t('ต้องตาม')}
                          title={r.risk === 'high' ? t('ต้องตาม · เสี่ยงสูง') : r.risk === 'medium' ? t('ต้องตาม · เหลือเผื่อน้อย') : t('ตามแผน')}
                          style={{
                            display: 'block', width: 8, height: 8, borderRadius: 99,
                            background: r.risk === 'ok' ? 'var(--success)' : 'var(--danger-chart)',
                          }}
                        />
                      </td>
                      <td>
                        <button
                          onClick={() => navigate(`/teacher/review?student=${r.student.id}`)}
                          title={t('ดูงานรายคน + คอมเมนต์')}
                          className="cellbtn"
                          style={{ background: 'none', border: 'none', textAlign: 'left', cursor: 'pointer' }}
                        >
                          {(() => {
                            const [fn, ln] = splitPersonName(personName(r.student));
                            return (
                              <div className="grpname">
                                {fn}
                                {ln && <div style={{ fontWeight: 500 }}>{ln}</div>}
                              </div>
                            );
                          })()}
                          <div className="mono" style={{ font: '400 9.5px var(--font-mono)', color: 'var(--text-faint)' }}>{r.student.code}</div>
                        </button>
                      </td>
                      <td>
                        <span
                          className="mono"
                          title={t('จบแล้ว {a} จากทั้งหมด {b} ชิ้นในมือ', { a: r.piecesDone, b: r.piecesTotal })}
                          style={{ font: '600 11.5px var(--font-mono)', color: r.piecesDone > 0 ? 'var(--success)' : 'var(--text-muted)' }}
                        >
                          {r.piecesDone}/{r.piecesTotal}
                        </span>
                      </td>
                      <td>
                        {main ? (
                          <div className="worknow">
                            {/* เลขเดียวพอ: แถบ = ผ่านแล้วกี่ขั้น (มี tooltip) · ข้อความ = กำลังทำขั้นไหน
                               เดิมมี "3/10" คู่กับ "CD-4" คนอ่านเห็นเลขชนกัน */}
                            <span className="worknow__type" style={{ color: workMeta(main).ink }}>{workLabel(main)}</span>
                            <span className="worknow__name">
                              {t('กำลังทำขั้น {n}', { n: Math.min(main.max, main.progression + 1) })} · {main.name}
                            </span>
                            {r.stuckPeriods >= 2 ? (
                              <span className="worknow__flag" style={{ color: 'var(--warning)' }}>{t('ติดมา {n} คาบ', { n: r.stuckPeriods })}</span>
                            ) : r.silentDays >= settings.stale ? (
                              <span className="worknow__flag" style={{ color: 'var(--danger)' }}>{t('เงียบ {n} วัน', { n: r.silentDays })}</span>
                            ) : (
                              <span className="worknow__ago">{main.days === 0 ? t('วันนี้') : t('{n} วันก่อน', { n: main.days })}</span>
                            )}
                            {(r.pieces.length > 1 || r.donePieces.length > 0) && (
                              /* หลอดจิ๋วชิ้นละหลอดแทน "+2 งาน · จบแล้ว 1" — ตัวเลขอยู่ในการ์ดตอนชี้ */
                              <span className="worknow__more worknow__minis" aria-label={[
                                r.pieces.length > 1 ? t('+{n} งาน', { n: r.pieces.length - 1 }) : '',
                                r.donePieces.length ? t('จบแล้ว {n}', { n: r.donePieces.length }) : '',
                              ].filter(Boolean).join(' · ')}>
                                {/* วงเล็กชิ้นละวงแทนหลอดจิ๋วที่อ่านยาก · วงเต็มแค่ไหน = ใกล้จบแค่ไหน · ติ๊กเขียว = จบแล้ว */}
                                {r.pieces.map((pc) => {
                                  const C = 2 * Math.PI * 7;
                                  const f = Math.max(0, Math.min(1, pc.progression / Math.max(1, pc.max)));
                                  return (
                                    <svg key={pc.id} viewBox="0 0 20 20" className="minring">
                                      <circle cx="10" cy="10" r="7" className="minring__track" />
                                      <circle cx="10" cy="10" r="7" className="minring__fill" stroke={typeMeta(pc.type).color} strokeDasharray={`${C * f} ${C}`} transform="rotate(-90 10 10)" />
                                    </svg>
                                  );
                                })}
                                {r.donePieces.map((pc) => (
                                  <svg key={pc.id} viewBox="0 0 20 20" className="minring">
                                    <circle cx="10" cy="10" r="8" fill="var(--success-tint)" />
                                    <path d="M6.5 10.2l2.3 2.3 4.7-4.8" fill="none" stroke="var(--success-dark)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                                  </svg>
                                ))}
                                <span>{open ? '▴' : '▾'}</span>
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="faint" style={{ font: '400 11px var(--font-body)' }}>{t('ไม่มีเคสในมือ')}</span>
                        )}
                      </td>
                    </tr>

                    {open &&
                      r.pieces.slice(1).map((pc) => (
                        <tr key={pc.id} className="subrow">
                          <td /><td /><td />
                          <td>
                            <div className="worknow">
                              <span className="worknow__type" style={{ color: workMeta(pc).ink }}>{workLabel(pc)}</span>
                              <span className="worknow__name" style={{ fontWeight: 400 }}>
                                {t('กำลังทำขั้น {n}', { n: Math.min(pc.max, pc.progression + 1) })} · {pc.name}
                              </span>
                              <span className="worknow__ago">{pc.days === 0 ? t('วันนี้') : t('{n} วันก่อน', { n: pc.days })}</span>
                            </div>
                          </td>
                        </tr>
                      ))}
                    {open &&
                      r.donePieces.map((pc) => (
                        <tr key={pc.id} className="subrow">
                          <td /><td /><td />
                          <td>
                            <div className="worknow">
                              <span className="worknow__type" style={{ color: workMeta(pc).ink }}>{workLabel(pc)}</span>
                              <span className="worknow__name" style={{ fontWeight: 400, color: 'var(--text-muted)' }}>{t('จบเคสแล้ว')} ✓</span>
                              <span className="worknow__ago">{pc.days === 0 ? t('วันนี้') : t('{n} วันก่อน', { n: pc.days })}</span>
                            </div>
                          </td>
                        </tr>
                      ))}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
          </>)}
          {view === 'table' && (() => {
            const r = peek && groupRisks.find((x) => x.student.id === peek.id);
            if (!peek || !r) return null;
            return (
              <div className="grpcard" role="tooltip" style={{ left: peek.x, top: peek.y, '--ax': `${peek.ax}px` } as React.CSSProperties}>
                <b>{personName(r.student)}</b>
                <small>{t('งานในมือ {a} ชิ้น · จบแล้ว {b}', { a: r.pieces.length, b: r.donePieces.length })}</small>
                {r.pieces.map((pc, i) => (
                  <span className="grpcard__pc" key={pc.id} style={{ '--k': i } as React.CSSProperties}>
                    <span style={{ color: '#9db4ff' }}>{workLabel(pc)}</span>
                    <span className="grpcard__tr"><i style={{ width: `${Math.round((pc.progression / Math.max(1, pc.max)) * 100)}%` }} /></span>
                    <span className="grpcard__d">{pc.days === 0 ? t('วันนี้') : t('{n} วัน', { n: pc.days })}</span>
                  </span>
                ))}
                {r.donePieces.map((pc, i) => (
                  <span className="grpcard__pc" key={pc.id} style={{ '--k': r.pieces.length + i } as React.CSSProperties}>
                    <span style={{ color: '#6ce9a6' }}>{workLabel(pc)}</span>
                    <span className="grpcard__tr"><i style={{ width: '100%', background: '#12b76a' }} /></span>
                    <span className="grpcard__d">{t('จบเคสแล้ว')}</span>
                  </span>
                ))}
                {r.stuckPeriods >= 2 && <small className="grpcard__warn">{t('ติดมา {n} คาบ', { n: r.stuckPeriods })}</small>}
                {r.risk !== 'ok' && <small>{t(r.reason)}</small>}
              </div>
            );
          })()}
        </div>}

        <div className="panel" style={{ marginTop: 16 }}>
          <h3>{t('เปรียบเทียบกลุ่มกับค่าเฉลี่ยชั้นปี')}</h3>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(290px, 100%), 1fr))', gap: 26, alignItems: 'start', marginTop: 8 }}>
            <DivergingBars
              axes={groupProfile}
              reference={cohortProfile}
              label={`${t('กลุ่ม')} ${groupShort(group)}`}
              referenceLabel={t('ค่าเฉลี่ยทั้งชั้นปี')}
            />
            <div>
              <div style={{ font: '600 12.5px var(--font-head)', marginBottom: 2 }}>{t('รายคนในกลุ่ม')}</div>
              <Heatmap rows={heat} />
            </div>
          </div>
        </div>
      </main>
    </TeacherShell>
  );
}
