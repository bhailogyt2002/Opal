// Easy-to-update config (jab bhi tunnel URL badle, bas yahan update karein)
export const WHATSAPP_CONFIG = {
  BRIDGE_URL: 'https://rebate-ratio-mixed-mortgage.trycloudflare.com/send',
  API_KEY: 'aurastone-secret-2026',
};

export type NotificationType = 'Late' | 'Absent' | 'Leave' | 'Overtime' | 'Public Holiday';

interface AttendanceNotificationPayload {
  employeeName: string;
  phone: string;
  status: NotificationType;
  date: string;
  timeOrDetails?: string;
  sendContactCard?: boolean;
}

// Phone number ko clean format (e.g., 971501234567) mein convert karta hai
function formatPhoneNumber(rawPhone: string): string {
  const digitsOnly = rawPhone.replace(/\D/g, '');
  if (digitsOnly.startsWith('05') && digitsOnly.length === 10) {
    return '971' + digitsOnly.slice(1);
  }
  return digitsOnly;
}

// Message templates (future mein Overtime / Public Holiday yahan aasani se extend honge)
function buildMessage(data: AttendanceNotificationPayload): string {
  const { employeeName, status, date, timeOrDetails } = data;
  const extraLine = timeOrDetails ? `\n*Details:* ${timeOrDetails}` : '';

  switch (status) {
    case 'Late':
      return `*AURASTONE — Late Arrival Notice*\n\nDear *${employeeName}*,\nYour attendance for *${date}* has been marked as *Late*.${extraLine}\n\nPlease ensure timely arrival.`;
    case 'Absent':
      return `*AURASTONE — Absence Notice*\n\nDear *${employeeName}*,\nYou have been marked *Absent* on *${date}*.${extraLine}\n\nPlease contact your supervisor or HR if you have an approved reason.`;
    case 'Leave':
      return `*AURASTONE — Leave Notice*\n\nDear *${employeeName}*,\nYour leave on *${date}* has been recorded.${extraLine}\n\nPlease contact your supervisor or HR if this does not seem right.`;
    case 'Overtime':
      return `*AURASTONE — Overtime Notice*\n\nDear *${employeeName}*,\nYour *Overtime* for *${date}* has been recorded.${extraLine}`;
    case 'Public Holiday':
      return `*AURASTONE — Public Holiday Notice*\n\nDear *${employeeName}*,\nPlease note the upcoming *Public Holiday* on *${date}*.${extraLine}`;
  }
}

export async function sendAttendanceWhatsApp(
  payload: AttendanceNotificationPayload
): Promise<{ success: boolean; error?: string }> {
  // Sirf allowed statuses par bhejein (Present par kuch nahi karega)
  if (!['Late', 'Absent', 'Leave', 'Overtime', 'Public Holiday'].includes(payload.status)) {
    return { success: true };
  }

  const cleanPhone = formatPhoneNumber(payload.phone);
  if (!cleanPhone) {
    return { success: false, error: 'Invalid employee phone number' };
  }

  try {
    const response = await fetch(WHATSAPP_CONFIG.BRIDGE_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': WHATSAPP_CONFIG.API_KEY,
      },
      body: JSON.stringify({
        phone: cleanPhone,
        message: buildMessage(payload),
        sendContactCard: payload.sendContactCard ?? false,
      }),
    });

    if (!response.ok) {
      return { success: false, error: `Bridge error: ${response.status}` };
    }

    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Network error' };
  }
}