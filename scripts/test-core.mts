/**
 * โมดูลพื้นฐานที่ยังไม่เคยมีเทสต์เลย · รันด้วย `npm run test:core`
 *
 * ครอบ 5 ไฟล์: lib/privacy.ts · lib/date.ts · domain/cohort.ts · domain/checkin.ts · domain/cheer.ts
 *
 * ทำไมต้องมี: ห้าไฟล์นี้ตัวเล็กแต่อยู่ใต้ทุกอย่าง
 *   · privacy.ts  — ถ้าพัง = ชื่อ/HN ผู้ป่วยหลุดไปอยู่ในไฟล์ที่ส่งออกและใน audit log ที่ลบไม่ได้
 *   · date.ts     — ทุกตัวเลขที่แบ่งตาม "ปีการศึกษา" อ่านจากที่นี่ที่เดียว เพี้ยน 1 วันคือเพี้ยนทั้งปี
 *   · cohort.ts   — ชั้นปีเลื่อนเองทุก 1 มิ.ย. ถ้าคำนวณผิด นักศึกษาทั้งรุ่นหายจากหน้าอาจารย์
 *   · checkin.ts  — คะแนนในสมุดจริง สเกล 3/1/0 (ไม่มี 2) และคะแนนที่ถูกทับต้องไม่หายเงียบ
 *   · cheer.ts    — ข้อความบนหน้าแรกของนักศึกษา พูดผิดคือพูดถึงเคสที่เขาคืนไปแล้ว
 */
import {
  caseCode, identityLevelFor, maskedHn, maskedName, patientFirstName, patientLabel, patientTitle, patientWithHn,
  type IdentitySurface, type PatientLike,
} from '../src/lib/privacy.ts';
import {
  academicYear, clock, daysUntil, relative, thaiLong, thaiShort, toISODate, toSheetDate, weekMonday,
} from '../src/lib/date.ts';
import {
  CLINIC_LAST_YEAR, CLINIC_START_YEAR, cohortLabel, cohortOf, dtmuOf, entryYearFromClassYear,
  entryYearFromDtmu, isActiveStudent, isAlumni, isUpcoming, isWithinRetention, studentYear,
} from '../src/domain/cohort.ts';
import {
  ACTIVITIES, ACTIVITY_GROUPS, CRITERIA, MAX_TOTAL, groupSessionsByWork, isValidScore, queuePosition, lowestScore, sessionWork, lastFilledCheckIn, missingCriteria, returnFixed, returnOpen,
  returnReasonText, rubricText, scoreLevels, supersededBy, supersededTitle, totalScore,
  periodLabels, periodSummary, stepsOnDateFrom,
} from '../src/domain/checkin.ts';
import { cheerLine, dailyQuote } from '../src/domain/cheer.ts';
import { hasTeacherEvidence, procList } from '../src/domain/rules.ts';
import { homeSyncNotice, STUCK_AFTER_MS } from '../src/domain/syncNotice.ts';
import { readDefaultSettings } from './test-helpers.mts';
import type { CheckIn, Patient, ProgressUpdate, Settings, Workpiece, WorkpieceView, WorkType } from '../src/domain/types.ts';

let bad = 0;
const ok = (name: string, cond: boolean, extra: unknown = '') => {
  console.log((cond ? '✅ ' : '❌ ') + name + (extra !== '' ? '  → ' + String(extra) : ''));
  if (!cond) bad++;
};

const S: Settings = readDefaultSettings();

/* ═════════════════════════════════════════════════════════════════════════════
   ① lib/privacy.ts — ปิดบังตัวตนผู้ป่วย
   ═════════════════════════════════════════════════════════════════════════════ */
console.log('\n① privacy.ts — รหัสเคสและการปิดบัง');

const pt: PatientLike = { id: 'pt-a', name: 'สมชาย ใจดี', hn: 'DEMO-0142' };

ok('รหัสเคสคงที่ เรียกกี่ครั้งก็ได้ค่าเดิม', caseCode(pt.id) === caseCode(pt.id), caseCode(pt.id));
ok('รูปแบบ PT-XXXXX จากตัวอักษรที่ไม่กำกวม (ไม่มี I L O U)',
  /^PT-[0-9ABCDEFGHJKMNPQRSTVWXYZ]{5}$/.test(caseCode(pt.id)), caseCode(pt.id));

/* caseCode() ต้องอ่านแค่ id เท่านั้น ไม่แอบอ่านชื่อหรือ HN
   (ส่วนที่ว่า id ของผู้ป่วยนำเข้า *ถูกสร้าง* จาก HN เป็นคนละเรื่อง — ดูบล็อกข้างล่าง) */
{
  const a = patientLabel({ id: 'pt-a', name: 'สมชาย ใจดี', hn: 'HN-1' }, 'code').name;
  const b = patientLabel({ id: 'pt-a', name: 'สมหญิง ใจงาม', hn: 'HN-9999' }, 'code').name;
  ok('id เดียวกัน แต่คนละชื่อคนละ HN → ต้องได้รหัสเดียวกัน (รหัสไม่ได้อ่านสองช่องนั้น)', a === b, `${a} vs ${b}`);
}
ok('id ต่างกันเล็กน้อยต้องได้รหัสต่างกัน (ไม่ใช่แค่ต่อท้าย)',
  new Set(['pt-a', 'pt-b', 'pt-c', 'pt-1', 'pt-2'].map(caseCode)).size === 5);

/* วัดอัตราชนจริงด้วย id รูปแบบเดียวกับของจริง (p-imp-<hash> จาก sheetImport + pt-<n> จากในแอป)
   ทั้งภาคมีผู้ป่วยหลักพัน — ที่ 2,000 รหัส ถ้าชนเกิน 5 คู่ แปลว่าการกระจายแย่กว่าที่ควรมาก
   (ค่าคาดหวังตามทฤษฎีที่ 32^5 ช่อง ≈ 0.06 คู่) */
{
  const ids: string[] = [];
  for (let i = 0; i < 1000; i++) ids.push(`p-imp-${(i * 2654435761 % 4294967296).toString(36)}`);
  for (let i = 0; i < 1000; i++) ids.push(`pt-${i}`);
  const codes = ids.map(caseCode);
  const collisions = ids.length - new Set(codes).size;
  ok('รหัสเคส 2,000 ใบ ชนกันไม่เกิน 5 คู่', collisions <= 5, `ชน ${collisions} คู่`);
}

