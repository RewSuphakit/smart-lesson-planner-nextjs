'use client';

import { createPortal } from 'react-dom';
import {
  X, Loader2, Upload, CheckCircle, FileSpreadsheet, Image as ImageIcon, Download, FileText, Info,
} from 'lucide-react';
import UserAvatar from '@/components/UserAvatar';
import { Classroom, ImportRow } from './types';

interface StudentImportModalProps {
  isOpen: boolean;
  importData: ImportRow[];
  setImportData: (rows: ImportRow[]) => void;
  importClassroomId: string;
  setImportClassroomId: (val: string) => void;
  exampleFormatTab: 'split' | 'single';
  setExampleFormatTab: (tab: 'split' | 'single') => void;
  isMatchingPhotos: boolean;
  isImporting: boolean;
  bulkPhotoInputRef: React.RefObject<HTMLInputElement | null>;
  classrooms: Classroom[];
  onClose: () => void;
  onDownloadExcelTemplate: () => void;
  onDownloadCsvTemplate: () => void;
  onFileUpload: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onBulkPhotosUpload: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onImportSubmit: () => void;
}

export function StudentImportModal({
  isOpen,
  importData,
  setImportData,
  importClassroomId,
  setImportClassroomId,
  exampleFormatTab,
  setExampleFormatTab,
  isMatchingPhotos,
  isImporting,
  bulkPhotoInputRef,
  classrooms,
  onClose,
  onDownloadExcelTemplate,
  onDownloadCsvTemplate,
  onFileUpload,
  onBulkPhotosUpload,
  onImportSubmit,
}: StudentImportModalProps) {
  if (!isOpen) return null;

  return createPortal(
    <div className="modal-overlay" onClick={onClose}>
      <div className="bg-white rounded-3xl border border-slate-200 shadow-2xl w-full max-w-4xl p-6 sm:p-7 animate-fade-in-up max-h-[90vh] overflow-y-auto space-y-5" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-indigo-100/70 pb-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-50 border border-indigo-100 flex items-center justify-center text-indigo-600 shadow-sm shrink-0">
              <Upload className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-800">นำเข้ารายชื่อและรูปภาพนักเรียน</h2>
              <p className="text-xs text-slate-500">รองรับไฟล์ Excel (.xlsx, .xls) และ CSV พร้อมตัวอย่างรูปแบบไฟล์ที่ระบบตรวจจับได้ทันที</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 hover:bg-indigo-50 rounded-xl text-slate-400 hover:text-slate-600 transition-colors"
            aria-label="ปิดหน้าต่าง"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 sm:p-5 rounded-2xl bg-gradient-to-br from-indigo-50/70 via-blue-50/40 to-slate-50 border border-indigo-100/90 space-y-3.5 shadow-2xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-0.5">
              <h3 className="text-sm font-bold text-indigo-950 flex items-center gap-2">
                <FileSpreadsheet className="w-4 h-4 text-indigo-600" />
                ตัวอย่างรูปแบบไฟล์ Excel / CSV ที่ระบบรองรับ
              </h3>
              <p className="text-xs text-slate-500">
                ดาวน์โหลดไฟล์เทมเพลตเพื่อนำไปกรอกข้อมูล หรือจัดรูปแบบคอลัมน์ตามตัวอย่างด้านล่าง
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onDownloadExcelTemplate}
                className="btn bg-white hover:bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs px-3 py-1.5 rounded-xl font-bold flex items-center gap-1.5 shadow-2xs transition-all hover:border-emerald-300"
                title="ดาวน์โหลดไฟล์ตัวอย่างรูปแบบ Excel (.xlsx)"
              >
                <Download className="w-3.5 h-3.5 text-emerald-600" />
                <span>เทมเพลต Excel (.xlsx)</span>
              </button>
              <button
                type="button"
                onClick={onDownloadCsvTemplate}
                className="btn bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 text-xs px-3 py-1.5 rounded-xl font-bold flex items-center gap-1.5 shadow-2xs transition-all hover:border-slate-300"
                title="ดาวน์โหลดไฟล์ตัวอย่างรูปแบบ CSV (.csv)"
              >
                <FileText className="w-3.5 h-3.5 text-slate-600" />
                <span>เทมเพลต CSV (.csv)</span>
              </button>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1 border-t border-indigo-100/60">
            <span className="text-[11px] font-semibold text-slate-600">เลือกดูตัวอย่างคอลัมน์:</span>
            <div className="inline-flex rounded-xl bg-slate-200/70 p-1 border border-slate-300/60 shadow-2xs">
              <button
                type="button"
                onClick={() => setExampleFormatTab('split')}
                className={`px-3 py-1 rounded-lg text-xs font-bold transition-all ${
                  exampleFormatTab === 'split'
                    ? 'bg-white text-indigo-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                แบบแยกคอลัมน์ (คำนำหน้า + ชื่อ + นามสกุล)
              </button>
              <button
                type="button"
                onClick={() => setExampleFormatTab('single')}
                className={`px-3 py-1 rounded-lg text-xs font-bold transition-all ${
                  exampleFormatTab === 'single'
                    ? 'bg-white text-indigo-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                แบบรวมคอลัมน์ (ชื่อ-นามสกุล)
              </button>
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl border border-indigo-100/90 bg-white shadow-2xs">
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="bg-indigo-50/80 text-indigo-950 font-bold border-b border-indigo-100">
                  <th className="p-2 border-r border-indigo-100/80 font-mono w-28 text-center">รหัสนักเรียน</th>
                  {exampleFormatTab === 'split' ? (
                    <>
                      <th className="p-2 border-r border-indigo-100/80 w-20 text-center">คำนำหน้า</th>
                      <th className="p-2 border-r border-indigo-100/80 w-28">ชื่อ</th>
                      <th className="p-2 border-r border-indigo-100/80 w-28">นามสกุล</th>
                    </>
                  ) : (
                    <th className="p-2 border-r border-indigo-100/80 min-w-[150px]">ชื่อ-นามสกุล</th>
                  )}
                  <th className="p-2 border-r border-indigo-100/80 w-24 text-center">
                    {exampleFormatTab === 'split' ? 'ระดับชั้น/ห้อง' : 'ระดับชั้น'}
                  </th>
                  {exampleFormatTab === 'single' && (
                    <th className="p-2 border-r border-indigo-100/80 w-16 text-center">ห้อง</th>
                  )}
                  <th className="p-2 border-r border-indigo-100/80 min-w-[130px]">สาขาวิชา</th>
                  <th className="p-2 text-slate-500 min-w-[140px]">อีเมล (ไม่บังคับ)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-medium">
                {exampleFormatTab === 'split' ? (
                  <>
                    <tr className="bg-white hover:bg-indigo-50/20">
                      <td className="p-2 text-slate-700 border-r border-slate-100 font-mono text-center">67209010001</td>
                      <td className="p-2 text-slate-600 border-r border-slate-100 text-center">นาย</td>
                      <td className="p-2 text-slate-800 border-r border-slate-100 font-semibold">สมชาย</td>
                      <td className="p-2 text-slate-800 border-r border-slate-100">ใจดี</td>
                      <td className="p-2 text-slate-700 border-r border-slate-100 text-center font-mono">ปวช.1/1</td>
                      <td className="p-2 text-slate-600 border-r border-slate-100">เทคโนโลยีสารสนเทศ</td>
                      <td className="p-2 text-slate-500 font-mono text-[11px]">somchai@example.com</td>
                    </tr>
                    <tr className="bg-slate-50/40 hover:bg-indigo-50/20">
                      <td className="p-2 text-slate-700 border-r border-slate-100 font-mono text-center">67209010002</td>
                      <td className="p-2 text-slate-600 border-r border-slate-100 text-center">นางสาว</td>
                      <td className="p-2 text-slate-800 border-r border-slate-100 font-semibold">สมหญิง</td>
                      <td className="p-2 text-slate-800 border-r border-slate-100">รักเรียน</td>
                      <td className="p-2 text-slate-700 border-r border-slate-100 text-center font-mono">ปวช.1/1</td>
                      <td className="p-2 text-slate-600 border-r border-slate-100">เทคโนโลยีสารสนเทศ</td>
                      <td className="p-2 text-slate-500 font-mono text-[11px]">somying@example.com</td>
                    </tr>
                    <tr className="bg-white hover:bg-indigo-50/20">
                      <td className="p-2 text-slate-700 border-r border-slate-100 font-mono text-center">67209010003</td>
                      <td className="p-2 text-slate-600 border-r border-slate-100 text-center">นาย</td>
                      <td className="p-2 text-slate-800 border-r border-slate-100 font-semibold">กิตติศักดิ์</td>
                      <td className="p-2 text-slate-800 border-r border-slate-100">พากเพียร</td>
                      <td className="p-2 text-slate-700 border-r border-slate-100 text-center font-mono">ปวช.1/2</td>
                      <td className="p-2 text-slate-600 border-r border-slate-100">ช่างอิเล็กทรอนิกส์</td>
                      <td className="p-2 text-slate-500 font-mono text-[11px]">kittisak@example.com</td>
                    </tr>
                  </>
                ) : (
                  <>
                    <tr className="bg-white hover:bg-indigo-50/20">
                      <td className="p-2 text-slate-700 border-r border-slate-100 font-mono text-center">67209010001</td>
                      <td className="p-2 text-slate-800 border-r border-slate-100 font-semibold">นายสมชาย ใจดี</td>
                      <td className="p-2 text-slate-700 border-r border-slate-100 text-center font-mono">ปวช.1</td>
                      <td className="p-2 text-slate-700 border-r border-slate-100 text-center font-mono">1</td>
                      <td className="p-2 text-slate-600 border-r border-slate-100">เทคโนโลยีสารสนเทศ</td>
                      <td className="p-2 text-slate-500 font-mono text-[11px]">somchai@example.com</td>
                    </tr>
                    <tr className="bg-slate-50/40 hover:bg-indigo-50/20">
                      <td className="p-2 text-slate-700 border-r border-slate-100 font-mono text-center">67209010002</td>
                      <td className="p-2 text-slate-800 border-r border-slate-100 font-semibold">นางสาวสมหญิง รักเรียน</td>
                      <td className="p-2 text-slate-700 border-r border-slate-100 text-center font-mono">ปวช.1</td>
                      <td className="p-2 text-slate-700 border-r border-slate-100 text-center font-mono">1</td>
                      <td className="p-2 text-slate-600 border-r border-slate-100">เทคโนโลยีสารสนเทศ</td>
                      <td className="p-2 text-slate-500 font-mono text-[11px]">somying@example.com</td>
                    </tr>
                    <tr className="bg-white hover:bg-indigo-50/20">
                      <td className="p-2 text-slate-700 border-r border-slate-100 font-mono text-center">67209010003</td>
                      <td className="p-2 text-slate-800 border-r border-slate-100 font-semibold">นายกิตติศักดิ์ พากเพียร</td>
                      <td className="p-2 text-slate-700 border-r border-slate-100 text-center font-mono">ปวช.1</td>
                      <td className="p-2 text-slate-700 border-r border-slate-100 text-center font-mono">2</td>
                      <td className="p-2 text-slate-600 border-r border-slate-100">ช่างอิเล็กทรอนิกส์</td>
                      <td className="p-2 text-slate-500 font-mono text-[11px]">kittisak@example.com</td>
                    </tr>
                  </>
                )}
              </tbody>
            </table>
          </div>

          <div className="pt-1 space-y-1">
            <p className="text-[11px] font-bold text-slate-700 flex items-center gap-1.5">
              <Info className="w-3.5 h-3.5 text-indigo-600" />
              ชื่อหัวคอลัมน์ที่ระบบตรวจจับอัตโนมัติ:
            </p>
            <div className="flex flex-wrap gap-1.5 text-[10px]">
              <span className="px-2 py-0.5 rounded-md bg-white text-slate-700 border border-slate-200">
                <strong>รหัส:</strong> รหัสนักเรียน, รหัสนักศึกษา, student_code
              </span>
              <span className="px-2 py-0.5 rounded-md bg-white text-slate-700 border border-slate-200">
                <strong>ชื่อ:</strong> ชื่อ-นามสกุล หรือแยก คำนำหน้า + ชื่อ + นามสกุล
              </span>
              <span className="px-2 py-0.5 rounded-md bg-white text-slate-700 border border-slate-200">
                <strong>ระดับชั้น/ห้อง:</strong> ระดับชั้น/ห้อง (เช่น ปวช.1/1) หรือแยก ระดับชั้น + ห้อง/กลุ่ม
              </span>
              <span className="px-2 py-0.5 rounded-md bg-white text-slate-700 border border-slate-200">
                <strong>สาขา:</strong> สาขาวิชา, สาขา, แผนกวิชา, แผนก
              </span>
              <span className="px-2 py-0.5 rounded-md bg-white text-slate-700 border border-slate-200">
                <strong>รูปภาพ:</strong> URL ในคอลัมน์ รูปภาพ หรือเลือกไฟล์รูปด้านล่างเพื่อจับคู่อัตโนมัติ
              </span>
            </div>
          </div>
        </div>

        <div className="space-y-4">
          {importData.length === 0 ? (
            <div className="border-2 border-dashed border-indigo-200 hover:border-indigo-400 bg-indigo-50/20 hover:bg-indigo-50/50 rounded-2xl p-6 text-center transition-colors cursor-pointer relative">
              <input
                type="file"
                accept=".xlsx, .xls, .csv"
                onChange={onFileUpload}
                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                id="import-file-input"
                aria-label="อัปโหลดไฟล์ Excel หรือ CSV"
              />
              <FileSpreadsheet className="w-8 h-8 text-indigo-500 mx-auto mb-2" />
              <p className="text-slate-800 font-bold text-sm">คลิกเพื่อเลือกไฟล์ Excel / CSV หรือลากไฟล์มาวางที่นี่</p>
              <p className="text-slate-500 text-xs mt-1">
                รองรับไฟล์ .xlsx, .xls, .csv (ขนาดไม่เกิน 5MB)
              </p>
            </div>
          ) : (
            <div className="p-3.5 bg-emerald-50/70 border border-emerald-200 rounded-2xl flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                  <CheckCircle className="w-4 h-4" />
                </div>
                <div>
                  <p className="text-xs font-bold text-emerald-900">อ่านไฟล์สำเร็จ พร้อมนำเข้า</p>
                  <p className="text-[11px] text-emerald-700">ตรวจพบข้อมูลนักเรียนทั้งหมด {importData.length} รายการ</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setImportData([])}
                className="btn bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 text-xs px-3 py-1.5 rounded-xl font-semibold shadow-2xs"
              >
                เลือกไฟล์ใหม่
              </button>
            </div>
          )}

          {importData.length > 0 && (
            <div className="space-y-4 animate-fade-in-up">
              <div className="p-4 bg-gradient-to-r from-purple-50 via-indigo-50 to-blue-50 border border-indigo-100/80 rounded-2xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <h4 className="text-xs font-bold text-indigo-950 flex items-center gap-1.5">
                    <ImageIcon className="w-4 h-4 text-indigo-600" />
                    แนบไฟล์รูปภาพนักเรียน (หลายไฟล์พร้อมกัน)
                  </h4>
                  <p className="text-[11px] text-slate-600 leading-relaxed">
                    ระบบจะจับคู่อัตโนมัติจากชื่อไฟล์ (เช่น <span className="font-mono bg-white px-1.5 py-0.5 rounded border border-indigo-200">65010001.jpg</span> หรือชื่อนักเรียน) พร้อมบีบอัดเป็น WebP (~4KB/รูป) ทันที
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <input
                    ref={bulkPhotoInputRef}
                    type="file"
                    multiple
                    accept="image/*"
                    onChange={onBulkPhotosUpload}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => bulkPhotoInputRef.current?.click()}
                    disabled={isMatchingPhotos}
                    className="btn bg-white hover:bg-indigo-50 text-indigo-700 text-xs font-bold px-3.5 py-2 rounded-xl border border-indigo-200 shadow-xs flex items-center gap-1.5 transition-all"
                  >
                    {isMatchingPhotos ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" /> กำลังบีบอัดภาพ...
                      </>
                    ) : (
                      <>
                        <Upload className="w-3.5 h-3.5" /> เลือกไฟล์รูปภาพนักเรียน
                      </>
                    )}
                  </button>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                <div className="flex items-center gap-2 text-xs">
                  <span className="font-bold text-emerald-600 flex items-center gap-1">
                    <CheckCircle className="w-4 h-4" /> พบข้อมูล {importData.length} รายการ
                  </span>
                  <span className="text-slate-400">|</span>
                  <span className="font-medium text-indigo-700">
                    มีรูปถ่ายแล้ว {importData.filter(d => d.avatar).length} คน
                  </span>
                  <span className="text-slate-500">
                    (ไม่มีรูป {importData.filter(d => !d.avatar).length} คน จะใช้อิโมจิ)
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <label className="text-xs font-semibold text-slate-600 shrink-0" htmlFor="import-classroom">
                    ห้องเรียน:
                  </label>
                  <select
                    value={importClassroomId}
                    onChange={e => setImportClassroomId(e.target.value)}
                    className="form-input py-1.5 text-xs w-44"
                    id="import-classroom"
                  >
                    <option value="">-- ไม่ระบุห้องเรียน --</option>
                    {classrooms.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </div>
              </div>

              <div className="bg-white rounded-2xl max-h-64 overflow-y-auto border border-indigo-100 shadow-xs">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="sticky top-0 bg-slate-50 border-b border-indigo-100 z-10">
                    <tr>
                      <th className="p-2.5 font-bold text-slate-700 w-14 text-center">รูป</th>
                      <th className="p-2.5 font-bold text-slate-700 w-28">รหัสนักเรียน</th>
                      <th className="p-2.5 font-bold text-slate-700">ชื่อ-นามสกุล</th>
                      <th className="p-2.5 font-bold text-slate-700 w-28">ระดับชั้น/ห้อง</th>
                      <th className="p-2.5 font-bold text-slate-700 w-28">สาขา</th>
                      <th className="p-2.5 font-bold text-slate-700 w-24 text-center">สถานะรูป</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {importData.slice(0, 50).map((s, i) => (
                      <tr key={i} className="hover:bg-indigo-50/40 transition-colors">
                        <td className="p-2 text-center">
                          <UserAvatar
                            avatar={s.avatar}
                            name={s.name}
                            userId={i + 1}
                            size="xs"
                            className="mx-auto border border-indigo-100 rounded-lg"
                          />
                        </td>
                        <td className="p-2.5 text-slate-600 font-mono">{s.student_code || '-'}</td>
                        <td className="p-2.5 text-slate-800 font-semibold">{s.name}</td>
                        <td className="p-2.5 text-slate-600">{s.grade_level || '-'}</td>
                        <td className="p-2.5 text-slate-600">{s.branch || '-'}</td>
                        <td className="p-2 text-center">
                          {s.avatar ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-700">
                              ✓ มีรูป
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-slate-100 text-slate-500">
                              อิโมจิ
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {importData.length > 50 && (
                  <div className="p-2 text-center text-[11px] text-slate-500 bg-slate-50 border-t border-slate-100">
                    แสดงตัวอย่าง 50 รายการแรก จากทั้งหมด {importData.length} รายการ
                  </div>
                )}
              </div>

              <button
                onClick={onImportSubmit}
                disabled={isImporting || isMatchingPhotos}
                className="btn btn-primary w-full py-3 text-sm font-bold shadow-md shadow-indigo-500/20"
              >
                {isImporting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" /> กำลังนำเข้าข้อมูล...
                  </>
                ) : (
                  `ยืนยันการนำเข้านักเรียน ${importData.length} คน`
                )}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
