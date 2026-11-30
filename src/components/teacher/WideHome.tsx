import { CaretRight, Tooth } from '@phosphor-icons/react';
import { CRITERIA, MAX_TOTAL, missingCriteria } from '../../domain/checkin';
import { typeMeta } from '../../domain/catalog';
import type { StudentSummary } from '../../domain/aggregate';
import type { CheckIn } from '../../domain/types';
import type { TodaySummary } from '../../domain/today';
import { usePhotos, usePhotoSrc } from '../../hooks/data';
import { useEvalDrafts } from '../../hooks/useEvalDrafts';
import { useState } from 'react';
import { PendingSheet } from './PendingSheet';
import { thaiShort, toISODate } from '../../lib/date';
import { t } from '../../lib/i18n';
import { waitReasonLabel } from '../../lib/waitReason';

/**
 * หน้าแรกอาจารย์จอกว้าง (iPad / คอม) — ฟีดแบบ IG
 *   คอลัมน์กลาง: แผงน้ำเงิน "n คนรอประเมิน + เริ่มประเมิน" แล้วการ์ดหนึ่งใบต่อคนที่รอ
 *     รูปงานขึ้นเป็นภาพเล็กมุมขวาเฉพาะคาบที่แนบรูปมา (ส่วนใหญ่ไม่แนบ จึงไม่มีกรอบรูปว่าง)
 *   คอลัมน์ขวา (คอม): ตัวเลขกลุ่ม · นศ. ในกลุ่ม · ประเมินแล้วล่าสุด · อยู่ step เดิมมาสักพัก
 * ตัวเลขทุกตัวมาจาก todaySummary ชุดเดียวกับหน้าแรกมือถือ (นับเฉพาะกลุ่มที่ดูอยู่)
 */