/* ── ข้อจำกัดที่รู้ตัว: ผู้ป่วยที่นำเข้าจากชีต รหัสเคสคำนวณย้อนได้ ─────────────
   sheetImport.patientId() = `p-imp-<FNV1a(รหัสนักศึกษา|HN)>` ไม่มีความลับในสูตรเลย
   เทสต์นี้ "ปักหมุดของจริง" ไว้ ไม่ใช่รับรองว่ามันถูก — patientId ไม่ได้ export จึงเทียบผ่าน
   importSheetCsv ตัวจริง: ป้อนชีตหนึ่งแถวแล้วดูว่า id ที่ได้ตรงกับสูตร FNV ที่เขียนซ้ำไว้ตรงนี้
   วันที่ใครใส่ salt ของภาคเข้าไปตามแผน (README หัวข้อ PDPA ข้อ 11) ข้อแรกข้างล่างจะตกทันที
   ให้กลับมาแก้ทั้งเทสต์และหัวไฟล์ privacy.ts
   ⚠️ ห้าม "แก้เทสต์ให้ผ่าน" เฉย ๆ — มันคือสัญญาณว่าคำอธิบายเรื่องความเป็นส่วนตัวเปลี่ยนไปแล้ว */
{
  const fnv = (str: string) => {
    let h = 0x811c9dc5;
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
    return h.toString(36);
  };
  const importedId = (studentId: string, hn: string) => `p-imp-${fnv(`${studentId}|${hn}`)}`;
  const { importSheetCsv } = await import('../src/lib/sheetImport.ts');
  const header = "No.,Patient's Name-Surname,HN,Prosthodontic work,Accepted date,Minimum Req,Step งานที่ผ่านแล้ว,0,1,2,3,4,5,6,7,8,9,10,Payment,หมายเหตุ / สถานะผู้ป่วย,วันที่บันทึกข้อมูล";
  const real = importSheetCsv([header, `1,นาย ก,66-01234,CD/- (Upper),5/6/69,Yes,,/,/,,,,,,,,,,ชำระแล้ว,,`].join('\n'), 'st-6504001');
  ok('id ผู้ป่วยที่ตัวนำเข้าจริงสร้าง = FNV1a(รหัส นศ.|HN) ไม่มี salt (ถ้าตกแปลว่าสูตรเปลี่ยน — อ่านคอมเมนต์ข้างบน)',
    real.patients[0]?.id === importedId('st-6504001', '66-01234'), `${real.patients[0]?.id} vs ${importedId('st-6504001', '66-01234')}`);
  const guessed = caseCode(importedId('st-6504001', '66-01234'));
  ok('⚠️ รหัสเคสของผู้ป่วยนำเข้า ยังคำนวณย้อนได้จาก (รหัส นศ. + HN) — ตามที่บันทึกไว้ใน README ข้อ 10',
    guessed === caseCode(importedId('st-6504001', '66-01234')) && /^PT-[0-9A-Z]{5}$/.test(guessed), guessed);
  ok('HN ต่างกันหนึ่งหลัก ได้รหัสคนละตัว (ยืนยันว่าตารางเทียบใช้ได้จริง)',
    caseCode(importedId('st-6504001', '66-01234')) !== caseCode(importedId('st-6504001', '66-01235')));
}

ok('ชื่อไทยย่อเหลืออักษรแรกของแต่ละคำ', maskedName('สมชาย ใจดี') === 'ส. ใ.', maskedName('สมชาย ใจดี'));
ok('ชื่อคำเดียวก็ย่อได้', maskedName('สมชาย') === 'ส.', maskedName('สมชาย'));
ok('ชื่อว่างไม่พ่นค่าประหลาด', maskedName('   ') === '—', maskedName('   '));
ok('HN ถูกปิดทั้งหมด ไม่โชว์ท้าย 4 ตัว', maskedHn('DEMO-0142') === '••••••', maskedHn('DEMO-0142'));
ok('HN ว่าง → ว่าง (ไม่ขึ้นจุดหลอกว่ามีข้อมูล)', maskedHn('') === '');

/* ด่านสุดท้าย: ป้ายระดับ code / initials ต้องไม่มีชื่อเต็มหรือ HN หลุดอยู่ในสตริงเลย */
for (const level of ['code', 'initials'] as const) {
  const label = patientLabel(pt, level);
  const blob = `${label.name} ${label.hn}`;
  ok(`ระดับ "${level}" ไม่มีชื่อเต็มหลุด`, !blob.includes(pt.name), blob);
  ok(`ระดับ "${level}" ไม่มี HN หลุด`, !blob.includes(pt.hn), blob);
}
ok('ระดับ "full" เห็นครบตามที่ตั้งใจ',
  patientLabel(pt, 'full').name === pt.name && patientLabel(pt, 'full').hn === pt.hn);

/* ═════════════════════════════════════════════════════════════════════════════
   ② lib/date.ts — วันที่และปีการศึกษา
   ═════════════════════════════════════════════════════════════════════════════ */
console.log('\n② date.ts — วันที่และปีการศึกษา');

/* ปีการศึกษาไทยเริ่ม 1 มิ.ย. — ขอบนี้คือที่มาของตัวเลขรายปีทั้งระบบ
   ⚠️ วันขึ้นปีเป็นสมมติฐานของเรา ยังไม่ยืนยันกับภาค (ถ้าภาคเคาะเป็นวันอื่น ต้องแก้ที่นี่ที่เดียว) */
ok('31 พ.ค. 2026 ยังเป็นปีการศึกษา 2568', academicYear('2026-05-31') === 2568, academicYear('2026-05-31'));
ok('1 มิ.ย. 2026 ขึ้นปีการศึกษา 2569', academicYear('2026-06-01') === 2569, academicYear('2026-06-01'));
ok('ก.พ. 2027 ยังอยู่ปีการศึกษา 2569', academicYear('2027-02-15') === 2569, academicYear('2027-02-15'));
ok('1 มิ.ย. 2027 ขึ้น 2570', academicYear('2027-06-01') === 2570, academicYear('2027-06-01'));

/* สตริงวันล้วนต้องถูกอ่านเป็นเวลาท้องถิ่น ไม่ใช่เที่ยงคืน UTC
   ถ้าอ่านเป็น UTC วันที่จะเลื่อนไปหนึ่งวันในโซนเวลาที่ติดลบ = ตัวเลขรายวันเพี้ยนทั้งแถบ */
