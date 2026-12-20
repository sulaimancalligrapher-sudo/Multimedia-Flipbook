import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Layers,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  UserCheck,
  UserX,
  Users,
} from 'lucide-react';
import type { CourseScheduleData, SubscriberRegistrant } from '../types/flipbook';
import {
  CUSTOM_ONLY_CLASSROOM_KEY,
  CUSTOM_ONLY_CLASSROOM_SHEET_LABEL,
  isCustomOnlyClassroomValue,
  resolveCourseClassroom,
  resolveCourseProgram,
} from '../utils/courseSchedule';
import {
  deleteRegistrantAdmin,
  fetchRegistrantsAdmin,
  saveRegistrantAdmin,
} from '../utils/sheetsClient';

interface SubscribersAdminTabProps {
  adminToken: string;
  availablePrograms: string[];
  courseSchedule?: CourseScheduleData | null;
  onSessionExpired: (message?: string) => void;
  onNotice: (type: 'success' | 'error', text: string) => void;
}

function createEmptyRegistrant(): SubscriberRegistrant {
  return {
    id: '',
    name: '',
    status: 'مفعّل',
    maxDevices: 1,
    devicesJson: '[]',
    requireLocation: false,
    programId: '',
    classroomId: '',
    photoUrl: '',
    email: '',
    preferredLang: 'ar',
  };
}

