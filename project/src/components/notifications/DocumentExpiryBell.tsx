import { useEffect, useRef, useState, useCallback } from 'react';
import { Bell, Eye, MessageCircle, X } from 'lucide-react';
import { supabase, type EmployeeDocumentType } from '@/lib/supabase';
import { useI18n } from '@/i18n';
import { resolveStoredUrl } from '@/lib/r2';
import { formatDate, todayStr } from '@/lib/format';
import { buildWhatsAppUrl } from '@/lib/whatsapp';

const WINDOW_DAYS = 60;

type ExpiryAlert = {
  id: string;
  docType: EmployeeDocumentType;
  fileName: string;
  fileUrl: string;
  employeeName: string;
  photoUrl: string | null;
  whatsappNumber: string | null;
  expiryDate: string;
  daysLeft: number;
};

type EmpRow = {
  name: string;
  whatsapp_number: string | null;
  profile_picture: string | null;
};

type DocRow = {
  id: string;
  doc_type: EmployeeDocumentType;
  file_name: string;
  file_path: string;
  expiry_date: string | null;
  employees: EmpRow | null;
};

function docTypeKey(type: EmployeeDocumentType): string {
  switch (type) {
    case 'visa': return 'doc.visa';
    case 'emirates_id': return 'doc.emiratesId';
    case 'passport': return 'doc.passport';
    case 'labour_card': return 'doc.labourCard';
    case 'contract': return 'doc.contract';
    case 'id': return 'doc.id';
    default: return 'doc.other';
  }
}

function daysUntil(dateStr: string): number {
  const target = new Date(`${dateStr}T00:00:00`);
  const today = new Date(`${todayStr()}T00:00:00`);
  return Math.round((target.getTime() - today.getTime()) / 86400000);
}