ok('วันล้วนไม่เลื่อนวันตอนแปลงกลับ', toISODate('2026-06-01') === '2026-06-01', toISODate('2026-06-01'));
ok('วันล้วนไม่เลื่อนวันตอนหาวันจันทร์', weekMonday('2026-06-01') === '2026-06-01', weekMonday('2026-06-01'));
ok('วันอาทิตย์นับเป็นสัปดาห์ที่เริ่มวันจันทร์ก่อนหน้า',
  weekMonday('2026-06-07') === '2026-06-01', weekMonday('2026-06-07'));
ok('วันจันทร์ทั้งสัปดาห์ให้คีย์เดียวกัน',
  new Set(['2026-06-01', '2026-06-03', '2026-06-07'].map(weekMonday)).size === 1);

/* วันที่พังต้องไม่พ่น "NaN undefined NaN" ออกหน้าจอ — เกิดได้จากแถวที่ sync มาจากแอปเวอร์ชันอื่น */
for (const junk of ['', 'ไม่ใช่วันที่', '2026-13-45']) {
  ok(`วันที่พัง ("${junk}") → thaiShort คืนขีด ไม่ใช่ NaN`, thaiShort(junk) === '—', thaiShort(junk));
  ok(`วันที่พัง ("${junk}") → thaiLong คืนขีด ไม่ใช่ NaN`, thaiLong(junk) === '—', thaiLong(junk));
  ok(`วันที่พัง ("${junk}") → clock ไม่พ่น NaN ออกจอ`, !clock(junk).includes('NaN'), clock(junk));
}

ok('thaiShort เป็น พ.ศ. สองหลัก', thaiShort('2026-08-25') === '25 ส.ค. 69', thaiShort('2026-08-25'));
ok('thaiLong เป็น พ.ศ. เต็ม', thaiLong('2026-08-28') === '28 ส.ค. 2569', thaiLong('2026-08-28'));
ok('toSheetDate ตรงรูปแบบชีตเดิม', toSheetDate('2026-08-25') === '25/8/69', toSheetDate('2026-08-25'));

const NOW = new Date('2026-09-10T09:00:00+07:00');
ok('daysUntil นับเป็นวันปฏิทิน ไม่ใช่ 24 ชม.', daysUntil('2026-09-11', NOW) === 1, daysUntil('2026-09-11', NOW));
ok('daysUntil วันเดียวกัน = 0', daysUntil('2026-09-10', NOW) === 0);
ok('daysUntil อดีตติดลบ', daysUntil('2026-09-08', NOW) === -2, daysUntil('2026-09-08', NOW));
ok('relative เมื่อวาน', relative(new Date(NOW.getTime() - 26 * 3600_000), NOW) === 'เมื่อวาน',
  relative(new Date(NOW.getTime() - 26 * 3600_000), NOW));
ok('relative เพิ่งเกิด', relative(new Date(NOW.getTime() - 30_000), NOW) === 'เมื่อครู่');

/* ═════════════════════════════════════════════════════════════════════════════
   ③ domain/cohort.ts — ชั้นปีเลื่อนเองทุก 1 มิ.ย.
   ═════════════════════════════════════════════════════════════════════════════ */
console.log('\n③ cohort.ts — รุ่นและชั้นปี');

const may = new Date('2027-05-31T12:00');   // ปลายปีการศึกษา 2569
const june = new Date('2027-06-01T12:00');  // วันแรกของปีการศึกษา 2570
const y5 = { year: 5, entryYear: 2569 };    // รุ่นที่ขึ้นคลินิกปี 2569
const y6 = { year: 6, entryYear: 2568 };

ok('รุ่น 2569 อยู่ปี 5 จนถึง 31 พ.ค. 2027', studentYear(y5, may) === 5, studentYear(y5, may));
ok('รุ่น 2569 กลายเป็นปี 6 เองในวันที่ 1 มิ.ย. 2027', studentYear(y5, june) === 6, studentYear(y5, june));
ok('รุ่น 2568 จบไปแล้วในปีการศึกษา 2570', isAlumni(y6, june), studentYear(y6, june));
ok('รุ่น 2568 ยังไม่จบก่อนวันที่ 1 มิ.ย.', !isAlumni(y6, may));
ok('รับรายชื่อล่วงหน้า (รุ่น 2570) ยังไม่โผล่ใน พ.ค.', isUpcoming({ year: 5, entryYear: 2570 }, may));
ok('รุ่น 2570 โผล่เองวันที่ 1 มิ.ย.', isActiveStudent({ year: 5, entryYear: 2570 }, june));

/* หมุดที่ผู้ใช้ยืนยัน 1 ก.ย. 69: DTMU55 อยู่ปี 5 · DTMU54 อยู่ปี 6 (ปีการศึกษา 2569) */
ok('DTMU55 = รุ่นที่ขึ้นคลินิกปี 2569', cohortLabel(2569) === 'DTMU55', cohortLabel(2569));
ok('DTMU54 = รุ่นที่ขึ้นคลินิกปี 2568', cohortLabel(2568) === 'DTMU54', cohortLabel(2568));
ok('แปลงกลับไปกลับมาได้ตรง', entryYearFromDtmu(dtmuOf(2569)) === 2569);
ok('รหัสนักศึกษา 65xxxxx ตรงกับ DTMU55', dtmuOf(2569) === 55, dtmuOf(2569));

ok('ไม่มี entryYear → เดาย้อนจากชั้นปีที่บันทึกไว้',
  cohortOf({ year: 6 }, new Date('2026-09-10T12:00')) === 2568,
  cohortOf({ year: 6 }, new Date('2026-09-10T12:00')));
ok('entryYear ที่มีอยู่ต้องชนะค่าที่เดา',
  cohortOf({ year: 6, entryYear: 2569 }, new Date('2026-09-10T12:00')) === 2569);
ok('entryYearFromClassYear กลับด้านกับ studentYear',
  studentYear({ year: 5, entryYear: entryYearFromClassYear(5, NOW) }, NOW) === 5);

ok('รุ่นปัจจุบันอยู่ในช่วงเก็บเสมอ', isWithinRetention(2569, NOW, 5));
ok('เก่ากว่ากำหนดเก็บ → หมดอายุ', !isWithinRetention(2564, NOW, 5), academicYear(NOW) - 2564);
ok('ขอบพอดี (เก่ากว่า keep-1 ปี) ยังอยู่', isWithinRetention(2565, NOW, 5));
ok('ช่วงคลินิกคือปี 5–6', CLINIC_START_YEAR === 5 && CLINIC_LAST_YEAR === 6);

