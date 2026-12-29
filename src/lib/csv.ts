/**
 * Escapes CSV fields and neutralizes spreadsheet formula injection (DDE / Excel =, +, -, @).
 */
export function escapeCsvCell(raw: string): string {
  let val = raw ?? "";
  if (/^[=+\-@\t\r]/.test(val)) {
    val = `'${val}`;
  }
  if (/[",\n\r]/.test(val)) {
    return `"${val.replace(/"/g, '""')}"`;
  }
  return val;
}
