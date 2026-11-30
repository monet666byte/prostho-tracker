import { CaretRight, X } from '@phosphor-icons/react';
import type { PendingPerson } from '../../domain/today';
import { thaiShort, toISODate } from '../../lib/date';
import { t } from '../../lib/i18n';

/**
 * แผ่นรายชื่อ "รอประเมิน" — เปิดจากปุ่มบนแผงน้ำเงินหน้าแรก (มือถือเลื่อนขึ้นจากล่าง · จอกว้างเป็นกล่องกลางจอ)
 * ให้อาจารย์เห็นก่อนว่าใครรอบ้าง แล้วเลือกคนเอง แทนการพาเข้าหน้าให้คะแนนคนแรกทันที
 * ลำดับเดียวกับ todaySummary.pendingList · วันที่สีส้ม = คาบค้างจากวันก่อน
 * ปุ่มล่าง "ประเมินเรียงตามคิว" = ทางเดิม (เข้าหน้าประเมินที่คนแรกของคิว)
 */
export function PendingSheet({ pend, subtitle, studentName, studentCode, onPick, onQueue, onClose }: {
  pend: PendingPerson[];
  /** "กลุ่ม PT7 · ปี 5" */
  subtitle: string;
  studentName: (id: string) => string;
  studentCode?: (id: string) => string;
  onPick: (studentId: string) => void;
  onQueue: () => void;
  onClose: () => void;
}) {
  const today = toISODate(new Date());
  return (
    <div className="tsheet tps" role="dialog" aria-modal="true" aria-label={t('รอประเมิน')}>
      <button className="tsheet__scrim" aria-label={t('ปิด')} onClick={onClose} />
      <div className="tsheet__body tps__body">
        <span className="tsheet__grab" aria-hidden />
        <div className="tsheet__head">
          <div className="tps__hd">
            <b>{t('รอประเมิน')}</b>
            <small>{t('{n} คน', { n: pend.length })} · {subtitle}</small>
          </div>
          <button className="tsheet__x" onClick={onClose} aria-label={t('ปิด')}><X size={16} weight="bold" /></button>
        </div>
        <p className="tps__hint">{t('แตะชื่อ = ประเมินคนนั้น')}</p>
        <div className="tps__list">
          {pend.map((p) => {
            const code = studentCode?.(p.studentId);
            return (
              <button key={p.studentId} className="tps__row" onClick={() => onPick(p.studentId)}>
                <span className="tps__dot" aria-hidden />
                <span className="tps__who">
                  <b>{studentName(p.studentId)}{code && <span className="mono">{code}</span>}</b>
                  <small>
                    {p.activities.length ? p.activities.map((a) => t(a)).join(' · ') : t('ยังไม่ระบุกิจกรรม')}
                    {' · '}
                    {p.latestDate < today ? <em>{thaiShort(p.latestDate)}</em> : thaiShort(p.latestDate)}
                    {p.count > 1 && ` · ${t('รอ {n} คาบ', { n: p.count })}`}
                  </small>
                </span>
                <CaretRight size={18} className="tps__chev" aria-hidden />
              </button>
            );
          })}
        </div>
        <button className="tps__queue" onClick={onQueue}>{t('ประเมินเรียงตามคิว')}</button>
      </div>
    </div>
  );
}