/* ═════════════════════════════════════════════════════════════════════════════
   ④ domain/checkin.ts — คะแนนรายคาบ
   ═════════════════════════════════════════════════════════════════════════════ */
console.log('\n④ checkin.ts — คะแนนรายคาบ');

/* สเกลตามหน้าเกณฑ์ในสมุด (Section I page 1/7): สามข้อแรกมี 2 · อีกห้าข้อไม่มี
   เดิมแอปให้ 0/1/3 ทุกข้อ อาจารย์จึงให้ 2 ใน Knowledge/Skill/Precaution ไม่ได้เลย */
const FOUR_LEVEL = ['knowledge', 'skill', 'precaution'];
ok('Knowledge/Skill/Precaution ให้ได้ 0 1 2 3', FOUR_LEVEL.every((k) => scoreLevels(k).join('') === '0123'), FOUR_LEVEL.map((k) => scoreLevels(k).join('')).join(','));
ok('อีก 5 ข้อให้ได้ 0 1 3 ไม่มี 2', CRITERIA.filter((c) => !FOUR_LEVEL.includes(c.key)).every((c) => scoreLevels(c.key).join('') === '013'));
ok('ทุกระดับที่ให้ได้มีคำอธิบายจากสมุด', CRITERIA.every((c) => scoreLevels(c.key).every((n) => (rubricText(c.key, n) ?? '').length > 20)));
ok('ทุกข้อเต็มที่ 3', CRITERIA.every((c) => Math.max(...scoreLevels(c.key)) === 3));
ok('ให้ 2 ในข้อที่ไม่มี 2 = ไม่ถูกต้อง', !isValidScore('chart', 2) && isValidScore('skill', 2));
ok('ยังไม่เลือกเลย = ขาดครบ 8 ข้อ', missingCriteria({}).length === 8);
ok('เลือกครบ = ไม่ขาด', missingCriteria(Object.fromEntries(CRITERIA.map((c) => [c.key, 0]))).length === 0);
ok('ค่า 2 ในข้อที่ไม่มี 2 นับว่ายังไม่ครบ', missingCriteria({ ...Object.fromEntries(CRITERIA.map((c) => [c.key, 3])), chart: 2 }).join() === 'chart');
ok('คะแนนเต็ม 24 = 8 หัวข้อ × 3', MAX_TOTAL === 24 && CRITERIA.length === 8, MAX_TOTAL);
ok('ยังไม่ประเมิน → null ไม่ใช่ 0 (0 แปลว่าให้ศูนย์จริง)', totalScore(undefined) === null, String(totalScore(undefined)));
ok('ให้เต็มทุกข้อ = 24', totalScore(Object.fromEntries(CRITERIA.map((c) => [c.key, 3]))) === 24);
ok('ให้ศูนย์ทุกข้อ = 0 (ต่างจาก null)', totalScore(Object.fromEntries(CRITERIA.map((c) => [c.key, 0]))) === 0);

/* ชิปกิจกรรมบนหน้าจอสร้างจาก ACTIVITY_GROUPS — ถ้ามีอันไหนตกหล่นหรือซ้ำ
   นักศึกษาจะเลือกกิจกรรมนั้นไม่ได้เลย โดยที่ ACTIVITIES ยังมีอยู่ครบ (ไม่มีอะไรฟ้อง) */
{
  const grouped = ACTIVITY_GROUPS.flatMap((g) => g.items);
  ok('ทุกกิจกรรมอยู่ในกลุ่มใดกลุ่มหนึ่ง',
    ACTIVITIES.every((a) => grouped.includes(a)),
    ACTIVITIES.filter((a) => !grouped.includes(a)).join(', ') || '(ครบ)');
  ok('ไม่มีกิจกรรมไหนอยู่สองกลุ่ม', new Set(grouped).size === grouped.length);
  ok('ไม่มีชิปที่ไม่มีอยู่ใน ACTIVITIES',
    grouped.every((g) => (ACTIVITIES as readonly string[]).includes(g)),
    grouped.filter((g) => !(ACTIVITIES as readonly string[]).includes(g)).join(', ') || '(ไม่มี)');
}

/* คะแนนที่ถูกอาจารย์อีกท่านทับ ต้องไม่หายเงียบ (migration 0017 เก็บไว้ให้ในฐานข้อมูล) */
{
  const noHistory = { scoreHistory: undefined } as Pick<CheckIn, 'scoreHistory'>;
  ok('ไม่มีใครถูกทับ → ไม่ขึ้นป้าย', supersededBy(noHistory) === undefined && supersededTitle(noHistory) === '');
  const withHistory = {
    scoreHistory: [
      { scores: Object.fromEntries(CRITERIA.map((c) => [c.key, 3])), by: 'อ. ก.' },
      { scores: Object.fromEntries(CRITERIA.map((c) => [c.key, 1])), by: 'อ. ข.' },
    ],
  } as Pick<CheckIn, 'scoreHistory'>;
  ok('ป้ายบอกชื่อคนล่าสุดที่ถูกทับ', supersededBy(withHistory) === 'อ. ข.', supersededBy(withHistory));
  const title = supersededTitle(withHistory);
  ok('ข้อความเต็มพูดถึงทุกชุดที่เคยมี ไม่ใช่แค่ชุดล่าสุด',
    title.includes('อ. ก.') && title.includes('อ. ข.') && title.includes('24') && title.includes('8'), title);
}

