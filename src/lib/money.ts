/**
 * Exact integer-paise monetary utilities (1 INR = 100 paise).
 * Zero floating-point arithmetic is used in financial calculations.
 */

export function parseRupeesToPaise(input: string | number): bigint {
  const raw = typeof input === "number" ? input.toFixed(2) : input.trim();
  const cleaned = raw.replace(/[₹,\s]/g, "");
  if (!/^-?\d+(\.\d{1,2})?$/.test(cleaned)) {
    throw new Error(`Invalid monetary amount: "${input}"`);
  }
  const negative = cleaned.startsWith("-");
  const unsigned = negative ? cleaned.slice(1) : cleaned;
  const [rupeesPart, paisePart = ""] = unsigned.split(".");
  const paddedPaise = (paisePart + "00").slice(0, 2);
  const paise = BigInt(rupeesPart) * 100n + BigInt(paddedPaise);
  return negative ? -paise : paise;
}

export function paiseToDecimalString(paise: bigint): string {
  const negative = paise < 0n;
  const abs = negative ? -paise : paise;
  const rupees = abs / 100n;
  const rem = (abs % 100n).toString().padStart(2, "0");
  return `${negative ? "-" : ""}${rupees.toString()}.${rem}`;
}

export function paiseToNumber(paise: bigint): number {
  return Number(paise) / 100;
}

/**
 * Formats exact paise in Indian numbering format (e.g., ₹1,24,500 or ₹2,450.50).
 */
export function formatINR(
  paise: bigint | number,
  options?: { showDecimals?: boolean; compact?: boolean; signed?: boolean }
): string {
  const valueBig = typeof paise === "bigint" ? paise : BigInt(Math.round(paise));
  const negative = valueBig < 0n;
  const absBig = negative ? -valueBig : valueBig;

  if (options?.compact) {
    const rupees = Number(absBig) / 100;
    const prefix = negative ? "-₹" : options.signed && valueBig > 0n ? "+₹" : "₹";
    if (rupees >= 1_00_00_000) return `${prefix}${(rupees / 1_00_00_000).toFixed(2)}Cr`;
    if (rupees >= 1_00_000) return `${prefix}${(rupees / 1_00_000).toFixed(2)}L`;
    if (rupees >= 1_000) return `${prefix}${(rupees / 1_000).toFixed(1)}k`;
  }

  const rupeesInt = absBig / 100n;
  const paiseRem = Number(absBig % 100n);
  const showDecimals = options?.showDecimals ?? paiseRem !== 0;

  const formattedInt = formatIndianInteger(rupeesInt.toString());
  const decimalSuffix = showDecimals ? `.${paiseRem.toString().padStart(2, "0")}` : "";
  const sign = negative ? "-" : options?.signed && valueBig > 0n ? "+" : "";
  return `${sign}₹${formattedInt}${decimalSuffix}`;
}

function formatIndianInteger(digits: string): string {
  if (digits.length <= 3) return digits;
  const lastThree = digits.slice(-3);
  const rest = digits.slice(0, -3);
  const groupedRest = rest.replace(/\B(?=(\d{2})+(?!\d))/g, ",");
  return `${groupedRest},${lastThree}`;
}

export function percentOf(part: bigint, whole: bigint): number {
  if (whole <= 0n) return 0;
  // Compute percentage to 1 decimal place using integer math
  const scaled = (part * 1000n) / whole;
  return Number(scaled) / 10;
}
