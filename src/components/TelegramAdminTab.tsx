import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bell,
  BellOff,
  Bot,
  Check,
  Copy,
  Eye,
  EyeOff,
  Link2,
  MessageSquareText,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Send,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import type {
  CourseScheduleData,
  SubscriberRegistrant,
  TelegramConfig,
  TelegramStudentLink,
  TelegramTemplateKey,
} from '../types/flipbook';
import { getTodayLocalISO, resolveCourseProgram } from '../utils/courseSchedule';
import { fetchRegistrantsAdmin } from '../utils/sheetsClient';
import {
  TELEGRAM_TEMPLATE_META,
  deleteTelegramUserAdmin,
  fetchTelegramConfigAdmin,
  fetchTelegramUsersAdmin,
  linkTelegramUserAdmin,
  normalizeTelegramConfig,
  registerTelegramWebhookAdmin,
  saveTelegramConfigAdmin,
  sendTelegramNotificationAdmin,
  testTelegramBotAdmin,
  toggleTelegramUserAdmin,
} from '../utils/telegramClient';

interface TelegramAdminTabProps {
  adminToken: string;
  courseSchedule?: CourseScheduleData | null;
  defaultWebhookUrl?: string;
  onSessionExpired: (message?: string) => void;
  onNotice: (type: 'success' | 'error', text: string) => void;
}

type SubTab = 'setup' | 'users' | 'send';