console.log('\n④ข checkin.ts — ขอให้แก้คาบ (0034) · เหมือนคาบก่อน');
{
  const base = { status: 'pending' as const, returnedAt: '2026-11-10T03:00:00.000Z' };
  ok('ขอแล้ว ยังไม่แก้ = ค้าง', returnOpen(base) && !returnFixed(base));
  ok('แก้ก่อนอาจารย์ขอ ไม่นับว่าแก้แล้ว', returnOpen({ ...base, editedAt: '2026-11-10T02:00:00.000Z' }));
  const fixed = { ...base, editedAt: '2026-11-10T04:00:00.000Z' };
  ok('แก้หลังขอ = ไม่ค้าง · ขึ้น "แก้แล้ว"', !returnOpen(fixed) && returnFixed(fixed));
  // ตู้ส่ง timestamptz กลับมาเป็น +00:00 ตัดศูนย์ท้าย — เทียบสตริงตรงๆ จะผิด
  ok('เทียบเป็นเวลา ไม่ใช่สตริง (+00:00 กับ Z)',
    !returnOpen({ status: 'pending', returnedAt: '2026-11-10T03:00:00.5+00:00', editedAt: '2026-11-10T03:00:00.600Z' }));
  ok('ประเมินแล้ว = ไม่ค้างและไม่ขึ้นป้าย', !returnOpen({ ...base, status: 'evaluated' }) && !returnFixed({ ...base, status: 'evaluated' }));
  ok('ไม่เคยขอ = ไม่มีอะไร', !returnOpen({ status: 'pending' }) && !returnFixed({ status: 'pending' }));
  ok('ข้อความเหตุผล ข้ามค่าที่ไม่รู้จัก ไม่พัง', returnReasonText(['patient', 'x' as never, 'step']) === 'ผู้ป่วยไม่ตรง · ยังไม่บันทึก step', returnReasonText(['patient', 'step']));

  const mk = (id: string, date: string, activities: string[]) => ({ id, date, activities }) as CheckIn;
  const list = [mk('a', '2026-11-03', ['Lab work']), mk('b', '2026-11-06', []), mk('c', '2026-11-05', ['Try in']), mk('d', '2026-11-10', ['Delivery'])];
  ok('เหมือนคาบก่อน = คาบล่าสุดก่อนวันนั้นที่มีกิจกรรม (ข้ามคาบว่าง)', lastFilledCheckIn(list, '2026-11-07')?.id === 'c');
  ok('ไม่นับคาบที่กำลังแก้อยู่เอง', lastFilledCheckIn(list, '2026-11-11', 'd')?.id === 'c');
  ok('ไม่มีคาบก่อนหน้า = ไม่มีปุ่ม', lastFilledCheckIn(list, '2026-11-03') === undefined);
}

/* ═════════════════════════════════════════════════════════════════════════════
   ⑤ domain/cheer.ts — ข้อความบนหน้าแรกของนักศึกษา
   ═════════════════════════════════════════════════════════════════════════════ */
console.log('\n⑤ cheer.ts — บรรทัดให้กำลังใจ');

const patient = (id: string, name: string): Patient =>
  ({ id, name, hn: `DEMO-${id}`, sex: 'ญ', age: 60, studentId: 's1' }) as Patient;

let n = 0;
function view(type: WorkType, prog: number, over: Partial<WorkpieceView> = {}): WorkpieceView {
  const base = {
    id: `w${++n}`, patientId: `p${n}`, studentId: 's1', type, detail: type,
    acceptedDate: '2026-06-15', minimumRequirement: true, payment: 'ชำระแล้ว',
    sect2Removable: true, sect2Fixed: true, procIndex: -1,
    lastUpdatedAt: NOW.toISOString(), catalogVersion: 'DTPT502-2569',
    patient: patient(`p${n}`, `ผู้ป่วย ${n}`),
    ...over,
  } as WorkpieceView;
  return { ...base, procIndex: procList(base).findIndex((p) => p[0] === prog) };
}

ok('ไม่มีเคสเลย → ได้ข้อความกลาง ๆ ไม่ใช่สตริงว่าง', cheerLine([], [], S, NOW).length > 0, cheerLine([], [], S, NOW));

{
  const near = view('CD', 9, { patient: patient('pA', 'ผู้ป่วย A') });
  const line = cheerLine([near], [], S, NOW);
  ok('เคสเหลือขั้นเดียว → พูดถึงเคสนั้น', line.includes('ผู้ป่วย A') && line.includes('ขั้นเดียว'), line);
}

/* เคสที่คืนไปแล้วต้องไม่ถูกพูดถึงเลย — นักศึกษาคืนเคสนั้นทิ้งไปแล้ว
   ขึ้นว่า "เหลือขั้นเดียวก็จบเคสแล้ว โชคดีกับคาบนี้" คือพูดถึงงานที่ไม่มีอยู่จริง */
{
  const returned = view('CD', 9, { returned: true, patient: patient('pR', 'ผู้ป่วยที่คืนเคส') });
  const line = cheerLine([returned], [], S, NOW);
  ok('เคสที่คืนไปแล้วต้องไม่ถูกพูดถึง', !line.includes('ผู้ป่วยที่คืนเคส'), line);
}

/* ข้อความต้องนิ่งเมื่อกำหนด now — ถ้าสาขาไหนแอบอ่านนาฬิกาจริง ผลจะเปลี่ยนตามเวลาที่รัน */
{
  const works = [view('CD', 4), view('RPD', 2)];
  const a = cheerLine(works, [], S, new Date('2026-12-25T09:00:00+07:00'));
  const b = cheerLine(works, [], S, new Date('2026-12-25T09:00:00+07:00'));
  ok('ผลนิ่งเมื่อกำหนดวันเวลาเดียวกัน', a === b, a);
}

ok('quote วันเดียวกันได้ประโยคเดิม',
  dailyQuote(new Date('2026-09-10T01:00')) === dailyQuote(new Date('2026-09-10T23:00')));
ok('วันเปิดตัว 1 ก.ย. 69 ได้ประโยคแรกตามที่ผู้ใช้ขอ',
  dailyQuote(new Date('2026-09-01T09:00')) === 'bit by bit', dailyQuote(new Date('2026-09-01T09:00')));
ok('ย้อนก่อนวันเปิดตัวก็ยังได้ประโยค ไม่ใช่ undefined',
  typeof dailyQuote(new Date('2026-08-01T09:00')) === 'string' && !!dailyQuote(new Date('2026-08-01T09:00')),
  dailyQuote(new Date('2026-08-01T09:00')));

/* ═════════════════════════════════════════════════════════════════════════════
   หน้าไหนเห็นตัวตนผู้ป่วยได้แค่ไหน — ต่อเข้าหน้าจอแล้ว 11 ก.ย. 69 (ผู้ใช้สั่ง "เปิดเลย")
   ตารางนี้เป็นข้อเสนอที่ยังรอภาควิชาเคาะ · เทสต์คุมสองทางพร้อมกัน:
   ของที่ต้องเห็นห้ามถูกปิดบัง (ไม่งั้นคนทำงานไม่ได้) · ของที่ไม่ต้องเห็นห้ามหลุด
   ═══════════════════════════════════════════════════════════════════════════ */
