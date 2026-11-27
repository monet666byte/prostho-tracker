import { CaretRight, Kanban, Printer, Table } from '@phosphor-icons/react';
import type { ReactNode } from 'react';
import type { RiskRow } from '../../domain/analytics';
import { typeMeta, workLabel, workMeta } from '../../domain/catalog';
import type { TodaySummary } from '../../domain/today';
import { personName, t } from '../../lib/i18n';
import { waitReasonLabel } from '../../lib/waitReason';

/**
 * สรุปกลุ่มบนจอกว้าง (iPad / คอม) — หน้าตาชุดเดียวกับหน้าแรกฟีด
 *   หัว: บรรทัดเล็กบอกกลุ่ม/ที่ปรึกษา + ชื่อหน้าตัวใหญ่ · ตัวเลขสามตัวไม่มีกรอบ
 *   การ์ดตาราง: หนึ่งแถวต่อคน (งานที่กำลังทำ · ความคืบหน้า · จบเคส) แตะแถว = ตรวจงานรายคน
 *   ใต้ตาราง: เทียบกับค่าเฉลี่ยชั้นปี · อยู่ step เดิมมาสักพัก · รายคนในกลุ่ม (heatmap)
 * ตัวเลขทุกตัวมาจาก riskRows / summarizeGroups / todaySummary ตัวเดียวกับหน้าอื่น — หน้านี้แค่จัดวาง
 */