export function WideHome({
  name, teacherId, group, groupLine, summary, members, doneThisYear, doneTarget, percent,
  checkinOf, patientText, studentName, studentCode,
  onStart, onOpenEval, onOpenStudent, onOpenRevise, onOpenGroup,
}: {
  name: string;
  teacherId: string | undefined;
  group: string;
  /** "กลุ่ม PT7 · ปี 5" */
  groupLine: string;
  summary: TodaySummary;
  members: StudentSummary[];
  doneThisYear: number;
  doneTarget: number;
  percent: number;
  /** คาบรอประเมินล่าสุดของคนนั้น */
  checkinOf: (studentId: string) => CheckIn | undefined;
  /** บรรทัดผู้ป่วยตามระดับปิดบังของหน้าประเมิน · null = ไม่แสดง */
  patientText: (c: CheckIn) => string | null;
  studentName: (id: string) => string;
  studentCode: (id: string) => string;
  onStart: () => void;
  onOpenEval: (studentId: string) => void;
  onOpenStudent: (studentId: string) => void;
  onOpenRevise: (checkinId: string, studentId: string) => void;
  onOpenGroup: () => void;
}) {
  /* คะแนนที่ให้ค้างไว้ในหน้าประเมิน (ยังไม่บันทึก) — ชุดเดียวกับหน้าประเมิน การ์ดจึงบอก "ให้แล้ว 2 จาก 8 ข้อ" ได้ */
  const [drafts] = useEvalDrafts(teacherId, group);
  /* ปุ่มบนแผงน้ำเงินเปิดรายชื่อคนที่รอก่อน — ยังไม่พาเข้าหน้าให้คะแนน */
  const [listOpen, setListOpen] = useState(false);
  const pend = summary.pendingList;
  const now = new Date();
  const stuck = summary.staleList.slice(0, 4);
  const waiting = summary.waitingList.slice(0, 2);
  const done = summary.evaluatedList.slice(0, 3);
  const ranked = [...members].sort((a, b) => a.percent - b.percent);

  return (
    <main className="main igh">
      <div className="igh__col">
        <section className="igh__hero" aria-label={t('สรุปวันนี้')}>
          <div className="igh__herotx">
            {pend.length ? (
              <div className="igh__big"><b>{pend.length}</b><span>{t('คนรอประเมิน')}</span></div>
            ) : (
              <div className="igh__big"><span>{t('ประเมินครบแล้ว')}</span></div>
            )}
            <span className="igh__date">
              {groupLine}
              {pend.length > 0 && ` · ${summary.oldestPendingDate && summary.oldestPendingDate < toISODate(now)
                ? t('เก่าสุด {d}', { d: thaiShort(summary.oldestPendingDate) })
                : t('เป็นคาบวันนี้ทั้งหมด')}`}
            </span>
          </div>
          {pend.length > 0 && (
            <button className="igh__start" onClick={() => setListOpen(true)} aria-haspopup="dialog" aria-expanded={listOpen}>
              {t('เริ่มประเมิน')} <CaretRight size={18} weight="bold" />
            </button>
          )}
        </section>

        {pend.length === 0 && (
          <div className="igh__card igh__none">
            <b>{t('ไม่มีงานรอประเมินแล้ว')}</b>
            <span>{t('คาบที่ นศ. เช็คอินใหม่จะขึ้นที่นี่')}</span>
          </div>
        )}

        {pend.map((p) => {
          const c = checkinOf(p.studentId);
          const got = c ? CRITERIA.length - missingCriteria(drafts[c.id]).length : 0;
          const pt = c ? patientText(c) : null;
          const [first, ...rest] = p.activities;
          return (
            <article key={p.studentId} className="igh__card igh__post">
              <div className="igh__pg">
                <div className="igh__pl">
                  <div className="igh__ph">
                    <b>{studentName(p.studentId)}</b>
                    <span>
                      {studentCode(p.studentId)}
                      {' · '}{t('เช็คอิน {d}', { d: thaiShort(p.latestDate) })}
                      {c?.checkinAt ? ` · ${c.checkinAt}` : ''}
                    </span>
                  </div>
                  <p className="igh__pb">
                    {first ? <b>{t(first)}</b> : <b>{t('ยังไม่ระบุกิจกรรม')}</b>}
                    {rest.length > 0 && ` · ${rest.map((a) => t(a)).join(' · ')}`}
                    {pt && <><br />{pt}</>}
                  </p>
                </div>
                <PostThumb studentId={p.studentId} date={p.latestDate} onOpen={() => onOpenStudent(p.studentId)} />
              </div>
              <div className="igh__actions">
                <button className="igh__btn igh__btn--pri" onClick={() => onOpenEval(p.studentId)}>
                  {got > 0 ? t('ให้คะแนนต่อ') : t('ประเมิน')}
                </button>
                <button className="igh__btn igh__btn--sec" onClick={() => onOpenStudent(p.studentId)}>{t('ดูเคส')}</button>
                <span className="igh__r">
                  {p.count > 1 ? t('รอ {n} คาบ', { n: p.count }) : null}
                  {p.count > 1 && got > 0 ? ' · ' : null}
                  {got > 0 ? t('ให้แล้ว {a} จาก {b} ข้อ', { a: got, b: CRITERIA.length }) : null}
                </span>
              </div>
            </article>
          );
        })}
      </div>

      {listOpen && pend.length > 0 && (
        <PendingSheet pend={pend} subtitle={groupLine} studentName={studentName} studentCode={studentCode}
          onPick={(id) => { setListOpen(false); onOpenEval(id); }}
          onQueue={() => { setListOpen(false); onStart(); }}
          onClose={() => setListOpen(false)} />
      )}

      <aside className="igh__side">
        <div className="igh__me">
          <b>{name || t('อาจารย์')}</b>
          <span>{groupLine}</span>
        </div>
        <div className="igh__nums">
          <div><b>{pend.length}</b><span>{t('รอประเมิน')}</span></div>
          <div><b>{doneThisYear}<small>/{doneTarget}</small></b><span>{t('จบเคสปีนี้')}</span></div>
          <div><b>{percent}%</b><span>{t('ความคืบหน้า')}</span></div>
        </div>

        <div className="igh__sh"><b>{t('นศ. ในกลุ่ม')}</b><button onClick={onOpenGroup}>{t('ดูทั้งหมด')}</button></div>
        {ranked.map((s) => (
          <button key={s.student.id} className="igh__srow" onClick={() => onOpenStudent(s.student.id)}>
            <span className="igh__st">
              <b>{studentName(s.student.id)}</b>
              <span>{t('เกณฑ์สะสม {a}/{b}', { a: s.reqDone, b: s.reqTotal })}</span>
            </span>
            <span className="igh__v">{s.percent}%<span className="igh__bar"><i style={{ width: `${Math.min(100, s.percent)}%` }} /></span></span>
          </button>
        ))}

        {done.length > 0 && (
          <>
            <div className="igh__sh igh__sh--gap"><b>{t('ประเมินแล้วล่าสุด')}</b><span>{t('แตะ = แก้คะแนน')}</span></div>
            {done.map((d) => (
              <button key={d.checkinId} className="igh__srow" onClick={() => onOpenRevise(d.checkinId, d.studentId)}>
                <span className="igh__st">
                  <b>{studentName(d.studentId)}</b>
                  <span>{d.activities.length ? d.activities.map((a) => t(a)).join(' · ') : thaiShort(d.date)}</span>
                </span>
                <span className="igh__v">{d.total}<small>/{MAX_TOTAL}</small></span>
              </button>
            ))}
          </>
        )}

        {(stuck.length > 0 || waiting.length > 0) && (
          <div className="igh__quiet">
            <div className="igh__sh"><b>{t('อยู่ step เดิมมาสักพัก')}</b></div>
            {stuck.map((s) => (
              <button key={s.workId} className="igh__srow" onClick={() => onOpenStudent(s.studentId)}>
                <span className="igh__st">
                  <b>{studentName(s.studentId)}</b>
                  <span>{typeMeta(s.type).short} · step {s.progression}/{s.max}</span>
                </span>
              </button>
            ))}
            {waiting.map((w) => (
              <button key={w.workId} className="igh__srow" onClick={() => onOpenStudent(w.studentId)}>
                <span className="igh__st">
                  <b>{studentName(w.studentId)}</b>
                  <span>{typeMeta(w.type).short} · {waitReasonLabel(w.reason)}</span>
                </span>
              </button>
            ))}
          </div>
        )}
      </aside>
    </main>
  );
}

/** รูปงานของคาบนั้น (รูปที่แนบในวันเดียวกัน) — ไม่มีรูป = ไม่วาดอะไรเลย */
function PostThumb({ studentId, date, onOpen }: { studentId: string; date: string; onOpen: () => void }) {
  const photos = usePhotos(studentId).filter((ph) => toISODate(new Date(ph.createdAt)) === date);
  const srcs = usePhotoSrc(photos.slice(0, 1));
  if (photos.length === 0) return null;
  const src = srcs.get(photos[0].id);
  return (
    <button className="igh__thumb" onClick={onOpen} aria-label={t('ดูรูปงาน {n} รูป', { n: photos.length })}>
      {src ? <img src={src} alt="" /> : <Tooth size={36} aria-hidden />}
      {photos.length > 1 && <span className="igh__more">+{photos.length - 1}</span>}
    </button>
  );
}