console.log('\nidentityLevelFor — หน้าไหนเห็นอะไร');
{
  const MASK = true;
  const OFF = false;

  ok('นักศึกษาดูเคสของตัวเอง → เห็นเต็ม แม้เปิดสวิตช์ปิดบัง (เขาเป็นคนตรวจคนไข้คนนั้นเอง)',
    identityLevelFor('own-case', MASK) === 'full');

  ok('อาจารย์ตรวจงานรายเคส → เห็นเต็ม (ต้องจับคู่กับแฟ้มคนไข้จริงเพื่อเซ็นรับงาน)',
    identityLevelFor('teacher-case-review', MASK) === 'full');

  ok('หน้านำเข้าชีต → เห็นเต็ม (เห็นไม่ครบ = ตรวจไม่ได้ว่าอ่านถูก)',
    identityLevelFor('sheet-import', MASK) === 'full');

  /* ใบ Section II/III พิมพ์ออกไปลงนาม ชื่อ+HN เป็นเนื้อหาของใบ
     ปิดบังตรงนี้จะได้ "ชิปเขียน PT-XXXXX แต่ชื่อจริงโผล่ในช่อง" = ปิดบังหลอกตา */
  ok('ใบประเมิน Section II/III → เห็นเต็ม (เป็นเอกสารของผู้ป่วยรายนั้น)',
    identityLevelFor('case-form', MASK) === 'full');

  ok('⭐ ให้คะแนนรายคาบ → ปิดบัง (ให้คะแนนนักศึกษา คนไข้เป็นแค่บริบท)',
    identityLevelFor('session-eval', MASK) === 'initials');

  ok('ปิดสวิตช์แล้วกลับไปพฤติกรรมเดิมทุกหน้า — ภาคเลือกได้ ไม่ใช่บังคับ',
    (['own-case', 'teacher-case-review', 'sheet-import', 'case-form', 'session-eval'] as IdentitySurface[])
      .every((sf) => identityLevelFor(sf, OFF) === 'full'));

  // ระดับ initials ต้องยังแยกคนสองคนออกจากกันได้จริง ไม่ใช่กลายเป็นก้อนเดียวกันหมด
  const pa: PatientLike = { id: 'p-1', name: 'สมชาย ใจดี', hn: 'HN-111' };
  const pb: PatientLike = { id: 'p-2', name: 'สมหญิง ใจงาม', hn: 'HN-222' };
  const la = patientLabel(pa, identityLevelFor('session-eval', MASK));
  const lb = patientLabel(pb, identityLevelFor('session-eval', MASK));
  ok('ป้ายของคนละคนไม่เหมือนกัน (อาจารย์ต้องแยกคาบออกจากกันได้)',
    la.name !== lb.name, `${la.name} / ${lb.name}`);
  ok('ป้ายที่ปิดบังแล้วไม่มีชื่อเต็มและไม่มี HN หลุด',
    !la.name.includes('สมชาย') && !la.hn.includes('111'), `${la.name} · ${la.hn}`);
}

console.log('\nสวิตช์ "ใช้ชื่อผู้ป่วย" (0026) — นำร่องใช้แค่ HN');
{
  const P = { id: 'pt-x', name: 'สมหญิง จริงจัง', hn: '6612345' };
  ok('ปิด → หัวเรื่องเป็น HN ไม่ใช่ชื่อ แม้มีชื่อค้างในเครื่อง', patientTitle(P, false) === 'HN 6612345', patientTitle(P, false));
  ok('ปิด → บรรทัด "ชื่อ · HN" ไม่มีชื่อ และไม่เขียน HN ซ้ำสองรอบ', patientWithHn(P, false) === 'HN 6612345', patientWithHn(P, false));
  ok('เปิด → ชื่อตามปกติ', patientTitle(P, true) === P.name && patientWithHn(P, true) === `${P.name} · HN 6612345`);
  ok('เปิด แต่เคสนำร่องไม่มีชื่อ → HN แทนช่องว่าง', patientTitle({ ...P, name: '' }, true) === 'HN 6612345');
  ok('ไม่มีทั้งชื่อและ HN → รหัสเคส ไม่ใช่ว่างเปล่า', patientTitle({ ...P, name: '', hn: '' }, false) === caseCode(P.id));
  // ชื่อต้นบนการ์ดหน้าแรก — กติกาสวิตช์ต้องเหมือน patientTitle (ปิด = HN เสมอ)
  ok('ชื่อต้น: ปิด → HN ไม่ใช่ชื่อ', patientFirstName(P, false) === 'HN 6612345', patientFirstName(P, false));
  ok('ชื่อต้น: ตัดคำนำหน้าติดชื่อ + นามสกุล', patientFirstName({ ...P, name: 'นางสาวสมหญิง ใจดี' }, true) === 'สมหญิง', patientFirstName({ ...P, name: 'นางสาวสมหญิง ใจดี' }, true));
  ok('ชื่อต้น: คำนำหน้ามีเว้นวรรค', patientFirstName({ ...P, name: 'นาย สมชาย  รักดี' }, true) === 'สมชาย', patientFirstName({ ...P, name: 'นาย สมชาย  รักดี' }, true));
  ok('ชื่อต้น: ชื่อสมมติเดโมคงทั้งก้อน', patientFirstName({ ...P, name: 'ผู้ป่วย A' }, true) === 'ผู้ป่วย A');
  ok('ชื่อต้น: มีแต่คำนำหน้า → ไม่ว่าง', patientFirstName({ ...P, name: 'นาย' }, true) === 'นาย');
  ok('ชื่อต้น: เปิดแต่ไม่มีชื่อ → HN', patientFirstName({ ...P, name: '' }, true) === 'HN 6612345');
  const full = patientLabel(P, 'full', false);
  const ini = patientLabel(P, 'initials', false);
  ok('ป้ายหน้าอาจารย์: ปิดชื่อ + ระดับเต็ม → HN ไม่มีชื่อ', full.name === 'HN 6612345' && !JSON.stringify(full).includes('สม'), full);
  ok('ป้ายหน้าอาจารย์: ปิดชื่อ + ระดับปิดบัง → รหัสเคสล้วน ไม่มีอักษรย่อ', ini.name === caseCode(P.id) && !JSON.stringify(ini).includes('ส.'), ini);
  const near = view('CD', 9, { patient: patient('pA', 'ผู้ป่วย A') });
  const line = cheerLine([near], [], S, NOW, false);
  ok('ข้อความหน้าแรกตอนปิดชื่อ ไม่เอ่ยชื่อผู้ป่วย', !line.includes('ผู้ป่วย A') && line.includes('HN'), line);
}

