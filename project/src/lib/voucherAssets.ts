export type AssetPlacement = 'left' | 'center' | 'right';
export type AssetPages = 'last' | 'every';

export type AssetSlot = {
  dataUrl: string;
  name: string;
  aspect: number;
  placement: AssetPlacement;
  pages: AssetPages;
  widthMm: number;
};

export type DocumentAssets = {
  signature: AssetSlot | null;
  stamp: AssetSlot | null;
};

export function slotsForPages(assets: DocumentAssets, target: AssetPages): AssetSlot[] {
  return [assets.stamp, assets.signature].filter((slot): slot is AssetSlot => slot !== null && slot.pages === target);
}

export const ASSET_LIMITS = { maxBytes: 2 * 1024 * 1024, minWidthMm: 20, maxWidthMm: 60 };

export const SIGNATURE_MAX_HEIGHT_MM = 28;

export function fitAssetMm(slot: AssetSlot): { widthMm: number; heightMm: number } {
  let widthMm = slot.widthMm;
  let heightMm = widthMm * slot.aspect;
  if (heightMm > SIGNATURE_MAX_HEIGHT_MM) {
    heightMm = SIGNATURE_MAX_HEIGHT_MM;
    widthMm = heightMm / slot.aspect;
  }
  return { widthMm, heightMm };
}

export async function readImageFile(file: File): Promise<{ dataUrl: string; aspect: number }> {
  if (file.type !== 'image/png' && file.type !== 'image/jpeg') throw new Error('Please choose a PNG or JPG image.');
  if (file.size > ASSET_LIMITS.maxBytes) throw new Error('The image must be 2 MB or smaller.');
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Could not read the file.'));
    reader.readAsDataURL(file);
  });
  const { width, height } = await measureImage(dataUrl);
  return { dataUrl, aspect: height / width };
}

function measureImage(src: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      if (!img.naturalWidth || !img.naturalHeight) reject(new Error('That file is not a valid image.'));
      else resolve({ width: img.naturalWidth, height: img.naturalHeight });
    };
    img.onerror = () => reject(new Error('That file is not a valid image.'));
    img.src = src;
  });
}

export function dataUrlToBytes(dataUrl: string): Uint8Array {
  const binary = atob(dataUrl.split(',')[1] ?? '');
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}