export default function DocumentExpiryBell({ variant = 'light' }: { variant?: 'light' | 'dark' }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [alerts, setAlerts] = useState<ExpiryAlert[]>([]);
  const [loading, setLoading] = useState(true);
  const rootRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const { data } = await supabase
      .from('employee_documents')
      .select('id, doc_type, file_name, file_path, expiry_date, employees(name, whatsapp_number, profile_picture)')
      .not('expiry_date', 'is', null);

    const rows = (data || []) as unknown as DocRow[];
    const upcoming = rows
      .filter((r) => !!r.expiry_date)
      .map((r) => ({
        ...r,
        daysLeft: daysUntil(r.expiry_date as string),
      }))
      .filter((r) => r.daysLeft <= WINDOW_DAYS)
      .sort((a, b) => a.daysLeft - b.daysLeft);

    const resolved: ExpiryAlert[] = [];
    for (const row of upcoming) {
      const [fileUrl, photoUrl] = await Promise.all([
        resolveStoredUrl(row.file_path, 'documents').catch(() => ''),
        row.employees?.profile_picture
          ? resolveStoredUrl(row.employees.profile_picture, 'documents').catch(() => null)
          : Promise.resolve(null),
      ]);
      resolved.push({
        id: row.id,
        docType: row.doc_type,
        fileName: row.file_name,
        fileUrl,
        employeeName: row.employees?.name || t('dash.unknown'),
        photoUrl,
        whatsappNumber: row.employees?.whatsapp_number || null,
        expiryDate: row.expiry_date as string,
        daysLeft: row.daysLeft,
      });
    }

    setAlerts(resolved);
    setLoading(false);
  }, [t]);

  useEffect(() => {
    load();
    const handler = () => load();
    window.addEventListener('document-expiry-updated', handler);
    return () => window.removeEventListener('document-expiry-updated', handler);
  }, [load]);

  useEffect(() => {
    if (!open) return;
    const onClick = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, [open]);

  const statusText = (daysLeft: number, expiryDate: string): string => {
    void expiryDate;
    if (daysLeft < 0) {
      return Math.abs(daysLeft) === 1
        ? t('notif.expiredOne')
        : t('notif.expired', { days: String(Math.abs(daysLeft)) });
    }
    if (daysLeft === 0) return t('notif.expiresToday');
    if (daysLeft === 1) return t('notif.expiresOne');
    return t('notif.expiresIn', { days: String(daysLeft) });
  };

  const waUrl = (alert: ExpiryAlert): string | null => {
    if (!alert.whatsappNumber) return null;
    const status = alert.daysLeft < 0
      ? t('notif.expiredOn', { date: formatDate(alert.expiryDate) })
      : t('notif.expiresOn', { date: formatDate(alert.expiryDate) });
    const message = t('notif.waRenewal', {
      name: alert.employeeName,
      type: t(docTypeKey(alert.docType) as Parameters<typeof t>[0]),
      status,
    });
    return buildWhatsAppUrl(alert.whatsappNumber, message);
  };

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="relative p-2.5 rounded-xl text-slate-300 hover:text-white hover:bg-white/10 active:scale-[0.94] transition-all"
        aria-label={t('notif.title')}
      >
        <Bell size={20} />
        {!loading && alerts.length > 0 && (
          <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center shadow-glow-sm">
            {alerts.length > 99 ? '99+' : alerts.length}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute end-0 top-12 z-50 w-[min(92vw,380px)] glass-strong rounded-3xl overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b border-white/10">
            <div className="flex items-center gap-2">
              <Bell size={16} className="text-amber-300" />
              <p className="text-sm font-bold text-white">{t('notif.title')}</p>
            </div>
            <button onClick={() => setOpen(false)} className="p-1.5 rounded-xl text-slate-400 hover:text-white hover:bg-white/10 active:scale-[0.94] transition-all">
              <X size={16} />
            </button>
          </div>

          <div className="max-h-[420px] overflow-y-auto">
            {loading ? (
              <div className="flex justify-center py-12">
                <div className="w-7 h-7 border-2 border-amber-500 border-t-transparent rounded-full animate-spin" />
              </div>
            ) : alerts.length === 0 ? (
              <div className="py-12 px-6 text-center">
                <p className="text-sm text-slate-400">{t('notif.empty')}</p>
              </div>
            ) : (
              <ul className="divide-y divide-white/10">
                {alerts.map((alert) => {
                  const expired = alert.daysLeft < 0;
                  const wa = waUrl(alert);
                  return (
                    <li key={alert.id} className="p-3.5 flex gap-3 hover:bg-white/5 transition-colors">
                      {alert.photoUrl ? (
                        <img src={alert.photoUrl} alt="" className="w-10 h-10 rounded-xl object-cover flex-shrink-0" />
                      ) : (
                        <div className="icon-tile w-10 h-10 text-slate-300 font-bold flex-shrink-0">
                          {alert.employeeName.charAt(0).toUpperCase()}
                        </div>
                      )}

                      <div className="flex-1 min-w-0">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-white truncate">{alert.employeeName}</p>
                            <p className="text-xs text-slate-400 truncate">{t(docTypeKey(alert.docType) as Parameters<typeof t>[0])}</p>
                          </div>
                          <span className={`flex-shrink-0 px-2.5 py-1 rounded-full text-[10px] font-semibold border border-white/10 ${expired ? 'bg-rose-500/15 text-rose-300' : 'bg-amber-500/20 text-amber-300'}`}>
                            {statusText(alert.daysLeft, alert.expiryDate)}
                          </span>
                        </div>

                        <p className="text-xs text-slate-400 mt-1">{formatDate(alert.expiryDate)}</p>

                        <div className="flex items-center gap-2 mt-2">
                          {alert.fileUrl && (
                            <a
                              href={alert.fileUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold text-blue-300 hover:bg-white/10 transition-colors"
                            >
                              <Eye size={13} /> {t('notif.view')}
                            </a>
                          )}
                          {wa && (
                            <a
                              href={wa}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold text-emerald-300 hover:bg-white/10 transition-colors"
                            >
                              <MessageCircle size={13} /> {t('notif.remind')}
                            </a>
                          )}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