console.log('\nhasTeacherEvidence — เคสที่อาจารย์ประเมินแล้วลบไม่ได้ (คู่กับ 0030)');
{
  const none = { sect2: [], sect3: [], reviews: [] };
  ok('เคสเปล่า → ลบได้', hasTeacherEvidence('w1', none) === false);
  ok('มีใบ Section II อ้างเคสนี้ → ลบไม่ได้', hasTeacherEvidence('w1', { ...none, sect2: [{ workpieceId: 'w1' }] }));
  ok('มีใบ Section III อ้างเคสนี้ → ลบไม่ได้', hasTeacherEvidence('w1', { ...none, sect3: [{ workpieceId: 'w1' }] }));
  ok('ใบประเมินของเคสอื่น / ใบที่ไม่ผูกเคส → ไม่เกี่ยว', !hasTeacherEvidence('w1', { ...none, sect2: [{ workpieceId: 'w2' }, {}] }));
  ok('ผลตรวจงานที่มีชื่อผู้ตรวจ → ลบไม่ได้', hasTeacherEvidence('w1', { ...none, reviews: [{ workpieceId: 'w1', by: 'อ. หนึ่ง' }] }));
  ok('แถวผลตรวจเปล่า (ยังไม่มีใครตรวจ) → ยังลบได้', !hasTeacherEvidence('w1', { ...none, reviews: [{ workpieceId: 'w1' }, { workpieceId: 'w1', by: '  ' }] }));
}

console.log('\n④ง checkin.ts — ลำดับในคิวประเมินนับเป็นคน (ตรงกับหน้าแรก)');
{
  const q = [{ id: 'a1', studentId: 'A' }, { id: 'b1', studentId: 'B' }, { id: 'b2', studentId: 'B' }, { id: 'c1', studentId: 'C' }];
  const p = queuePosition(q, 'b2');
  ok('4 คาบ 3 คน → "คนที่ 2 จาก 3" · คาบที่ 2 จาก 2 ของคนนั้น', JSON.stringify(p) === JSON.stringify({ person: 2, people: 3, session: 2, sessions: 2 }), JSON.stringify(p));
  ok('คนท้ายคิว = คนที่ 3 ไม่ใช่ 4', queuePosition(q, 'c1')?.person === 3);
  ok('ไม่เจอ id = null', queuePosition(q, 'zz') === null);
}

console.log('\n④ค checkin.ts — ประวัติคาบรายคน แยกตามประเภทงาน');
{
  const W = (id: string, patientId: string, type: WorkType, studentId = 's1') => ({ id, studentId, patientId, type });
  const works = [W('wA', 'pA', 'CD'), W('wB1', 'pB', 'CD'), W('wB2', 'pB', 'RPD'), W('wC1', 'pC', 'CD'), W('wC2', 'pC', 'RPD'), W('wX', 'pA', 'RPD', 's2')];
  const ups = [
    { workpieceId: 'wB2', performedAt: '2026-10-07', reversal: false },
    { workpieceId: 'wB1', performedAt: '2026-10-09', reversal: true },
    { workpieceId: 'wC1', performedAt: '2026-10-08' }, { workpieceId: 'wC2', performedAt: '2026-10-08' },
  ];
  const ci = (id: string, date: string, patientId?: string, extra: Partial<CheckIn> = {}): CheckIn => ({
    id, studentId: 's1', date, punctual: true, noPatient: !patientId, patientId, activities: [], status: 'pending', createdAt: date + 'T08:00:00Z', ...extra,
  });
  const sw = (c: CheckIn) => sessionWork(c, works, ups);
  ok('คนไข้มีงานประเภทเดียว → ประเภทนั้น', JSON.stringify(sw(ci('1', '2026-10-01', 'pA'))) === JSON.stringify({ kind: 'type', type: 'CD' }));
  ok('งานของ นศ. คนอื่นกับคนไข้เดียวกันไม่ถูกนับ (pA ของ s2 เป็น RPD)', sw(ci('1', '2026-10-01', 'pA')).kind === 'type');
  ok('คนไข้มีหลายงาน + step วันนั้นชี้งานเดียว → ประเภทนั้น', JSON.stringify(sw(ci('2', '2026-10-07', 'pB'))) === JSON.stringify({ kind: 'type', type: 'RPD' }));
  ok('step ที่ "เลิกทำ" ไม่นับเป็นหลักฐาน → ยังเป็นหลายงาน', sw(ci('3', '2026-10-09', 'pB')).kind === 'multi');
  ok('คนไข้มีหลายงาน ไม่มี step วันนั้น → หลายงาน ไม่เดา', JSON.stringify(sw(ci('4', '2026-10-20', 'pB'))) === JSON.stringify({ kind: 'multi', types: ['CD', 'RPD'] }));
  ok('step วันนั้นมีทั้งสองงาน → หลายงาน', sw(ci('5', '2026-10-08', 'pC')).kind === 'multi');
  ok('ไม่มีผู้ป่วย → ไม่ผูกกับเคส', sw(ci('6', '2026-10-01')).kind === 'none');
  ok('คนไข้ที่ไม่มีเคสของ นศ. คนนี้ → ไม่ผูกกับเคส', sw(ci('7', '2026-10-01', 'pZ')).kind === 'none');

  const full = Object.fromEntries(CRITERIA.map((c) => [c.key, 3]));
  const ev = (id: string, date: string, p: string | undefined, low: Record<string, number> = {}) =>
    ci(id, date, p, { status: 'evaluated', scores: { ...full, ...low } });
  const sessions = [
    ci('p1', '2026-10-21', 'pA'),
    ev('e3', '2026-10-14', 'pA', { skill: 2 }),
    ev('e1', '2026-10-02', 'pA', { skill: 1, time: 1 }),
    ev('e2', '2026-10-07', 'pB', { time: 0 }),
    ev('e4', '2026-10-20', 'pB'),
    ev('e5', '2026-10-03', undefined),
  ];
  const groups = groupSessionsByWork(sessions, works, ups);
  ok('ลำดับกลุ่ม: ตาม catalog แล้วหลายงาน แล้วไม่ผูกกับเคส', groups.map((g) => g.key).join(',') === 'CD,RPD,multi,none', groups.map((g) => g.key).join(','));
  const cd = groups[0];
  ok('คาบในกลุ่มเรียงเก่า → ใหม่', cd.sessions.map((c) => c.id).join(',') === 'e1,e3,p1');
  ok('นับประเมินแล้ว/รอประเมินแยกกัน', cd.evaluated === 2 && cd.pending === 1);
  ok('หัวข้อต่ำซ้ำ = ต่ำกว่า 3 ตั้งแต่ 2 คาบ (Skill 2 คาบ · Time คาบเดียวไม่นับ)', cd.repeatLow?.key === 'skill' && cd.repeatLow.count === 2);
  ok('ต่ำครั้งเดียวไม่ขึ้นว่า "ซ้ำ"', groups[1].repeatLow === undefined);
  ok('ทุกคาบอยู่ในกลุ่มเดียวเท่านั้น (ผลรวมเท่าจำนวนคาบ ไม่นับซ้ำ)', groups.reduce((n, g) => n + g.sessions.length, 0) === sessions.length);
  ok('กลุ่มหลายงานบอกประเภทที่เป็นไปได้', groups[2].types.join(',') === 'CD,RPD');
  ok('คะแนนต่ำสุดของคาบ', lowestScore(sessions[2]) === 1 && lowestScore(sessions[0]) === undefined && lowestScore(sessions[4]) === 3);
}

