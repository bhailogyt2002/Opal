import { useState } from 'react';
import { ArrowDownToLine, ArrowUpFromLine, FileText, Handshake, Plus, Receipt, type LucideIcon } from 'lucide-react';
import Button from '@/components/ui/Button';
import QuoteBuilder from '@/components/vault/quote/QuoteBuilder';
import VaultDocumentList from '@/components/vault/VaultDocumentList';
import VoucherEditor from '@/components/vault/VoucherEditor';
import BlankLetterModal from '@/components/documents/BlankLetterModal';
import { bilingualLabel, QUOTE_KIND_NAMES, type QuoteKind } from '@/lib/quoteDocument';
import type { DocumentAssets } from '@/lib/voucherAssets';
import { fetchDocumentMedia, normalizeQuoteDocument, type VoucherDocumentRecord } from '@/lib/voucherDocuments';
import { VOUCHER_KINDS, voucherKindOrder, type VoucherKind } from '@/lib/voucherTypes';

const QUOTE_ENTRIES: { kind: QuoteKind; icon: LucideIcon; description: string }[] = [
  { kind: 'quotation', icon: FileText, description: 'Lump-sum or itemized price offer' },
  { kind: 'invoice', icon: Receipt, description: 'Bill with advances and balance due' },
  { kind: 'agreement', icon: Handshake, description: 'Contract with itemized schedule and clauses' },
];

const VOUCHER_ICONS: Record<VoucherKind, LucideIcon> = {
  received: ArrowDownToLine,
  payment: ArrowUpFromLine,
};

type QuoteSession = { kind: QuoteKind; record: VoucherDocumentRecord | null };

const TABS: { kind: QuoteKind; label: string }[] = [
  { kind: 'quotation', label: 'Quotations' },
  { kind: 'agreement', label: 'Agreements' },
  { kind: 'invoice', label: 'Invoices' },
];

export default function VoucherVault() {
  const [assets, setAssets] = useState<DocumentAssets>({ signature: null, stamp: null });
  const [menuOpen, setMenuOpen] = useState(false);
  const [openBlankLetter, setOpenBlankLetter] = useState(false);
  const [quoteSession, setQuoteSession] = useState<QuoteSession | null>(null);
  const [activeVoucher, setActiveVoucher] = useState<VoucherKind | null>(null);
  const [activeTab, setActiveTab] = useState<QuoteKind>('quotation');
  const [listVersion, setListVersion] = useState(0);
  const [openError, setOpenError] = useState('');

  const openNewQuote = (kind: QuoteKind) => {
    setMenuOpen(false);
    setActiveTab(kind);
    setQuoteSession({ kind, record: null });
  };

  const openSavedQuote = async (record: VoucherDocumentRecord) => {
    try {
      const media = await fetchDocumentMedia(record.id);
      if (media) setAssets(media.assets);
      setOpenError('');
      setQuoteSession({
        kind: record.kind,
        record: { ...record, media, document: normalizeQuoteDocument(record.document) },
      });
    } catch (err) {
      setOpenError(err instanceof Error ? `Could not open this document: ${err.message}` : 'Could not open this document.');
    }
  };

  const onQuoteSaved = (record: VoucherDocumentRecord) => {
    setActiveTab(record.kind);
    setListVersion((version) => version + 1);
  };

  const openVoucher = (kind: VoucherKind) => {
    setMenuOpen(false);
    setActiveVoucher(kind);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-100">Voucher Vault</h1>
          <p className="text-sm text-slate-400 mt-1">Prepare quotations, invoices, agreements and vouchers with your signature and stamp.</p>
        </div>

        <div className="relative self-start sm:self-auto">
          <Button icon={<Plus size={16} />} onClick={() => setMenuOpen((open) => !open)}>
            Create
          </Button>
          {menuOpen && (
            <>
              <div className="fixed inset-0 z-10" onClick={() => setMenuOpen(false)} aria-hidden="true" />
              <div className="absolute right-0 mt-2 w-80 z-20 rounded-2xl glass bg-white/[0.055] border border-white/10 shadow-xl p-1.5">
                {QUOTE_ENTRIES.map(({ kind, icon: Icon, description }) => (
                  <MenuEntry
                    key={kind}
                    icon={Icon}
                    title={bilingualLabel(QUOTE_KIND_NAMES[kind])}
                    description={description}
                    onSelect={() => openNewQuote(kind)}
                  />
                ))}
                <div className="my-1.5 h-px bg-white/[0.06]" />
                {voucherKindOrder.map((kind) => (
                  <MenuEntry
                    key={kind}
                    icon={VOUCHER_ICONS[kind]}
                    title={VOUCHER_KINDS[kind].label}
                    description={VOUCHER_KINDS[kind].description}
                    onSelect={() => openVoucher(kind)}
                  />
                ))}
                <div className="my-1.5 h-px bg-white/[0.06]" />
                <MenuEntry
                  icon={FileText}
                  title="Blank Letterhead"
                  description="Custom letterhead, heading & manual text"
                  onSelect={() => {
                    setMenuOpen(false);
                    setOpenBlankLetter(true);
                  }}
                />
              </div>
            </>
          )}
        </div>
      </div>

      <div role="tablist" aria-label="Document types" className="inline-flex max-w-full overflow-x-auto rounded-xl bg-white/[0.06] p-1">
        {TABS.map(({ kind, label }) => {
          const selected = activeTab === kind;
          return (
            <button
              key={kind}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => setActiveTab(kind)}
              className={`whitespace-nowrap rounded-lg px-4 py-2 text-sm font-medium transition-all ${
                selected ? 'bg-white/[0.055] text-slate-100 shadow-sm' : 'text-slate-400 hover:text-white'
              }`}
            >
              {label}
            </button>
          );
        })}
      </div>

      {openError && <div className="flex items-center gap-2 p-3 rounded-xl bg-red-500/10 text-red-400 text-sm">{openError}</div>}

      <VaultDocumentList key={activeTab} kind={activeTab} reloadKey={listVersion} onOpen={openSavedQuote} />

      {quoteSession && (
        <QuoteBuilder
          key={quoteSession.record?.id ?? quoteSession.kind}
          kind={quoteSession.kind}
          record={quoteSession.record}
          assets={assets}
          onAssetsChange={setAssets}
          onSaved={onQuoteSaved}
          onClose={() => setQuoteSession(null)}
        />
      )}
      {activeVoucher && (
        <VoucherEditor
          key={activeVoucher}
          kind={activeVoucher}
          assets={assets}
          onAssetsChange={setAssets}
          onClose={() => setActiveVoucher(null)}
        />
      )}
      <BlankLetterModal
        open={openBlankLetter}
        onClose={() => setOpenBlankLetter(false)}
        defaultLogoUrl="/Letterhead.jpg"
      />
    </div>
  );
}

function MenuEntry({
  icon: Icon,
  title,
  description,
  onSelect,
}: {
  icon: LucideIcon;
  title: string;
  description: string;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      className="w-full flex items-start gap-3 rounded-xl px-3 py-2.5 text-left hover:bg-white/[0.06] transition-colors"
    >
      <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-500/10 text-amber-300">
        <Icon size={16} />
      </span>
      <span>
        <span className="block text-sm font-medium text-slate-100">{title}</span>
        <span className="block text-xs text-slate-400">{description}</span>
      </span>
    </button>
  );
}