export default function TelegramAdminTab({
  adminToken,
  courseSchedule,
  defaultWebhookUrl = '',
  onSessionExpired,
  onNotice,
}: TelegramAdminTabProps) {
  const [subTab, setSubTab] = useState<SubTab>('setup');
  const [config, setConfig] = useState<TelegramConfig>(() => normalizeTelegramConfig());
  const [users, setUsers] = useState<TelegramStudentLink[]>([]);
  const [registrants, setRegistrants] = useState<SubscriberRegistrant[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testingBot, setTestingBot] = useState(false);
  const [settingWebhook, setSettingWebhook] = useState(false);
  const [testingAdmin, setTestingAdmin] = useState(false);
  const [sending, setSending] = useState(false);
  const [showToken, setShowToken] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  // Manual link form
  const [searchUsers, setSearchUsers] = useState('');
  const [manualRegId, setManualRegId] = useState('');
  const [manualStudentId, setManualStudentId] = useState('');
  const [manualStudentName, setManualStudentName] = useState('');
  const [manualChatId, setManualChatId] = useState('');
  const [manualUsername, setManualUsername] = useState('');

  // Manual broadcast form
  const [sendTarget, setSendTarget] = useState<'all' | 'program' | 'selected'>('all');
  const [sendProgramId, setSendProgramId] = useState('');
  const [selectedStudentIds, setSelectedStudentIds] = useState<string[]>([]);
  const [msgText, setMsgText] = useState('');
  const [templateFilter, setTemplateFilter] = useState<'all' | 'student' | 'admin'>('all');

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [cfgRes, usrRes, regRes] = await Promise.all([
        fetchTelegramConfigAdmin(adminToken),
        fetchTelegramUsersAdmin(adminToken),
        fetchRegistrantsAdmin(adminToken),
      ]);
      if (cfgRes.reauthRequired || usrRes.reauthRequired || regRes.reauthRequired) {
        onSessionExpired(cfgRes.error || usrRes.error || regRes.error);
        return;
      }
      if (cfgRes.success && cfgRes.config) {
        setConfig({
          ...cfgRes.config,
          webhookUrl: cfgRes.config.webhookUrl || defaultWebhookUrl,
        });
      }
      if (usrRes.success) setUsers(usrRes.users);
      if (regRes.success) setRegistrants(regRes.registrants);
    } finally {
      setLoading(false);
    }
  }, [adminToken, defaultWebhookUrl, onSessionExpired]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleSaveConfig = async () => {
    setSaving(true);
    try {
      const res = await saveTelegramConfigAdmin(adminToken, config);
      if (res.reauthRequired) {
        onSessionExpired(res.error);
        return;
      }
      if (!res.success) {
        onNotice('error', res.error || 'تعذر حفظ إعدادات تيليغرام.');
        return;
      }
      if (res.config) setConfig(res.config);
      onNotice('success', res.message || 'تم حفظ إعدادات تيليغرام في Google Sheets بنجاح!');
    } finally {
      setSaving(false);
    }
  };

  const handleTestBot = async () => {
    if (!config.botToken.trim()) {
      onNotice('error', 'أدخل رمز البوت (Bot Token) أولاً.');
      return;
    }
    setTestingBot(true);
    try {
      const res = await testTelegramBotAdmin(adminToken, config.botToken.trim());
      if (res.reauthRequired) {
        onSessionExpired(res.error);
        return;
      }
      if (!res.success) {
        onNotice('error', res.error || 'تعذر التحقق من البوت.');
        return;
      }
      const cleanUser = (res.botUsername || '').replace(/^@/, '');
      if (cleanUser) {
        setConfig((prev) => ({ ...prev, botUsername: cleanUser }));
      }
      onNotice(
        'success',
        `تم التحقق بنجاح! البوت: ${res.firstName || ''} ${cleanUser ? `(@${cleanUser})` : ''} — اضغط «حفظ الإعدادات».`
      );
    } finally {
      setTestingBot(false);
    }
  };

  const handleSetWebhook = async () => {
    const targetUrl = (config.webhookUrl || defaultWebhookUrl).trim();
    if (!config.botToken.trim() || !targetUrl) {
      onNotice('error', 'تأكد من إدخال رمز البوت ورابط Apps Script.');
      return;
    }
    setSettingWebhook(true);
    try {
      const res = await registerTelegramWebhookAdmin(adminToken, config.botToken.trim(), targetUrl);
      if (res.reauthRequired) {
        onSessionExpired(res.error);
        return;
      }
      if (!res.success) {
        onNotice('error', res.error || 'فشل تسجيل Webhook.');
        return;
      }
      setConfig((prev) => ({ ...prev, webhookUrl: targetUrl }));
      onNotice('success', 'تم ربط Webhook البوت بنجاح! يمكن للمشتركين الآن إرسال رقم الـ ID للربط التلقائي.');
    } finally {
      setSettingWebhook(false);
    }
  };

  const handleTestAdminAlert = async () => {
    if (!config.adminChatId.trim()) {
      onNotice('error', 'أدخل معرّف المشرف (Admin Chat ID) أولاً.');
      return;
    }
    setTestingAdmin(true);
    try {
      const res = await sendTelegramNotificationAdmin(adminToken, {
        chatId: config.adminChatId.trim(),
        message: '<b>رسالة اختبار للمشرف</b>\nتم ربط تنبيهات إدارة الكتاب التفاعلي عبر تيليغرام بنجاح.',
      });
      if (res.reauthRequired) {
        onSessionExpired(res.error);
        return;
      }
      if (!res.success) {
        onNotice('error', res.error || 'تعذر إرسال رسالة الاختبار. تأكد من حفظ رمز البوت أولاً ومن مراسلة البوت بحساب المشرف.');
        return;
      }
      onNotice('success', 'تم إرسال رسالة الاختبار إلى حساب المشرف في تيليغرام!');
    } finally {
      setTestingAdmin(false);
    }
  };

  const handleManualLink = async (e: React.FormEvent) => {
    e.preventDefault();
    const sid = manualStudentId.trim();
    const cid = manualChatId.trim();
    if (!sid || !cid) {
      onNotice('error', 'أدخل رقم المشترك (ID) و Chat ID.');
      return;
    }
    const res = await linkTelegramUserAdmin(adminToken, {
      studentId: sid,
      studentName: manualStudentName.trim() || sid,
      chatId: cid,
      telegramUsername: manualUsername.trim(),
    });
    if (res.reauthRequired) {
      onSessionExpired(res.error);
      return;
    }
    if (!res.success) {
      onNotice('error', res.error || 'تعذر ربط المشترك.');
      return;
    }
    setUsers(res.users);
    setManualRegId('');
    setManualStudentId('');
    setManualStudentName('');
    setManualChatId('');
    setManualUsername('');
    onNotice('success', 'تم ربط المشترك بنجاح في ورقة تيليغرام_الطلاب!');
  };

  const handleToggleUser = async (u: TelegramStudentLink) => {
    const res = await toggleTelegramUserAdmin(adminToken, u.studentId, !u.enabled);
    if (res.reauthRequired) {
      onSessionExpired(res.error);
      return;
    }
    if (res.success) {
      setUsers(res.users);
      onNotice('success', !u.enabled ? `تم تفعيل إشعارات ${u.studentName}` : `تم إيقاف إشعارات ${u.studentName}`);
    }
  };

  const handleDeleteUser = async (u: TelegramStudentLink) => {
    const res = await deleteTelegramUserAdmin(adminToken, u.studentId);
    if (res.reauthRequired) {
      onSessionExpired(res.error);
      return;
    }
    if (res.success) {
      setUsers(res.users);
      onNotice('success', `تم فك ربط ${u.studentName}.`);
    }
  };

  const buildTodayScheduleReminder = () => {
    const todayISO = getTodayLocalISO();
    if (!courseSchedule) {
      return `<b>تذكير بدرس اليوم (${todayISO})</b>\nيسعدنا دخولكم إلى الكتاب التفاعلي لإتمام درس اليوم والواجبات المطلوبة.`;
    }
    const todayDays = courseSchedule.days.filter((d) => d.date === todayISO);
    if (todayDays.length === 0) {
      return `<b>تذكير للمشتركين (${todayISO})</b>\nيرجى مراجعة تقويم دروسكم داخل الكتاب التفاعلي لإنجاز التمارين في وقتها.`;
    }
    const groupMap = new Map(courseSchedule.groups.map((g) => [g.id, g]));
    const lines = [`<b>تذكير بدرس اليوم (${todayISO}):</b>`];
    for (const d of todayDays.slice(0, 6)) {
      const prog = resolveCourseProgram(courseSchedule, d.programId);
      const names = d.groupIds
        .map((gid) => groupMap.get(gid)?.name)
        .filter((x): x is string => Boolean(x));
      lines.push(
        `• <b>${prog.name}</b>${d.startTime ? ` (${d.startTime})` : ''}${names.length ? ` — ${names.join('، ')}` : ''}`
      );
    }
    lines.push('\nيرجى الدخول إلى الكتاب التفاعلي لمتابعة الدرس.');
    return lines.join('\n');
  };

  const handleSendBroadcast = async () => {
    if (!msgText.trim()) {
      onNotice('error', 'اكتب نص الرسالة أولاً.');
      return;
    }
    let payload: Parameters<typeof sendTelegramNotificationAdmin>[1] = {
      message: msgText.trim(),
    };
    if (sendTarget === 'all') {
      payload.broadcastAll = true;
    } else if (sendTarget === 'program') {
      if (!sendProgramId || !courseSchedule) {
        onNotice('error', 'اختر برنامجاً محدداً.');
        return;
      }
      const targetProgId = resolveCourseProgram(courseSchedule, sendProgramId).id;
      const ids = registrants
        .filter((r) => resolveCourseProgram(courseSchedule, r.programId).id === targetProgId)
        .map((r) => r.id);
      if (ids.length === 0) {
        onNotice('error', 'لا يوجد مشتركين مسجلين في هذا البرنامج.');
        return;
      }
      payload.studentIds = ids;
    } else {
      if (selectedStudentIds.length === 0) {
        onNotice('error', 'حدد مشتركاً واحداً على الأقل.');
        return;
      }
      payload.studentIds = selectedStudentIds;
    }

    setSending(true);
    try {
      const res = await sendTelegramNotificationAdmin(adminToken, payload);
      if (res.reauthRequired) {
        onSessionExpired(res.error);
        return;
      }
      if (!res.success) {
        onNotice('error', res.error || 'تعذر إرسال الرسالة.');
        return;
      }
      onNotice('success', res.message || `تم الإرسال إلى ${res.sentCount || 0} مشترك.`);
    } finally {
      setSending(false);
    }
  };

  const filteredUsers = useMemo(() => {
    const q = searchUsers.trim().toLowerCase();
    return users.filter(
      (u) =>
        !q ||
        u.studentName.toLowerCase().includes(q) ||
        u.studentId.toLowerCase().includes(q) ||
        (u.telegramUsername || '').toLowerCase().includes(q) ||
        u.chatId.includes(q)
    );
  }, [users, searchUsers]);

  const updateTemplate = (key: TelegramTemplateKey, patch: { enabled?: boolean; text?: string }) => {
    setConfig((prev) => ({
      ...prev,
      templates: {
        ...prev.templates,
        [key]: {
          ...prev.templates[key],
          ...patch,
        },
      },
    }));
  };

  const botLink = config.botUsername ? `https://t.me/${config.botUsername}` : '';

  return (
    <div dir="rtl" className="space-y-6">
      {/* Header */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Bot className="w-5 h-5 text-sky-600" />
            <h2 className="text-lg font-bold text-slate-900">بوت تيليغرام والإشعارات</h2>
            <span
              className={`px-2 py-0.5 rounded-lg text-[10px] font-bold border ${
                config.enabled
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                  : 'bg-slate-100 text-slate-600 border-slate-200'
              }`}
            >
              {config.enabled ? 'مفعّل' : 'متوقف'}
            </span>
          </div>
          <p className="text-xs text-slate-500">
            ربط تلقائي للمشتركين برقم الـ ID (تيليغرام_الطلاب)، إشعار تسليم الواجب للإدارة، إشعار التصحيح للمشترك، والإرسال الجماعي.
          </p>
        </div>

        <button
          type="button"
          disabled={loading}
          onClick={() => void loadAll()}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer self-start sm:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>تحديث البيانات</span>
        </button>
      </div>

      {/* Sub-Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        {(
          [
            { id: 'setup', label: 'إعدادات البوت والربط', icon: ShieldCheck },
            { id: 'users', label: `المشتركين المربوطين (${users.length})`, icon: Users },
            { id: 'send', label: 'إرسال إشعارات وقوالب', icon: MessageSquareText },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = subTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setSubTab(item.id)}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold cursor-pointer ${
                active
                  ? 'bg-slate-900 text-white'
                  : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* SUB-TAB 1: SETUP */}
      {subTab === 'setup' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-8 bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
            <label className="flex items-center gap-2.5 p-3 rounded-xl bg-sky-50/70 border border-sky-200 cursor-pointer">
              <input
                type="checkbox"
                checked={config.enabled}
                onChange={(e) => setConfig((p) => ({ ...p, enabled: e.target.checked }))}
              />
              <span className="text-xs font-bold text-slate-900">
                تفعيل إشعارات تيليغرام التلقائية (الترحيب + تسليم الواجبات للإدارة + تصحيح المعلم للمشترك)
              </span>
            </label>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700">
                رمز البوت (Bot Token من @BotFather)
              </label>
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <input
                    type={showToken ? 'text' : 'password'}
                    value={config.botToken}
                    onChange={(e) => setConfig((p) => ({ ...p, botToken: e.target.value }))}
                    placeholder="123456789:ABCdefGHIjklMNO..."
                    className="w-full px-3 py-2 pl-9 rounded-xl border border-slate-200 text-xs font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => setShowToken((v) => !v)}
                    className="absolute top-1/2 -translate-y-1/2 left-2.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                    aria-label="إظهار أو إخفاء الرمز"
                  >
                    {showToken ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                <button
                  type="button"
                  disabled={testingBot}
                  onClick={() => void handleTestBot()}
                  className="px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-bold text-slate-800 cursor-pointer shrink-0 disabled:opacity-50"
                >
                  {testingBot ? 'جارٍ الفحص...' : 'اختبار البوت'}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700">
                  معرّف البوت (Username بدون @)
                </label>
                <input
                  type="text"
                  value={config.botUsername}
                  onChange={(e) =>
                    setConfig((p) => ({ ...p, botUsername: e.target.value.replace(/^@/, '') }))
                  }
                  placeholder="MyFlipbookBot"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-mono"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700">
                  معرّف المشرف (Admin Chat ID)
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={config.adminChatId}
                    onChange={(e) => setConfig((p) => ({ ...p, adminChatId: e.target.value }))}
                    placeholder="مثال: 987654321"
                    className="flex-1 px-3 py-2 rounded-xl border border-slate-200 text-xs font-mono"
                  />
                  <button
                    type="button"
                    disabled={testingAdmin}
                    onClick={() => void handleTestAdminAlert()}
                    className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[11px] font-bold text-slate-700 cursor-pointer shrink-0 disabled:opacity-50"
                  >
                    {testingAdmin ? '...' : 'اختبار'}
                  </button>
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700">
                رابط Webhook (رابط Google Apps Script الخاص بكتابك)
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="url"
                  value={config.webhookUrl}
                  onChange={(e) => setConfig((p) => ({ ...p, webhookUrl: e.target.value }))}
                  placeholder="https://script.google.com/macros/s/.../exec"
                  className="flex-1 px-3 py-2 rounded-xl border border-slate-200 text-xs font-mono"
                />
                <button
                  type="button"
                  disabled={settingWebhook}
                  onClick={() => void handleSetWebhook()}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 cursor-pointer shrink-0 disabled:opacity-50"
                >
                  <Link2 className="w-3.5 h-3.5" />
                  <span>{settingWebhook ? 'جارٍ الربط...' : 'ربط Webhook'}</span>
                </button>
              </div>
              <p className="text-[11px] text-slate-500">
                بعد تحديث كود Apps Script ونشره (New Deployment)، اضغط «ربط Webhook» ليستقبل البوت أرقام المشتركين تلقائياً.
              </p>
            </div>

            <div className="pt-2 flex justify-end">
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSaveConfig()}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-sky-600 text-white text-xs font-bold hover:bg-sky-700 cursor-pointer disabled:opacity-50"
              >
                <Save className="w-4 h-4" />
                <span>{saving ? 'جارٍ الحفظ...' : 'حفظ إعدادات تيليغرام'}</span>
              </button>
            </div>
          </div>

          {/* Right Quick Card */}
          <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
            <h3 className="text-sm font-bold text-slate-900">خطوات الربط السريع</h3>
            <ol className="text-xs text-slate-600 space-y-2 list-decimal list-inside leading-relaxed">
              <li>حدّث كود <strong>Apps Script</strong> من تبويب «ربط Google Sheets» وشغّل «تهيئة الأوراق».</li>
              <li>أدخل <strong>Bot Token</strong> واضغط «اختبار البوت».</li>
              <li>أدخل <strong>Admin Chat ID</strong> (احصل عليه من <code className="font-mono">@userinfobot</code>).</li>
              <li>اضغط <strong>«حفظ الإعدادات»</strong> ثم <strong>«ربط Webhook»</strong>.</li>
            </ol>

            {botLink && (
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                <div className="text-[11px] font-bold text-slate-700">رابط البوت للمشتركين:</div>
                <div className="font-mono text-[11px] text-sky-700 break-all">{botLink}</div>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard.writeText(botLink);
                    setCopiedLink(true);
                    window.setTimeout(() => setCopiedLink(false), 1800);
                  }}
                  className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  {copiedLink ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedLink ? 'تم النسخ' : 'نسخ رابط البوت'}</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUB-TAB 2: LINKED STUDENTS */}
      {subTab === 'users' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Manual Link Form */}
          <form
            onSubmit={handleManualLink}
            className="lg:col-span-4 bg-white rounded-2xl border border-slate-200 p-5 space-y-3"
          >
            <h3 className="text-sm font-bold text-slate-900 inline-flex items-center gap-1.5">
              <UserPlus className="w-4 h-4 text-sky-600" />
              <span>ربط مشترك يدوياً</span>
            </h3>
            {registrants.length > 0 && (
              <select
                value={manualRegId}
                onChange={(e) => {
                  const id = e.target.value;
                  setManualRegId(id);
                  const reg = registrants.find((r) => r.id === id);
                  if (reg) {
                    setManualStudentId(reg.id);
                    setManualStudentName(reg.name);
                  }
                }}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs"
              >
                <option value="">اختر من ID registrants...</option>
                {registrants.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.id} — {r.name}
                  </option>
                ))}
              </select>
            )}
            <input
              type="text"
              value={manualStudentId}
              onChange={(e) => setManualStudentId(e.target.value)}
              placeholder="رقم المشترك (ID)"
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-mono"
            />
            <input
              type="text"
              value={manualStudentName}
              onChange={(e) => setManualStudentName(e.target.value)}
              placeholder="اسم المشترك"
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
            />
            <input
              type="text"
              value={manualChatId}
              onChange={(e) => setManualChatId(e.target.value)}
              placeholder="Telegram Chat ID"
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-mono"
            />
            <input
              type="text"
              value={manualUsername}
              onChange={(e) => setManualUsername(e.target.value)}
              placeholder="@username (اختياري)"
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-mono"
            />
            <button
              type="submit"
              className="w-full py-2 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 cursor-pointer"
            >
              حفظ الربط
            </button>
          </form>

          {/* Linked Users List */}
          <div className="lg:col-span-8 bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900">
                المشتركين المربوطين ({users.length})
              </h3>
              <div className="relative w-full sm:w-56">
                <Search className="w-3.5 h-3.5 text-slate-400 pointer-events-none absolute top-1/2 -translate-y-1/2 right-2.5" />
                <input
                  type="text"
                  value={searchUsers}
                  onChange={(e) => setSearchUsers(e.target.value)}
                  placeholder="بحث بالاسم أو ID..."
                  className="w-full pr-8 pl-2.5 py-1.5 rounded-xl border border-slate-200 text-xs"
                />
              </div>
            </div>

            {filteredUsers.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-xl">
                لا يوجد مشتركين مربوطين بالبوت بعد. بمجرد أن يرسل المشترك رقم الـ ID للبوت سيظهر هنا تلقائياً.
              </div>
            ) : (
              <div className="space-y-2">
                {filteredUsers.map((u) => (
                  <div
                    key={u.studentId}
                    className="p-3 rounded-xl border border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-slate-50/50"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-900 truncate">
                        {u.studentName}{' '}
                        <span className="font-mono text-[11px] text-slate-500">({u.studentId})</span>
                      </div>
                      <div className="text-[11px] text-slate-500 font-mono">
                        Chat ID: {u.chatId}
                        {u.telegramUsername ? ` · ${u.telegramUsername}` : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleToggleUser(u)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                          u.enabled
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                            : 'bg-slate-100 border-slate-200 text-slate-600'
                        }`}
                      >
                        {u.enabled ? <Bell className="w-3 h-3" /> : <BellOff className="w-3 h-3" />}
                        <span>{u.enabled ? 'مفعّل' : 'موقوف'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteUser(u)}
                        className="p-1.5 rounded-lg text-red-600 hover:bg-red-50 cursor-pointer"
                        title="فك الربط"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUB-TAB 3: BROADCAST & TEMPLATES */}
      {subTab === 'send' && (
        <div className="space-y-6">
          {/* Manual Send Card */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
            <h3 className="text-sm font-bold text-slate-900 inline-flex items-center gap-1.5">
              <Send className="w-4 h-4 text-sky-600" />
              <span>إرسال إشعار يدوي / تذكير بدرس اليوم</span>
            </h3>

            <div className="flex flex-wrap gap-2">
              {(
                [
                  { id: 'all', label: `كل المربوطين (${users.filter((u) => u.enabled).length})` },
                  { id: 'program', label: 'حسب البرنامج' },
                  { id: 'selected', label: 'مشتركين محددين' },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setSendTarget(t.id)}
                  className={`px-3 py-1.5 rounded-xl border text-xs font-bold cursor-pointer ${
                    sendTarget === t.id
                      ? 'bg-sky-600 text-white border-sky-600'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {sendTarget === 'program' && courseSchedule && (
              <select
                value={sendProgramId}
                onChange={(e) => setSendProgramId(e.target.value)}
                className="w-full sm:w-72 px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs"
              >
                <option value="">اختر البرنامج...</option>
                {courseSchedule.programs.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            )}

            {sendTarget === 'selected' && (
              <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto p-2.5 rounded-xl border border-slate-200 bg-slate-50">
                {users.length === 0 ? (
                  <span className="text-xs text-slate-500">لا يوجد مشتركين مربوطين بعد.</span>
                ) : (
                  users.map((u) => {
                    const checked = selectedStudentIds.includes(u.studentId);
                    return (
                      <button
                        key={u.studentId}
                        type="button"
                        onClick={() =>
                          setSelectedStudentIds((prev) =>
                            checked ? prev.filter((id) => id !== u.studentId) : [...prev, u.studentId]
                          )
                        }
                        className={`px-2.5 py-1 rounded-lg border text-xs font-semibold cursor-pointer ${
                          checked
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-white text-slate-700 border-slate-200'
                        }`}
                      >
                        {u.studentName} ({u.studentId})
                      </button>
                    );
                  })
                )}
              </div>
            )}

            {/* Quick Template Chips */}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-semibold text-slate-500">قوالب سريعة:</span>
              <button
                type="button"
                onClick={() => setMsgText(buildTodayScheduleReminder())}
                className="px-2.5 py-1 rounded-lg border border-sky-200 bg-sky-50 text-sky-800 text-[11px] font-semibold hover:bg-sky-100 cursor-pointer"
              >
                تذكير بدرس اليوم
              </button>
              <button
                type="button"
                onClick={() =>
                  setMsgText(
                    '<b>تمت مراجعة الواجبات</b>\nيمكنكم الدخول إلى الكتاب التفاعلي للاطلاع على ملاحظات المعلم.'
                  )
                }
                className="px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 text-slate-700 text-[11px] font-semibold hover:bg-slate-100 cursor-pointer"
              >
                تصحيح الواجبات
              </button>
              <button
                type="button"
                onClick={() =>
                  setMsgText(
                    '<b>إعلان إداري</b>\nيرجى مراجعة الجدول اليومي داخل الكتاب التفاعلي وإتمام التمارين المطلوبة لهذا الأسبوع.'
                  )
                }
                className="px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 text-slate-700 text-[11px] font-semibold hover:bg-slate-100 cursor-pointer"
              >
                إعلان إداري
              </button>
            </div>

            <textarea
              rows={4}
              value={msgText}
              onChange={(e) => setMsgText(e.target.value)}
              placeholder="اكتب نص الرسالة... (يدعم وسوم HTML البسيطة مثل <b>نص عريض</b>)"
              className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-xs leading-relaxed"
            />

            <div className="flex justify-end">
              <button
                type="button"
                disabled={sending}
                onClick={() => void handleSendBroadcast()}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-sky-600 text-white text-xs font-bold hover:bg-sky-700 cursor-pointer disabled:opacity-50"
              >
                <Send className="w-4 h-4" />
                <span>{sending ? 'جارٍ الإرسال...' : 'إرسال عبر تيليغرام'}</span>
              </button>
            </div>
          </div>

          {/* Editable Core Auto-Templates */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">قوالب الرسائل التلقائية</h3>
                <p className="text-xs text-slate-500">
                  عدّل نص أو تفعيل كل رسالة تلقائية ثم اضغط «حفظ القوالب».
                </p>
              </div>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSaveConfig()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 cursor-pointer disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{saving ? 'جارٍ الحفظ...' : 'حفظ القوالب'}</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'all', label: `الكل (${TELEGRAM_TEMPLATE_META.length})` },
                  {
                    id: 'student',
                    label: `للمشترك (${TELEGRAM_TEMPLATE_META.filter((m) => m.audience === 'student').length})`,
                  },
                  {
                    id: 'admin',
                    label: `للإدارة (${TELEGRAM_TEMPLATE_META.filter((m) => m.audience === 'admin').length})`,
                  },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setTemplateFilter(tab.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                    templateFilter === tab.id
                      ? 'bg-sky-600 text-white border-sky-600'
                      : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {TELEGRAM_TEMPLATE_META.filter(
                (meta) => templateFilter === 'all' || meta.audience === templateFilter
              ).map((meta) => {
                const entry = config.templates[meta.key];
                return (
                  <div
                    key={meta.key}
                    className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold text-slate-900">{meta.labelAr}</span>
                          <span
                            className={`text-[10px] font-bold px-1.5 py-0.5 rounded border ${
                              meta.audience === 'admin'
                                ? 'bg-amber-50 text-amber-800 border-amber-200'
                                : 'bg-sky-50 text-sky-800 border-sky-200'
                            }`}
                          >
                            {meta.audience === 'admin' ? 'للإدارة' : 'للمشترك'}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 mt-0.5">{meta.descriptionAr}</p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => updateTemplate(meta.key, { text: meta.defaultText })}
                          title="استعادة النص الافتراضي"
                          className="p-1 rounded-lg text-slate-500 hover:bg-slate-200 cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                        </button>
                        <input
                          type="checkbox"
                          checked={entry.enabled}
                          onChange={(e) => updateTemplate(meta.key, { enabled: e.target.checked })}
                        />
                      </div>
                    </div>

                    <textarea
                      rows={3}
                      value={entry.text}
                      onChange={(e) => updateTemplate(meta.key, { text: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs leading-relaxed"
                    />

                    <div className="flex flex-wrap gap-1 text-[10px]">
                      {meta.variables.map((v) => (
                        <button
                          key={v.token}
                          type="button"
                          onClick={() =>
                            updateTemplate(meta.key, { text: `${entry.text} ${v.token}` })
                          }
                          className="px-1.5 py-0.5 rounded bg-white border border-slate-200 text-slate-600 hover:bg-slate-100 font-mono cursor-pointer"
                          title={v.label}
                        >
                          {v.token}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