console.log('\nsyncNotice.ts — แถบเตือนหน้าแรกของนักศึกษา');
{
  const T0 = Date.UTC(2026, 8, 18, 2, 0, 0);
  const HOUR = 3_600_000;
  const base = { cloud: true, link: 'ok' as const, unsent: 0, pendingSince: null, hasUpdate: false, now: T0 };
  ok('วันปกติ → ไม่มีแถบ', homeSyncNotice(base) === null);
  ok('ไวไฟหลุด มีงานค้าง 5 นาที → ไม่ขึ้น (ขึ้นบ่อย = เลิกอ่าน)',
    homeSyncNotice({ ...base, link: 'down', unsent: 2, pendingSince: T0 - 5 * 60_000 }) === null);
  ok('ค้าง 23 ชม. ยังไม่ขึ้น', homeSyncNotice({ ...base, link: 'down', unsent: 2, pendingSince: T0 - 23 * HOUR }) === null);
  ok('ค้างครบ 24 ชม. และยังต่อไม่ติด → ขึ้น', homeSyncNotice({ ...base, link: 'down', unsent: 2, pendingSince: T0 - STUCK_AFTER_MS }) === 'stuck');
  ok('ค้างเกิน 1 วันแต่ตอนนี้ต่อเซิร์ฟเวอร์ได้แล้ว → ไม่ขึ้น (กำลังจะส่งเอง)',
    homeSyncNotice({ ...base, link: 'ok', unsent: 2, pendingSince: T0 - 30 * HOUR }) === null);
  ok('ต่อไม่ติดมาทั้งวันแต่ไม่มีงานค้าง → ไม่ขึ้น (ไม่มีอะไรเสี่ยงหาย)',
    homeSyncNotice({ ...base, link: 'down', unsent: 0, pendingSince: null }) === null);
  ok('หมดเวลาเข้าสู่ระบบ → ขึ้นทันที ไม่ต้องรอ', homeSyncNotice({ ...base, link: 'auth' }) === 'auth');
  ok('หลายเรื่องพร้อมกัน → ขึ้นเรื่องเดียว และเป็นเรื่องที่เร่งที่สุด',
    homeSyncNotice({ ...base, link: 'auth', unsent: 3, pendingSince: T0 - 48 * HOUR, hasUpdate: true }) === 'auth'
    && homeSyncNotice({ ...base, link: 'down', unsent: 3, pendingSince: T0 - 48 * HOUR, hasUpdate: true }) === 'stuck');
  ok('มีแอปรุ่นใหม่อย่างเดียว → ขึ้น', homeSyncNotice({ ...base, hasUpdate: true }) === 'update');
  ok('โหมดไม่ต่อเซิร์ฟเวอร์ (เดโม) → ไม่มีแถบเรื่องเซิร์ฟเวอร์ แต่ยังบอกรุ่นใหม่ได้',
    homeSyncNotice({ ...base, cloud: false, link: 'auth' }) === null
    && homeSyncNotice({ ...base, cloud: false, hasUpdate: true }) === 'update');
}

console.log('\n⑪ กิจกรรมของคาบมาจากเคส — step ที่เสร็จ + ยังไม่เสร็จ + ชิปที่เลือกเอง');
{
  const base = { activities: [] as string[], wip: undefined as CheckIn['wip'] };
  ok('ไม่มีอะไรเลย → "ยังไม่ระบุกิจกรรม"', periodSummary(base) === 'ยังไม่ระบุกิจกรรม');
  const c = { activities: ['Laboratory work'], wip: [{ workpieceId: 'w2', procIndex: 4, step: 'RPD-4 Try in skeleton', note: 'ครึ่งหนึ่ง' }] };
  const labels = periodLabels(c, ['CD-5 Posterior teeth : Set up']);
  ok('เรียง เสร็จ → ยังไม่เสร็จ → ชิป', JSON.stringify(labels) === JSON.stringify(['CD-5 Posterior teeth : Set up', 'RPD-4 Try in skeleton · ยังไม่เสร็จ', 'Laboratory work']), JSON.stringify(labels));
  ok('ป้ายซ้ำไม่ขึ้นสองที', periodLabels({ activities: ['A'], wip: undefined }, ['A']).length === 1);

  const w = (id: string, studentId: string) => ({ id, studentId, type: 'CD', procIndex: 3 }) as unknown as Workpiece;
  const u = (workpieceId: string, performedAt: string, procIndex: number, extra: Partial<ProgressUpdate> = {}) =>
    ({ id: `${workpieceId}-${procIndex}-${performedAt}`, workpieceId, procIndex, performedAt, createdAt: `${performedAt}T0${procIndex}:00:00Z`, ...extra }) as unknown as ProgressUpdate;
  const ups = [u('w1', '2026-09-15', 2), u('w1', '2026-09-15', 1), u('w1', '2026-09-15', 3, { reversal: true }), u('w1', '2026-09-14', 0), u('wX', '2026-09-15', 1)];
  const got = stepsOnDateFrom(ups, [w('w1', 's1'), w('wX', 's2')], 's1', '2026-09-15', (_w, i) => `step ${i}`);
  ok('เอาเฉพาะของคนนั้น วันนั้น ไม่นับเลิกทำ · เรียงตามเวลากด', JSON.stringify(got) === JSON.stringify(['step 1', 'step 2']), JSON.stringify(got));
}

console.log(bad ? `\n❌ ไม่ผ่าน ${bad} ข้อ` : '\n✅ ผ่านหมด');
process.exit(bad ? 1 : 0);
