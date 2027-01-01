export type PortalAlertEvent =
  | {
      type: "attendance";
      supervisor: string;
      date: string;
      presentCount: number;
      absentCount: number;
      lateCount?: number;
    }
  | {
      type: "overtime";
      supervisor: string;
      employeeName: string;
      hours: number;
      date: string;
    }
  | {
      type: "bill";
      supervisor: string;
      billRef: string;
      amount: string;
      category?: string;
    }
  | {
      type: "stock";
      supervisor: string;
      itemName: string;
      quantity: number | string;
      unit?: string;
      location?: string;
      action?: "added" | "shared" | "deducted";
    };

export async function sendTelegramAlert(event: PortalAlertEvent): Promise<boolean> {
  const token = import.meta.env.VITE_TELEGRAM_BOT_TOKEN as string | undefined;
  const chatId =
    (import.meta.env.VITE_TELEGRAM_CHAT_ID as string | undefined) || "7879689125";

  if (!token || !chatId) return false;

  let text = "";
  if (event.type === "attendance") {
    text =
      `📋 *Attendance Submitted*\n` +
      `Supervisor: ${event.supervisor}\n` +
      `Date: ${event.date}\n` +
      `Present: ${event.presentCount} | Absent: ${event.absentCount}` +
      (event.lateCount !== undefined ? ` | Late: ${event.lateCount}` : "");
  } else if (event.type === "overtime") {
    text =
      `⏱️ *Overtime Logged*\n` +
      `Supervisor: ${event.supervisor}\n` +
      `Employee: ${event.employeeName}\n` +
      `Hours: ${event.hours}h (${event.date})`;
  } else if (event.type === "stock") {
    const verb =
      event.action === "deducted"
        ? "Deducted"
        : event.action === "added"
        ? "Added"
        : "Shared";
    text =
      `📦 *General Stock ${verb}*\n` +
      `Supervisor: ${event.supervisor}\n` +
      `Item: ${event.itemName}\n` +
      `Qty: ${event.quantity}${event.unit ? ` ${event.unit}` : ""}` +
      (event.location ? `\nLocation: ${event.location}` : "");
  } else {
    text =
      `🧾 *Bill Submitted*\n` +
      `Supervisor: ${event.supervisor}\n` +
      `Ref: ${event.billRef}\n` +
      `Amount: ${event.amount}` +
      (event.category ? `\nCategory: ${event.category}` : "");
  }

  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text,
        parse_mode: "Markdown",
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}