import { supabase, type VaultCategory, type VaultDocument } from '@/lib/supabase';

export type VaultId = 'company' | 'personal';

export const vaultLabels: Record<VaultId, string> = {
  company: 'Company Documents',
  personal: 'Personal Documents',
};

export type VaultSnapshot = { categories: VaultCategory[]; documents: VaultDocument[] };

const GENERIC_ERROR = 'Something went wrong. Please try again.';

async function callVault<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) {
    const msg = error.message ?? '';
    if (msg.includes('invalid vault password')) throw new Error('Incorrect vault password.');
    if (msg.includes('at least 6 characters')) throw new Error('The new password must be at least 6 characters.');
    if (msg.includes('duplicate key')) throw new Error('A category with that name already exists.');
    if (msg.includes('category not found')) throw new Error('That category no longer exists.');
    if (msg.includes('document not found')) throw new Error('That document no longer exists.');
    throw new Error(GENERIC_ERROR);
  }
  return data as T;
}

function isSnapshot(value: unknown): value is VaultSnapshot {
  if (!value || typeof value !== 'object') return false;
  const v = value as Partial<VaultSnapshot>;
  return Array.isArray(v.categories) && Array.isArray(v.documents);
}

export async function checkVaultPassword(vault: VaultId, password: string): Promise<boolean> {
  const ok = await callVault<unknown>('fn_vault_check', { p_vault: vault, p_password: password });
  return ok === true;
}

export async function loadVault(vault: VaultId, password: string): Promise<VaultSnapshot> {
  const data = await callVault<unknown>('fn_vault_snapshot', { p_vault: vault, p_password: password });
  if (!isSnapshot(data)) throw new Error(GENERIC_ERROR);
  return data;
}

export async function addVaultCategory(vault: VaultId, password: string, name: string): Promise<void> {
  await callVault('fn_vault_add_category', { p_vault: vault, p_password: password, p_name: name });
}

export async function deleteVaultCategory(vault: VaultId, password: string, categoryId: string): Promise<string[]> {
  const paths = await callVault<string[] | null>('fn_vault_delete_category', {
    p_vault: vault,
    p_password: password,
    p_category_id: categoryId,
  });
  return paths ?? [];
}

export async function addVaultDocument(
  vault: VaultId,
  password: string,
  input: { categoryId: string; title: string; filePath: string; mimeType: string; fileSize: number },
): Promise<void> {
  await callVault('fn_vault_add_document', {
    p_vault: vault,
    p_password: password,
    p_category_id: input.categoryId,
    p_title: input.title,
    p_file_path: input.filePath,
    p_mime_type: input.mimeType,
    p_file_size: input.fileSize,
  });
}

export async function deleteVaultDocument(vault: VaultId, password: string, documentId: string): Promise<string> {
  return callVault<string>('fn_vault_delete_document', {
    p_vault: vault,
    p_password: password,
    p_document_id: documentId,
  });
}

export async function changeVaultPassword(vault: VaultId, password: string, newPassword: string): Promise<void> {
  await callVault('fn_vault_change_password', { p_vault: vault, p_password: password, p_new_password: newPassword });
}