export function WideGroup({
  eyebrow, rows, percentOf, groupPercent, pendingPeople, doneThisYear, doneTarget, perYear,
  view, onView, board, compare, heatmap, summary, studentName, onOpenStudent, onEvaluate, onReport,
}: {
  eyebrow: string;
  rows: RiskRow[];
  /** % ความคืบหน้ารายคน (summarizeAll) — ตัวเดียวกับหน้าแรก */
  percentOf: (studentId: string) => number;
  groupPercent: number;
  pendingPeople: number;
  doneThisYear: number;
  doneTarget: number;
  perYear: number;
  view: 'table' | 'board';
  onView: (v: 'table' | 'board') => void;
  board: ReactNode;
  compare: ReactNode;
  heatmap: ReactNode;
  summary: TodaySummary | null;
  studentName: (id: string) => string;
  onOpenStudent: (id: string) => void;
  onEvaluate: () => void;
  onReport?: () => void;
}) {
  const stuck = summary?.staleList.slice(0, 5) ?? [];
  const waiting = summary?.waitingList.slice(0, 3) ?? [];
  return (
    <main className="main igg">
      <div className="igg__col">
        <div className="igg__title">
          <div>
            <div className="igg__kick">{eyebrow}</div>
            <h1>{t('สรุปกลุ่ม')}</h1>
          </div>
          <div className="igg__right">
            <div className="igg__seg" role="group" aria-label={t('มุมมอง')}>
              <button aria-pressed={view === 'table'} onClick={() => onView('table')}><Table size={15} weight="bold" />{t('ตาราง')}</button>
              <button aria-pressed={view === 'board'} onClick={() => onView('board')}><Kanban size={15} weight="bold" />{t('กระดาน')}</button>
            </div>
            {onReport && (
              <button className="igg__btn" onClick={onReport}><Printer size={16} />{t('รายงานประจำเดือน')}</button>
            )}
          </div>
        </div>

        <div className="igg__stats">
          <button onClick={onEvaluate} disabled={!pendingPeople}>
            <b>{pendingPeople}</b><span>{t('รอประเมิน')}</span>
          </button>
          <div>
            <b>{doneThisYear}<small> / {doneTarget}</small></b>
            <span>{t('จบเคสปีนี้')} · {t('เกณฑ์รายปี คนละ {n} ชิ้น', { n: perYear })}</span>
          </div>
          <div><b>{groupPercent}%</b><span>{t('ความคืบหน้าเฉลี่ย')}</span></div>
        </div>

        {view === 'board' ? (
          <section className="igg__card igg__pad">{board}</section>
        ) : (
          <section className="igg__card igg__tbl" aria-label={t('นักศึกษาในกลุ่ม')}>
            <div className="igg__tr igg__th" aria-hidden>
              <span /><span>{t('นักศึกษา')}</span><span>{t('งานที่กำลังทำ')}</span><span>{t('ความคืบหน้า')}</span>
              <span className="igg__num">{t('จบเคส')}</span><span />
            </div>
            {rows.length === 0 && <p className="igg__empty">{t('ยังไม่มีนักศึกษาในกลุ่มนี้')}</p>}
            {rows.map((r) => {
              const main = r.pieces[0];
              const pct = percentOf(r.student.id);
              return (
                <button key={r.student.id} className="igg__tr" onClick={() => onOpenStudent(r.student.id)}
                  title={t('ดูงานรายคน + คอมเมนต์')}>
                  <span className="igg__dot" data-risk={r.risk === 'ok' ? 'ok' : 'warn'}
                    role="img" aria-label={r.risk === 'ok' ? t('ตามแผน') : t('ต้องตาม')} />
                  <span className="igg__nm"><b>{personName(r.student)}</b><span>{r.student.code}</span></span>
                  <span className="igg__wk">
                    {main ? (
                      <>
                        <em style={{ color: workMeta(main).ink }}>{workLabel(main)}</em>
                        {' · '}{t('ขั้น {n}', { n: Math.min(main.max, main.progression + 1) })} {main.name}
                        {r.pieces.length > 1 && <small> {t('+{n} งาน', { n: r.pieces.length - 1 })}</small>}
                      </>
                    ) : <span className="igg__faint">{t('ไม่มีเคสในมือ')}</span>}
                  </span>
                  <span className="igg__pr"><span className="igg__bar"><i style={{ width: `${Math.min(100, pct)}%` }} /></span>{pct}%</span>
                  <span className="igg__num" title={t('จบแล้ว {a} จากทั้งหมด {b} ชิ้นในมือ', { a: r.piecesDone, b: r.piecesTotal })}>
                    {r.piecesDone}/{r.piecesTotal}
                  </span>
                  <CaretRight size={16} className="igg__chev" aria-hidden />
                </button>
              );
            })}
          </section>
        )}

        <div className="igg__two">
          <section className="igg__card igg__pad">
            <p className="igg__ch">{t('เปรียบเทียบกลุ่มกับค่าเฉลี่ยชั้นปี')}</p>
            {compare}
          </section>
          <section className="igg__card igg__pad">
            <p className="igg__ch">{t('อยู่ step เดิมมาสักพัก')}</p>
            <p className="igg__chs">{t('ไว้ดูเฉยๆ ไม่ใช่งานค้าง — ส่วนใหญ่มาจากนัดคนไข้')}</p>
            {stuck.length === 0 && waiting.length === 0 && <p className="igg__faint">{t('ไม่มีเคสที่อยู่ step เดิมนาน')}</p>}
            {stuck.map((s) => (
              <button key={s.workId} className="igg__drow" onClick={() => onOpenStudent(s.studentId)}>
                <span><b>{studentName(s.studentId)}</b><span>{typeMeta(s.type).short} · step {s.progression}/{s.max}</span></span>
                <CaretRight size={16} className="igg__chev" aria-hidden />
              </button>
            ))}
            {waiting.map((w) => (
              <button key={w.workId} className="igg__drow" onClick={() => onOpenStudent(w.studentId)}>
                <span><b>{studentName(w.studentId)}</b><span>{typeMeta(w.type).short} · {waitReasonLabel(w.reason)}</span></span>
                <CaretRight size={16} className="igg__chev" aria-hidden />
              </button>
            ))}
          </section>
        </div>

        <section className="igg__card igg__pad igg__heat">
          <p className="igg__ch">{t('รายคนในกลุ่ม')}</p>
          {heatmap}
        </section>
      </div>
    </main>
  );
}