export default function SubscribersAdminTab({
  adminToken,
  availablePrograms,
  courseSchedule,
  onSessionExpired,
  onNotice,
}: SubscribersAdminTabProps) {
  const [registrants, setRegistrants] = useState<SubscriberRegistrant[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'disabled'>('all');
  const [programFilter, setProgramFilter] = useState<string>('ALL');
  const [classroomFilter, setClassroomFilter] = useState<string>('ALL');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<SubscriberRegistrant>(createEmptyRegistrant);

  // Bulk assignment state
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkProgramName, setBulkProgramName] = useState('');
  const [bulkClassroomName, setBulkClassroomName] = useState('');

  const programsList = useMemo(() => {
    if (courseSchedule && courseSchedule.programs.length > 0) {
      return courseSchedule.programs;
    }
    return availablePrograms.map((name) => ({
      id: name,
      name,
      isDefault: false,
    }));
  }, [courseSchedule, availablePrograms]);

  const getClassroomsForProgramName = useCallback(
    (progNameOrId: string) => {
      if (!courseSchedule || !progNameOrId) return [];
      const prog = resolveCourseProgram(courseSchedule, progNameOrId);
      return courseSchedule.classrooms.filter((c) => c.programId === prog.id);
    },
    [courseSchedule]
  );

  const draftClassrooms = useMemo(
    () => getClassroomsForProgramName(draft.programId),
    [draft.programId, getClassroomsForProgramName]
  );

  const filterClassrooms = useMemo(() => {
    if (programFilter === 'ALL') return courseSchedule?.classrooms || [];
    return getClassroomsForProgramName(programFilter);
  }, [programFilter, courseSchedule, getClassroomsForProgramName]);

  const bulkClassrooms = useMemo(
    () => getClassroomsForProgramName(bulkProgramName),
    [bulkProgramName, getClassroomsForProgramName]
  );

  const loadList = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchRegistrantsAdmin(adminToken);
      if (res.reauthRequired) {
        onSessionExpired(res.error);
        return;
      }
      if (!res.success) {
        onNotice('error', res.error || 'تعذر جلب سجل المشتركين.');
        return;
      }
      setRegistrants(res.registrants);
    } finally {
      setLoading(false);
    }
  }, [adminToken, onNotice, onSessionExpired]);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  const isDisabled = (status: string) => {
    const s = status.trim().toLowerCase();
    return s.includes('معطل') || s.includes('معطّل') || s.includes('موقوف') || s === 'disabled';
  };

  const resolveDisplayProgramName = useCallback(
    (raw?: string) => {
      if (!raw) return 'غير محدد';
      if (courseSchedule && courseSchedule.programs.length > 0) {
        return resolveCourseProgram(courseSchedule, raw).name;
      }
      return raw;
    },
    [courseSchedule]
  );

  const resolveDisplayClassroomName = useCallback(
    (rawProg?: string, rawCls?: string) => {
      if (isCustomOnlyClassroomValue(rawCls)) return CUSTOM_ONLY_CLASSROOM_SHEET_LABEL;
      if (!rawCls) return 'الافتراضي';
      if (courseSchedule && courseSchedule.programs.length > 0) {
        const prog = resolveCourseProgram(courseSchedule, rawProg);
        const cls = resolveCourseClassroom(courseSchedule, prog.id, rawCls);
        if (cls) return cls.name;
      }
      return rawCls;
    },
    [courseSchedule]
  );

  const counts = useMemo(() => {
    let disabled = 0;
    for (const r of registrants) if (isDisabled(r.status)) disabled++;
    return { total: registrants.length, active: registrants.length - disabled, disabled };
  }, [registrants]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return registrants.filter((r) => {
      if (statusFilter === 'active' && isDisabled(r.status)) return false;
      if (statusFilter === 'disabled' && !isDisabled(r.status)) return false;
      if (programFilter !== 'ALL') {
        const pName = courseSchedule
          ? resolveCourseProgram(courseSchedule, r.programId).id
          : r.programId;
        const targetId = courseSchedule
          ? resolveCourseProgram(courseSchedule, programFilter).id
          : programFilter;
        if (pName !== targetId) return false;
      }
      if (classroomFilter !== 'ALL') {
        if (classroomFilter === CUSTOM_ONLY_CLASSROOM_KEY) {
          if (!isCustomOnlyClassroomValue(r.classroomId)) return false;
        } else if (isCustomOnlyClassroomValue(r.classroomId)) {
          return false;
        } else if (courseSchedule) {
          const p = resolveCourseProgram(courseSchedule, r.programId);
          const c = resolveCourseClassroom(courseSchedule, p.id, r.classroomId);
          if (!c || c.id !== classroomFilter) return false;
        } else if (r.classroomId !== classroomFilter) {
          return false;
        }
      }
      if (!q) return true;
      return (
        r.name.toLowerCase().includes(q) ||
        r.id.toLowerCase().includes(q) ||
        r.programId.toLowerCase().includes(q) ||
        r.classroomId.toLowerCase().includes(q) ||
        (r.email || '').toLowerCase().includes(q)
      );
    });
  }, [registrants, search, statusFilter, programFilter, classroomFilter, courseSchedule]);

  const resetForm = () => {
    setEditingId(null);
    setDraft(createEmptyRegistrant());
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.id.trim() || !draft.name.trim()) {
      onNotice('error', 'يرجى إدخال رقم المشترك (ID) واسمه.');
      return;
    }
    setSaving(true);
    try {
      const res = await saveRegistrantAdmin(adminToken, draft);
      if (res.reauthRequired) {
        onSessionExpired(res.error);
        return;
      }
      if (!res.success) {
        onNotice('error', res.error || 'تعذر حفظ بيانات المشترك.');
        return;
      }
      setRegistrants(res.registrants);
      onNotice(
        'success',
        editingId ? 'تم تحديث بيانات المشترك بنجاح.' : 'تمت إضافة المشترك إلى ورقة ID registrants بنجاح.'
      );
      resetForm();
    } finally {
      setSaving(false);
    }
  };

  const handleBulkAssign = async () => {
    if (selectedIds.length === 0 || !bulkProgramName) {
      onNotice('error', 'اختر مشتركاً واحداً على الأقل وحدد البرنامج.');
      return;
    }
    setSaving(true);
    try {
      let latestList = registrants;
      for (const sid of selectedIds) {
        const reg = registrants.find((r) => r.id === sid);
        if (!reg) continue;
        const res = await saveRegistrantAdmin(adminToken, {
          ...reg,
          programId: bulkProgramName,
          classroomId: bulkClassroomName || reg.classroomId,
        });
        if (res.reauthRequired) {
          onSessionExpired(res.error);
          return;
        }
        if (res.success) latestList = res.registrants;
      }
      setRegistrants(latestList);
      setSelectedIds([]);
      onNotice('success', `تم توزيع ${selectedIds.length} مشتركين على برنامج «${bulkProgramName}» بنجاح.`);
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async (r: SubscriberRegistrant) => {
    setSaving(true);
    try {
      const nextStatus = isDisabled(r.status) ? 'مفعّل' : 'معطّل';
      const res = await saveRegistrantAdmin(adminToken, { ...r, status: nextStatus });
      if (res.reauthRequired) {
        onSessionExpired(res.error);
        return;
      }
      if (!res.success) {
        onNotice('error', res.error || 'تعذر تحديث حالة المشترك.');
        return;
      }
      setRegistrants(res.registrants);
      onNotice('success', `تم تغيير حالة «${r.name}» إلى ${nextStatus}.`);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (r: SubscriberRegistrant) => {
    setSaving(true);
    try {
      const res = await deleteRegistrantAdmin(adminToken, r.id);
      if (res.reauthRequired) {
        onSessionExpired(res.error);
        return;
      }
      if (!res.success) {
        onNotice('error', res.error || 'تعذر حذف المشترك.');
        return;
      }
      setRegistrants(res.registrants);
      if (editingId === r.id) resetForm();
      onNotice('success', `تم حذف المشترك «${r.name}».`);
    } finally {
      setSaving(false);
    }
  };

  const allFilteredSelected =
    filtered.length > 0 && filtered.every((r) => selectedIds.includes(r.id));

  return (
    <div className="space-y-6">
      {/* Compact Stats Header */}
      <div className="grid grid-cols-3 gap-3 sm:gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-4 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-sky-50 text-sky-600 inline-flex items-center justify-center shrink-0">
            <Users className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xl font-bold text-slate-900 font-mono tabular-nums">{counts.total}</div>
            <div className="text-xs text-slate-500">إجمالي المشتركين</div>
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-4 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 inline-flex items-center justify-center shrink-0">
            <UserCheck className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xl font-bold text-slate-900 font-mono tabular-nums">{counts.active}</div>
            <div className="text-xs text-slate-500">مفعّلون</div>
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-4 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-red-50 text-red-600 inline-flex items-center justify-center shrink-0">
            <UserX className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xl font-bold text-slate-900 font-mono tabular-nums">{counts.disabled}</div>
            <div className="text-xs text-slate-500">معطّلون</div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Add / Edit Form */}
        <form
          onSubmit={handleSave}
          className="lg:col-span-4 bg-white rounded-2xl border border-slate-200 p-5 space-y-4"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Plus className="w-4 h-4 text-sky-600" />
              <span>{editingId ? 'تعديل بيانات مشترك' : 'إضافة مشترك جديد'}</span>
            </h2>
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="text-xs font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
              >
                إلغاء
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">رقم المشترك (ID)</label>
              <input
                type="text"
                dir="ltr"
                required
                disabled={Boolean(editingId)}
                value={draft.id}
                onChange={(e) => setDraft((p) => ({ ...p, id: e.target.value }))}
                placeholder="1001"
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs font-mono disabled:bg-slate-50 disabled:text-slate-500 focus:outline-none focus:border-sky-600"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">الحالة</label>
              <select
                value={draft.status}
                onChange={(e) => setDraft((p) => ({ ...p, status: e.target.value }))}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs bg-white focus:outline-none focus:border-sky-600"
              >
                <option value="مفعّل">مفعّل</option>
                <option value="معطّل">معطّل</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">اسم المشترك</label>
            <input
              type="text"
              required
              value={draft.name}
              onChange={(e) => setDraft((p) => ({ ...p, name: e.target.value }))}
              placeholder="مثال: أحمد محمد"
              className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-sky-600"
            />
          </div>

          {/* Program & Classroom Assignment (Cols I & L in ID registrants) */}
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
              <Layers className="w-3.5 h-3.5 text-sky-600" />
              <span>توزيع البرنامج والفصل</span>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                البرنامج التدريبي (عمود I)
              </label>
              {programsList.length > 0 ? (
                <select
                  value={draft.programId}
                  onChange={(e) => {
                    const nextProg = e.target.value;
                    const clsList = getClassroomsForProgramName(nextProg);
                    const defCls = clsList.find((c) => c.isDefault) || clsList[0];
                    setDraft((p) => ({
                      ...p,
                      programId: nextProg,
                      classroomId: isCustomOnlyClassroomValue(p.classroomId)
                        ? p.classroomId
                        : defCls?.name || '',
                    }));
                  }}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs bg-white focus:outline-none focus:border-sky-600"
                >
                  <option value="">— اختر البرنامج —</option>
                  {programsList.map((prog) => (
                    <option key={prog.id} value={prog.name}>
                      {prog.name}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  type="text"
                  value={draft.programId}
                  onChange={(e) => setDraft((p) => ({ ...p, programId: e.target.value }))}
                  placeholder="اسم البرنامج"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs bg-white"
                />
              )}
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                الفصل (عمود L)
              </label>
              <select
                value={draft.classroomId}
                onChange={(e) => setDraft((p) => ({ ...p, classroomId: e.target.value }))}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs bg-white focus:outline-none focus:border-sky-600"
              >
                <option value="">الفصل الافتراضي للبرنامج</option>
                {draftClassrooms.map((cls) => (
                  <option key={cls.id} value={cls.name}>
                    {cls.name}
                  </option>
                ))}
                <option value={CUSTOM_ONLY_CLASSROOM_SHEET_LABEL}>
                  {CUSTOM_ONLY_CLASSROOM_SHEET_LABEL}
                </option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">البريد الإلكتروني</label>
              <input
                type="email"
                dir="ltr"
                value={draft.email || ''}
                onChange={(e) => setDraft((p) => ({ ...p, email: e.target.value }))}
                placeholder="optional@email.com"
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs focus:outline-none focus:border-sky-600"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">اللغة / الأجهزة</label>
              <div className="flex gap-1.5">
                <select
                  value={draft.preferredLang}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      preferredLang: e.target.value as 'ar' | 'th' | 'en',
                    }))
                  }
                  className="flex-1 px-2 py-2 rounded-lg border border-slate-200 text-xs bg-white"
                >
                  <option value="ar">العربية</option>
                  <option value="th">ไทย</option>
                  <option value="en">EN</option>
                </select>
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={draft.maxDevices}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, maxDevices: Math.max(1, Number(e.target.value) || 1) }))
                  }
                  title="الحد الأقصى للأجهزة"
                  className="w-14 px-2 py-2 rounded-lg border border-slate-200 text-xs font-mono text-center"
                />
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              رابط الصورة الشخصية (اختياري)
            </label>
            <input
              type="text"
              dir="ltr"
              value={draft.photoUrl || ''}
              onChange={(e) => setDraft((p) => ({ ...p, photoUrl: e.target.value }))}
              placeholder="https://..."
              className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs focus:outline-none focus:border-sky-600"
            />
          </div>

          <button
            type="submit"
            disabled={saving}
            className="w-full py-2.5 rounded-xl bg-sky-600 text-white text-sm font-semibold hover:bg-sky-700 disabled:opacity-50 cursor-pointer inline-flex items-center justify-center gap-2"
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>{saving ? 'جارٍ الحفظ...' : editingId ? 'تحديث المشترك' : 'إضافة المشترك'}</span>
          </button>
        </form>

        {/* Registrants Table */}
        <div className="lg:col-span-8 bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-bold text-slate-900">
              سجل المشتركين — ورقة <span className="font-mono text-xs text-slate-500">ID registrants</span>
            </h2>
            <button
              type="button"
              onClick={() => void loadList()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>تحديث</span>
            </button>
          </div>

          {/* Search & Filters */}
          <div className="flex flex-wrap gap-2">
            <div className="relative flex-1 min-w-[180px]">
              <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="بحث بالاسم أو الرقم..."
                className="w-full pr-9 pl-3 py-2 rounded-lg border border-slate-200 text-xs focus:outline-none focus:border-sky-600"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | 'active' | 'disabled')}
              className="px-2.5 py-2 rounded-lg border border-slate-200 text-xs bg-white"
            >
              <option value="all">كل الحالات ({counts.total})</option>
              <option value="active">مفعّل ({counts.active})</option>
              <option value="disabled">معطّل ({counts.disabled})</option>
            </select>
            <select
              value={programFilter}
              onChange={(e) => {
                setProgramFilter(e.target.value);
                setClassroomFilter('ALL');
              }}
              className="px-2.5 py-2 rounded-lg border border-slate-200 text-xs bg-white"
            >
              <option value="ALL">كل البرامج</option>
              {programsList.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <select
              value={classroomFilter}
              onChange={(e) => setClassroomFilter(e.target.value)}
              className="px-2.5 py-2 rounded-lg border border-slate-200 text-xs bg-white"
            >
              <option value="ALL">كل الفصول</option>
              {filterClassrooms.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
              <option value={CUSTOM_ONLY_CLASSROOM_KEY}>
                {CUSTOM_ONLY_CLASSROOM_SHEET_LABEL}
              </option>
            </select>
          </div>

          {/* Bulk Program Assignment Bar */}
          {selectedIds.length > 0 && (
            <div className="p-3 rounded-xl bg-sky-50 border border-sky-200 flex flex-wrap items-center gap-2 text-xs">
              <span className="font-bold text-sky-900">محدد ({selectedIds.length}):</span>
              <select
                value={bulkProgramName}
                onChange={(e) => {
                  setBulkProgramName(e.target.value);
                  setBulkClassroomName('');
                }}
                className="px-2.5 py-1.5 rounded-lg border border-sky-200 bg-white text-xs"
              >
                <option value="">اختر البرنامج</option>
                {programsList.map((p) => (
                  <option key={p.id} value={p.name}>
                    {p.name}
                  </option>
                ))}
              </select>
              <select
                value={bulkClassroomName}
                onChange={(e) => setBulkClassroomName(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg border border-sky-200 bg-white text-xs"
              >
                <option value="">الفصل الافتراضي</option>
                {bulkClassrooms.map((c) => (
                  <option key={c.id} value={c.name}>
                    {c.name}
                  </option>
                ))}
                <option value={CUSTOM_ONLY_CLASSROOM_SHEET_LABEL}>
                  {CUSTOM_ONLY_CLASSROOM_SHEET_LABEL}
                </option>
              </select>
              <button
                type="button"
                disabled={saving || !bulkProgramName}
                onClick={() => void handleBulkAssign()}
                className="px-3 py-1.5 rounded-lg bg-sky-600 text-white font-semibold hover:bg-sky-700 disabled:opacity-50 cursor-pointer"
              >
                توزيع المحددين
              </button>
              <button
                type="button"
                onClick={() => setSelectedIds([])}
                className="text-slate-600 hover:text-slate-900 underline cursor-pointer mr-auto"
              >
                إلغاء التحديد
              </button>
            </div>
          )}

          {loading ? (
            <div className="py-12 text-center text-sm text-slate-500">جارٍ تحميل سجل المشتركين...</div>
          ) : filtered.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-500 border border-dashed border-slate-200 rounded-xl bg-slate-50">
              {registrants.length === 0
                ? 'لا يوجد مشتركون مسجلون بعد. أضف أول مشترك من النموذج المجاور.'
                : 'لا توجد نتائج مطابقة للبحث.'}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-right text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2.5 px-2 w-8">
                      <input
                        type="checkbox"
                        checked={allFilteredSelected}
                        onChange={(e) =>
                          setSelectedIds(e.target.checked ? filtered.map((r) => r.id) : [])
                        }
                      />
                    </th>
                    <th className="py-2.5 px-2 font-semibold">ID</th>
                    <th className="py-2.5 px-2 font-semibold">الاسم</th>
                    <th className="py-2.5 px-2 font-semibold">البرنامج / الفصل</th>
                    <th className="py-2.5 px-2 font-semibold">الحالة</th>
                    <th className="py-2.5 px-2 font-semibold text-left">إجراءات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filtered.map((r) => {
                    const disabled = isDisabled(r.status);
                    const checked = selectedIds.includes(r.id);
                    const progLabel = resolveDisplayProgramName(r.programId);
                    const clsLabel = resolveDisplayClassroomName(r.programId, r.classroomId);
                    const isCustomOnly = isCustomOnlyClassroomValue(r.classroomId);
                    return (
                      <tr key={r.id} className={checked ? 'bg-sky-50/40' : 'hover:bg-slate-50'}>
                        <td className="py-2.5 px-2">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) =>
                              setSelectedIds((prev) =>
                                e.target.checked
                                  ? [...prev, r.id]
                                  : prev.filter((id) => id !== r.id)
                              )
                            }
                          />
                        </td>
                        <td className="py-2.5 px-2 font-mono tabular-nums text-slate-700">{r.id}</td>
                        <td className="py-2.5 px-2 font-semibold text-slate-900">
                          <div>{r.name}</div>
                          {r.email && (
                            <div className="text-[11px] font-normal text-slate-400">{r.email}</div>
                          )}
                        </td>
                        <td className="py-2.5 px-2">
                          <div className="flex flex-wrap items-center gap-1">
                            <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-800 text-[10px] font-semibold">
                              {progLabel}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                                isCustomOnly
                                  ? 'bg-purple-100 text-purple-900'
                                  : 'bg-sky-50 text-sky-800'
                              }`}
                            >
                              {clsLabel}
                            </span>
                          </div>
                        </td>
                        <td className="py-2.5 px-2">
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => void handleToggleStatus(r)}
                            className={`px-2 py-0.5 rounded-md text-[11px] font-semibold cursor-pointer ${
                              disabled
                                ? 'bg-red-50 text-red-700 hover:bg-red-100'
                                : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                            }`}
                          >
                            {disabled ? 'معطّل' : 'مفعّل'}
                          </button>
                        </td>
                        <td className="py-2.5 px-2">
                          <div className="flex items-center justify-end gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingId(r.id);
                                setDraft({ ...r });
                              }}
                              title="تعديل"
                              className="p-1.5 rounded-lg text-slate-600 hover:bg-sky-50 hover:text-sky-700 cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => void handleDelete(r)}
                              title="حذف"
                              className="p-1.5 rounded-lg text-red-600 hover:bg-red-50 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
