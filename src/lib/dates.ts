/**
 * Calendar-date utilities anchored to local/IST YYYY-MM-DD strings
 * so daily and monthly boundaries never shift due to UTC conversion.
 */

export function formatLocalDate(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function parseDateString(dateStr: string): Date {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(y, m - 1, d);
}

export type TimeRangePreset =
  | "today"
  | "this_week"
  | "this_month"
  | "last_month"
  | "this_year"
  | "all_time"
  | "custom";

export function resolveDateRange(
  preset: TimeRangePreset,
  customStart?: string,
  customEnd?: string,
  now: Date = new Date()
): { startDate: string; endDate: string; label: string } {
  const today = formatLocalDate(now);
  const y = now.getFullYear();
  const m = now.getMonth();

  switch (preset) {
    case "today":
      return { startDate: today, endDate: today, label: "Today" };
    case "this_week": {
      const dayOfWeek = (now.getDay() + 6) % 7; // Monday = 0
      const start = new Date(y, m, now.getDate() - dayOfWeek);
      return { startDate: formatLocalDate(start), endDate: today, label: "This Week" };
    }
    case "this_month": {
      const start = new Date(y, m, 1);
      const end = new Date(y, m + 1, 0);
      return {
        startDate: formatLocalDate(start),
        endDate: formatLocalDate(end),
        label: start.toLocaleString("en-IN", { month: "long", year: "numeric" }),
      };
    }
    case "last_month": {
      const start = new Date(y, m - 1, 1);
      const end = new Date(y, m, 0);
      return {
        startDate: formatLocalDate(start),
        endDate: formatLocalDate(end),
        label: start.toLocaleString("en-IN", { month: "long", year: "numeric" }),
      };
    }
    case "this_year": {
      const start = new Date(y, 0, 1);
      const end = new Date(y, 11, 31);
      return { startDate: formatLocalDate(start), endDate: formatLocalDate(end), label: `${y}` };
    }
    case "custom": {
      return {
        startDate: customStart || formatLocalDate(new Date(y, m, 1)),
        endDate: customEnd || today,
        label: "Custom Range",
      };
    }
    case "all_time":
    default:
      return { startDate: "2000-01-01", endDate: "2099-12-31", label: "All Time" };
  }
}

export function daysRemainingInMonth(now: Date = new Date()): number {
  const lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  return Math.max(1, lastDay - now.getDate() + 1);
}

export function formatReadableDate(
  dateStr: string,
  intlLocale: string = "en-IN"
): string {
  const d = parseDateString(dateStr);
  return d.toLocaleDateString(intlLocale, {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}
