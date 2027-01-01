import { supabase, type Project } from '@/lib/supabase';
import {
  bilingualLabel,
  QUOTE_KIND_NAMES,
  normalizeQuoteDocument as normalizeQuoteDocumentForRecords,
  sanitizeQuoteDocument,
  type QuoteDocument,
  type QuoteKind,
} from '@/lib/quoteDocument';

export { normalizeQuoteDocumentForRecords as normalizeQuoteDocument };
import type { CustomLetterhead } from '@/components/vault/quote/QuoteLetterheadPanel';
import type { DocumentAssets } from '@/lib/voucherAssets';

export type DocumentMedia = {
  assets: DocumentAssets;
  firstHeader: CustomLetterhead | null;
  nextHeader: CustomLetterhead | null;
};

export type VoucherDocumentRecord = {
  id: string;
  kind: QuoteKind;
  title: string;
  document: QuoteDocument;
  /** Header chosen for this document; null means "use the global default". */
  header_id: string | null;
  project_id: string | null;
  project?: { name: string } | null;
  media?: DocumentMedia | null;
  amount?: number | null;
  sign_token?: string | null;
  signed_status?: string | null;
  signature_data?: string | null;
  signer_name?: string | null;
  signer_stamp?: string | null;
  signed_at?: string | null;
  created_at: string;
  updated_at: string;
};

export type ActiveProject = Pick<Project, 'id' | 'name' | 'client_name'>;

const RECORD_COLUMNS =
  'id, kind, title, document, header_id, project_id, created_at, updated_at, sign_token, signed_status, signature_data, signer_name, signer_stamp, signed_at';

function isSchemaCacheAmountError(message?: string): boolean {
  if (!message) return false;
  const lower = message.toLowerCase();
  // PostgREST schema-cache misses name the missing column, e.g.
  // "column voucher_documents.amount does not exist" or
  // "Could not find the 'amount' column of 'voucher_documents' in the schema cache".
  return (
    (lower.includes('schema cache') || lower.includes('does not exist')) &&
    lower.includes('amount')
  );
}

export function documentTitle(doc: QuoteDocument): string {
  const kind = bilingualLabel(QUOTE_KIND_NAMES[doc.kind]);
  const number = doc.number.trim();
  const client = doc.client.en.trim();
  return [kind, number, client].filter(Boolean).join(' · ') || kind;
}

export async function listDocumentsByKind(kind: QuoteKind): Promise<VoucherDocumentRecord[]> {
  const { data, error } = await supabase
    .from('voucher_documents')
    .select(`${RECORD_COLUMNS}, project:projects(name)`)
    .eq('kind', kind)
    .order('created_at', { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []) as unknown as VoucherDocumentRecord[];
}

export async function listActiveProjects(): Promise<ActiveProject[]> {
  const { data, error } = await supabase
    .from('projects')
    .select('id, name, client_name')
    .eq('status', 'active')
    .order('name', { ascending: true });
  if (error) throw new Error(error.message);
  return (data ?? []) as ActiveProject[];
}

export async function listProjectDocuments(projectId: string): Promise<VoucherDocumentRecord[]> {
  const { data, error } = await supabase
    .from('voucher_documents')
    .select(RECORD_COLUMNS)
    .eq('project_id', projectId)
    .order('created_at', { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []) as VoucherDocumentRecord[];
}

export async function fetchDocumentMedia(id: string): Promise<DocumentMedia | null> {
  const { data, error } = await supabase.from('voucher_documents').select('media').eq('id', id).maybeSingle();
  if (error) throw new Error(error.message);
  return (data?.media ?? null) as DocumentMedia | null;
}

export async function saveVoucherDocument(
  doc: QuoteDocument,
  existingId: string | null,
  media: DocumentMedia,
  headerId: string | null,
  amount?: number | null,
): Promise<VoucherDocumentRecord> {
  const safeDoc = sanitizeQuoteDocument(doc);
  const normalizedAmount =
    typeof amount === 'number' && Number.isFinite(amount) ? amount : null;

  const basePayload: Record<string, unknown> = {
    kind: safeDoc.kind,
    title: documentTitle(safeDoc),
    document: safeDoc,
    media,
    header_id: headerId,
    updated_at: new Date().toISOString(),
  };

  const payloadWithAmount =
    normalizedAmount !== null ? { ...basePayload, amount: normalizedAmount } : basePayload;

  const runWrite = async (payload: Record<string, unknown>) => {
    const query = existingId
      ? supabase.from('voucher_documents').update(payload).eq('id', existingId)
      : supabase.from('voucher_documents').insert({ ...payload, project_id: null });
    return query.select(RECORD_COLUMNS).single();
  };

  let { data, error } = await runWrite(payloadWithAmount);

  if (error && isSchemaCacheAmountError(error.message)) {
    ({ data, error } = await runWrite(basePayload));
  }

  if (error || !data) throw new Error(error?.message ?? 'Save failed.');
  return data as VoucherDocumentRecord;
}

function randomToken(): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export async function createSignLink(id: string): Promise<string> {
  const token = randomToken();
  const { error } = await supabase
    .from('voucher_documents')
    .update({ sign_token: token, signed_status: 'pending', updated_at: new Date().toISOString() })
    .eq('id', id);
  if (error) throw new Error(error.message);
  return token;
}

export async function fetchDocumentByToken(token: string): Promise<VoucherDocumentRecord | null> {
  const { data, error } = await supabase
    .from('voucher_documents')
    .select(`${RECORD_COLUMNS}, project:projects(name)`)
    .eq('sign_token', token)
    .maybeSingle();
  if (error) throw new Error(error.message);
  const record = (data as unknown as VoucherDocumentRecord) ?? null;
  return record ? { ...record, document: normalizeQuoteDocumentForRecords(record.document) } : null;
}

export type SignatureSave = {
  signerName: string;
  signatureDataUrl: string;
  stampDataUrl?: string | null;
};

export async function saveSignatureByToken(
  token: string,
  { signerName, signatureDataUrl, stampDataUrl }: SignatureSave,
): Promise<VoucherDocumentRecord> {
  const signedAt = new Date().toISOString();
  const runWrite = async () => {
    const payload: Record<string, unknown> = {
      signer_name: signerName,
      signature_data: signatureDataUrl,
      signed_status: 'signed',
      signed_at: signedAt,
      updated_at: signedAt,
    };
    if (stampDataUrl) payload.signer_stamp = stampDataUrl;
    const { data, error } = await supabase
      .from('voucher_documents')
      .update(payload)
      .eq('sign_token', token)
      .select(RECORD_COLUMNS)
      .maybeSingle();
    return { data, error };
  };

  let { data, error } = await runWrite();
  if (error && /schema cache|does not exist/i.test(error.message) && error.message.toLowerCase().includes('signer_stamp')) {
    ({ data, error } = await runWrite());
  }
  if (error) throw new Error(error.message);
  return data as VoucherDocumentRecord;
}

export async function assignVoucherDocument(id: string, projectId: string): Promise<void> {
  const { error } = await supabase
    .from('voucher_documents')
    .update({ project_id: projectId, updated_at: new Date().toISOString() })
    .eq('id', id);
  if (error) throw new Error(error.message);
}