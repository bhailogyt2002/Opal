export function cleanPhone(input: string): string {
  return (input || '').replace(/[^\d]/g, '');
}

export function buildWhatsAppUrl(number: string, message: string): string {
  return `https://wa.me/${cleanPhone(number)}?text=${encodeURIComponent(message)}`;
}
