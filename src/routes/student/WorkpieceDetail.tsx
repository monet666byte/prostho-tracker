import { ArrowLeft, CameraPlus, Check, CheckCircle, Circle, CircleDashed, Images, MinusCircle, SealCheck } from '@phosphor-icons/react';
import { useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { HERO, backWithHero } from '../../lib/caseHero';
import { PendingBadge, PhotoSlot, SelfBadge } from '../../components/ui/Bits';
import { ConfirmSheet } from '../../components/student/ConfirmSheet';
import { recordStepLabel } from '../../components/student/stepLabel';
import { PlainShell } from '../../components/student/Shell';
import { usePhotoAttach } from '../../components/student/usePhotoAttach';
import { typeMeta, workLabel } from '../../domain/catalog';
import {
  activeStepGroup, maxProgression, nextProc, progression, requirementFlag, stepGroups, isReturned, stepFraction } from '../../domain/rules';
import { useLastStepDate, usePatientNamesOn, usePending, usePhotoSrc, useWorkpiece, useWorkpiecePhotos } from '../../hooks/data';
import { patientTitle } from '../../lib/privacy';
import { setMinimumRequirement, setWorkpieceReturned } from '../../data/repo';
import { thaiShort } from '../../lib/date';
import { t, tSexAge } from '../../lib/i18n';
import { currentActor, useApp } from '../../store/app';

export default function WorkpieceDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const w = useWorkpiece(id);
  const namesOn = usePatientNamesOn();
  const pending = usePending();
  const { openSheet, showToast, touch } = useApp();
  // step ที่ผู้ใช้กดกางดูเอง (นอกเหนือจาก step ที่กำลังทำซึ่งกางอยู่แล้ว)
  const [openStep, setOpenStep] = useState<number | null>(null);
  // ต้องเรียกก่อน early return ด้านล่าง — กฎของ hook
  const attach = usePhotoAttach(id);
  const shots = useWorkpiecePhotos(id);
  const shotSrcs = usePhotoSrc(shots);

  /* คืนเคส — เคสที่คนไข้ไม่มาต่อ/ยกเลิก นักศึกษากดเองได้
     ⚠️ hook ต้องอยู่เหนือ early return ด้านล่าง (กฎของ hook — เคยพลาดตรงนี้จนหน้าเปล่า) */
  const [askReturn, setAskReturn] = useState(false);
  const [returnNote, setReturnNote] = useState('');
  const savingReturn = useRef(false);
  const lastStepDate = useLastStepDate(w);

  if (!w) return <PlainShell><div style={{ padding: 24 }}>{t('ไม่พบชิ้นงานนี้')}</div></PlainShell>;

  async function confirmReturn(flag: boolean) {
    if (!w || savingReturn.current) return;
    savingReturn.current = true;
    try {
      await setWorkpieceReturned(w.id, flag, returnNote, currentActor());
      setAskReturn(false);
      setReturnNote('');
      touch();
      showToast({
        message: flag ? t('คืนเคสแล้ว — ไม่นับเป็นงานที่กำลังทำ') : t('เอาเคสกลับมาทำต่อแล้ว'),
        tone: flag ? 'warning' : 'success',
      });
    } finally {
      savingReturn.current = false;
    }
  }



  /* นับ/ไม่นับเข้าเกณฑ์ — ภาคให้ทั้งนักศึกษาและอาจารย์เปลี่ยนได้ · ทุกครั้งลง audit (setMinimumRequirement) */
  async function toggleRequirement() {
    if (!w) return;
    const on = !w.minimumRequirement;
    await setMinimumRequirement(w.id, on, currentActor());
    touch();
    showToast({ message: on ? t('ตั้งให้นับเข้าเกณฑ์แล้ว') : t('ตั้งให้ไม่นับเข้าเกณฑ์แล้ว'), tone: 'success' });
  }

  const meta = typeMeta(w.type);
  const groups = stepGroups(w);
  const prog = progression(w);
  const max = maxProgression(w);
  const next = nextProc(w);
  const lastDoneIndex = groups.map((x) => x.state).lastIndexOf('done');
  // เส้น step หมุดสามตัวแบบหน้าแรก (เริ่ม · ตอนนี้ · ปิดเคส)
  const active = activeStepGroup(w);
  const nowProg = active ? active.progression : Math.max(prog, 0);
  const startG = groups[0];
  const endG = groups[groups.length - 1];
  const at = (p: number) => `${(p / Math.max(1, max)) * 100}%`;
  const tight = (p: number) => Math.abs(p - nowProg) / Math.max(1, max) < 0.2;

  const footer = (
    <div className="footer">
      {next ? (
        <>
          {/* ตัดบรรทัด "ถัดไป: …" — ซ้ำกับขั้นที่ไฮไลต์บนเส้นทาง (mock 4A) */}
          <button
            className={`btn${next.progression >= max ? ' btn--success' : ''}`}
            style={{ height: 58, borderRadius: 16 }}
            onClick={() => openSheet(w.id)}
          >
            <CheckCircle size={20} weight="fill" />
            {/* ชื่อขั้นสุดท้ายไม่ใช่ "Completion of case" ทุกประเภท — Recall จบที่ "Completion of recall"
                เขียนชื่อขั้นจริงต่อท้าย ปุ่มจะตรงกับบรรทัดที่อยู่เหนือมันเสมอ */}
            {next.progression >= max ? `${t('ปิดเคส')} · ${next.name}` : recordStepLabel(next.name)}
          </button>
        </>
      ) : (
        <div
          style={{
            display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, height: 52,
            borderRadius: 14, background: 'var(--success-tint)', color: 'var(--success-dark)',
            font: '600 13.5px var(--font-body)',
          }}
        >
          <SealCheck size={19} weight="fill" />
          {/* เดิมขึ้น "นับเข้าเกณฑ์" ทุกเคสที่จบ รวมเคสที่ปิดสวิตช์ */}
          {requirementFlag(w) === 'on' ? t('จบเคสแล้ว · นับเข้าเกณฑ์') : t('จบเคสแล้ว')}
        </div>
      )}
      <div style={{ display: 'flex', gap: 9, marginTop: 8 }}>
        {attach.input}
        <button className="btn btn--sec" disabled={attach.busy} onClick={attach.open}>
          <CameraPlus size={16} /> {attach.busy ? t('กำลังย่อรูป…') : t('แนบรูป')}
        </button>
        {/* เดิมป้ายเขียน "บันทึกโน้ต" แต่หน้า photos ไม่มีช่องโน้ต — ป้ายต้องตรงกับของจริง
            (ระบบโน้ตต่อเคสยังไม่ทำ ถ้าจะทำค่อยแยกปุ่มใหม่) */}
        <button className="btn btn--sec" onClick={() => navigate('/app/photos')}>
          <Images size={16} /> {t('คลังรูปงาน')}
        </button>
      </div>
      <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
        {requirementFlag(w) !== 'never' && !isReturned(w) && (
          <button
            className="btn btn--ghost"
            style={{ flex: 1, height: 40, fontSize: 12, color: 'var(--text-muted)' }}
            onClick={() => void toggleRequirement()}
          >
            {w.minimumRequirement ? t('ไม่นับเคสนี้เข้าเกณฑ์') : t('นับเคสนี้เข้าเกณฑ์')}
          </button>
        )}
        <button
          className="btn btn--ghost"
          style={{ flex: 1, height: 40, fontSize: 12, color: isReturned(w) ? 'var(--success-dark)' : 'var(--danger)' }}
          onClick={() => (isReturned(w) ? void confirmReturn(false) : setAskReturn(true))}
        >
          {isReturned(w) ? t('เอาเคสกลับมาทำต่อ') : t('คืนเคสนี้')}
        </button>
      </div>
    </div>
  );

  return (
    <PlainShell
      footer={footer}
      overlay={<>
        <ConfirmSheet />
        {askReturn && (
          <div className="backdrop" onClick={() => setAskReturn(false)}>
            <div
              className="sheet"
              role="dialog"
              aria-modal="true"
              aria-labelledby="return-sheet-title"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="grabber" />
              <h3 className="h3" id="return-sheet-title">{t('คืนเคสนี้?')}</h3>
              <p style={{ margin: '4px 0 12px', font: '400 12px/1.6 var(--font-body)', color: 'var(--text-muted)' }}>
                {t('ใช้เมื่อผู้ป่วยไม่มาต่อ / ยกเลิกการรักษา — เคสจะยังอยู่ในรายการแบบขีดฆ่า และไม่ถูกนับเป็นงานที่กำลังทำ · กดกลับมาทำต่อได้ทีหลัง')}
              </p>
              <label className="field">
                <span style={{ font: '600 11.5px var(--font-body)', color: 'var(--text-secondary)' }}>{t('เหตุผล (ไม่บังคับ)')}</span>
                {/* ไม่ใส่ autoFocus — บนมือถือคีย์บอร์ดเด้งทันทีแล้วบังคำอธิบาย+ปุ่มยืนยัน ทั้งที่ช่องนี้ไม่บังคับ */}
                <input
                  className="input"
                  placeholder={t('เช่น ผู้ป่วยไม่สะดวกมาต่อ · ต้องรักษารากเพิ่ม')}
                  value={returnNote}
                  onChange={(e) => setReturnNote(e.target.value)}
                />
              </label>
              <button className="btn" style={{ height: 50, marginTop: 14, background: 'var(--danger)' }} onClick={() => void confirmReturn(true)}>
                {t('ยืนยันคืนเคส')}
              </button>
              <button className="btn btn--sec" style={{ height: 44, marginTop: 8 }} onClick={() => setAskReturn(false)}>{t('ยกเลิก')}</button>
            </div>
          </div>
        )}
      </>}
    >
      {/* หัวหน้าเป็นแผงน้ำเงินแบบเดียวกับหน้าแรก — เลข step ตัวเล็กลง (ผู้ใช้ขอ) ให้ตาไปที่ขั้นย่อยในไทม์ไลน์ก่อน */}
      {/* view-transition-name ตรงกับการ์ดหน้าแรก (lib/caseHero.ts) — แตะชื่อบนการ์ดแล้วการ์ดขยายมาเป็นหัวนี้ ย้อนกลับก็หดคืน */}
      <header className="s-header pagepanel" style={{ viewTransitionName: HERO.card }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <button className="iconbtn iconbtn--plain" onClick={() => backWithHero(() => navigate(-1))} aria-label={t('ย้อนกลับ')}>
            <ArrowLeft size={17} />
          </button>
          <h1 style={{ flex: 1, minWidth: 0, margin: 0, font: '700 20px/1.3 var(--font-head)', color: '#fff', viewTransitionName: HERO.name }}>{patientTitle(w.patient, namesOn, t)}</h1>
        </div>

        <div className="detailpanel__meta">
          <span className="dot" style={{ background: meta.color, marginRight: 6 }} />
          {workLabel(w)}
          {w.arch ? ` · ${w.arch === 'upper' ? 'Upper' : 'Lower'}` : ''}
          {w.tooth ? ` · ${t('ซี่')} ${w.tooth}` : ''}
          {w.kennedy ? ` · ${w.kennedy}` : ''}
          {namesOn ? <>{' · '}<b>HN {w.patient.hn}</b></> : <>{' · '}{tSexAge(w.patient.sexAge)}</>}
          {' · '}{t('รับเคส')} {thaiShort(w.acceptedDate)}
        </div>
        {/* ป้ายอ่านจาก requirementFlag ตัวเดียวกับที่นับช่องเกณฑ์ — ป้าย "นับ" ตรงกับที่นับจริงเสมอ
            ป้าย "ไม่นับ" ต้องเห็นชัด: เดิมปิดสวิตช์ตอนเปิดเคสแล้วไม่มีอะไรบอก จบเคสแล้วเลขเกณฑ์ไม่ขึ้นโดยไม่รู้ว่าทำไม */}
        {(requirementFlag(w) !== 'never' || pending.has(w.id)) && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 3, flexWrap: 'wrap' }}>
            {requirementFlag(w) === 'on' && (
              <span className="detailpanel__req">
                <SealCheck size={13} weight="fill" /> {t('นับ minimum requirement')}
              </span>
            )}
            {requirementFlag(w) === 'off' && (
              <span className="detailpanel__req detailpanel__req--off">
                <MinusCircle size={13} weight="bold" /> {t('ไม่นับเข้าเกณฑ์')}
              </span>
            )}
            {pending.has(w.id) && <PendingBadge />}
          </div>
        )}

        <div className="detailpanel__step" style={{ viewTransitionName: HERO.step }}>Step {nowProg} <span>/ {max}</span></div>
        <div className="hp__track" aria-hidden style={{ viewTransitionName: HERO.track }}>
          <span className="hp__rail" />
          <span className="hp__fill" style={{ width: `${stepFraction(w) * 100}%` }} />
          {startG && startG.progression !== nowProg && (
            <span className={`hp__node hp__node--done${tight(startG.progression) ? ' is-tight' : ''}`} style={{ left: at(startG.progression) }}>
              <span className="hp__dot" /><span className="hp__lbl">{t('เริ่ม')}</span>
            </span>
          )}
          <span className="hp__node hp__node--now is-sel" style={{ left: at(nowProg) }}>
            <span className="hp__dot" /><span className="hp__lbl">{next ? t('ตอนนี้') : t('ปิดเคส')}</span>
          </span>
          {endG && endG.progression !== nowProg && (
            <span className={`hp__node hp__node--todo${tight(endG.progression) ? ' is-tight' : ''}`} style={{ left: at(endG.progression) }}>
              <span className="hp__dot" /><span className="hp__lbl">{t('ปิดเคส')}</span>
            </span>
          )}
        </div>
      </header>

      <div className="tl tl--stagger" style={{ paddingTop: 16 }}>
        {groups.map((g, gi) => {
          const first = g.procs[0];
          const extra = g.procs.length - 1;
          const passedDate = gi === lastDoneIndex && lastStepDate ? thaiShort(lastStepDate) : null;
          const expanded = g.state === 'active' || openStep === g.progression;
          return (
            <div className="tl__item" key={g.progression} style={{ '--i': gi } as React.CSSProperties}>
              <div className="tl__rail">
                <span className={`tl__dot tl__dot--${g.state}`}>
                  {g.state === 'done' ? <Check size={14} weight="bold" /> : g.progression}
                </span>
                {gi < groups.length - 1 && <span className={`tl__line${g.state === 'done' ? ' tl__line--done' : ''}`} />}
              </div>

              <div className="tl__body">
                {/* V1: แถวเดียวจบ — สถานะบอกด้วยสีจุด+น้ำหนักตัวอักษรแทนบรรทัดคำอธิบาย

                    เหลือวันที่เฉพาะขั้นที่ผ่านล่าสุด · จำนวนขั้นย่อยย่อเป็น ×N */}
                <button
                  aria-expanded={expanded}
                  onClick={() => setOpenStep(openStep === g.progression ? null : g.progression)}
                  style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap', width: '100%', textAlign: 'left' }}
                >
                  <span className={`tl__title tl__title--${g.state}`}>
                    {first.name}
                    {extra > 0 && <span className="tl__count">×{extra + 1}</span>}
                  </span>
                  {/* ชิปม่วง "ทำเอง" → ตัวอักษรม่วงเล็ก · ตัดลูกศรท้ายแถว (แตะแถวยังกางขั้นย่อยได้) */}
                  {g.hasSelf && <span className="tl__self">{t('ทำเอง')}</span>}
                  {passedDate && <span className="tl__date" style={{ marginLeft: 'auto' }}>{passedDate}</span>}
                </button>

                {expanded && (
                  <div className="tl__panel">
                    {g.procs.map((p) => {
                      const passed = w.procIndex >= p.index;
                      const isNext = w.procIndex + 1 === p.index;
                      return (
                        <div className="tl__proc" key={p.index}>
                          <span style={{ flex: 'none', marginTop: 1, display: 'grid' }}>
                            {passed ? (
                              <CheckCircle size={15} weight="fill" color="var(--success)" />
                            ) : isNext ? (
                              <CircleDashed size={15} color="var(--accent)" />
                            ) : (
                              <Circle size={15} color="var(--text-disabled)" />
                            )}
                          </span>
                          <span style={{ flex: 1, color: passed ? 'var(--text-faint)' : 'var(--text-secondary)' }}>
                            {p.name}
                          </span>
                          {p.selfPerformed && <SelfBadge compact />}
                        </div>
                      );
                    })}
                    {g.state === 'active' && (
                    <div style={{ display: 'flex', gap: 7, marginTop: 9 }}>
                      {shots.slice(0, 4).map((ph) => (
                        <PhotoSlot key={ph.id} src={shotSrcs.get(ph.id)} alt={ph.stepLabel} filled />
                      ))}
                      <button
                        className="dashed"
                        style={{ width: 52, height: 52, display: 'grid', placeItems: 'center', color: 'var(--accent)' }}
                        onClick={attach.open}
                        aria-label={t('เพิ่มรูป')}
                      >
                        <CameraPlus size={19} />
                      </button>
                    </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </PlainShell>
  );
}
