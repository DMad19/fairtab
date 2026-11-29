export type SplitMode = 'equal' | 'fair';

export interface BillInputs {
  foodTotal: number;
  alcoholTotal: number;
  totalPeople: number;
  drinkers: number;
}

export interface SplitResult {
  foodTotal: number;
  alcoholTotal: number;
  grandTotal: number;
  totalPeople: number;
  drinkers: number;
  nonDrinkers: number;
  equalPerPerson: number;
  nonDrinkerShare: number;
  drinkerShare: number;
  hasUnassignedAlcohol: boolean;
  allDrinkers: boolean;
  zeroAlcohol: boolean;
}

export const DEFAULT_BILL_INPUTS: BillInputs = {
  foodTotal: 4500,
  alcoholTotal: 3200,
  totalPeople: 6,
  drinkers: 4,
};

function sanitizeCurrency(value: number): number {
  if (!Number.isFinite(value) || value < 0) return 0;
  return Math.round(value * 100) / 100;
}

/**
 * Normalizes and validates user inputs according to Section 1.2 of the design spec:
 * - Food & alcohol totals >= 0
 * - Total people >= 1 (integer)
 * - Drinkers clamped to [0, totalPeople]
 */
export function clampBillInputs(raw: BillInputs): BillInputs {
  const foodTotal = sanitizeCurrency(raw.foodTotal);
  const alcoholTotal = sanitizeCurrency(raw.alcoholTotal);
  const totalPeople = Number.isFinite(raw.totalPeople)
    ? Math.max(1, Math.floor(raw.totalPeople))
    : 1;
  const rawDrinkers = Number.isFinite(raw.drinkers) ? Math.floor(raw.drinkers) : 0;
  const drinkers = Math.min(totalPeople, Math.max(0, rawDrinkers));

  return {
    foodTotal,
    alcoholTotal,
    totalPeople,
    drinkers,
  };
}

/**
 * Computes both Equal Split and Fair Split shares, rounding final per-person amounts
 * to the nearest integer (Math.round) for clean UPI/WhatsApp sharing.
 */
export function calculateSplit(raw: BillInputs): SplitResult {
  const { foodTotal, alcoholTotal, totalPeople, drinkers } = clampBillInputs(raw);
  const nonDrinkers = totalPeople - drinkers;
  const grandTotal = foodTotal + alcoholTotal;

  const foodPerPersonExact = foodTotal / totalPeople;
  const equalPerPerson = Math.round(grandTotal / totalPeople);
  const nonDrinkerShare = Math.round(foodPerPersonExact);
  const drinkerShare =
    drinkers > 0
      ? Math.round(foodPerPersonExact + alcoholTotal / drinkers)
      : nonDrinkerShare;

  return {
    foodTotal,
    alcoholTotal,
    grandTotal,
    totalPeople,
    drinkers,
    nonDrinkers,
    equalPerPerson,
    nonDrinkerShare,
    drinkerShare,
    hasUnassignedAlcohol: drinkers === 0 && alcoholTotal > 0,
    allDrinkers: drinkers === totalPeople,
    zeroAlcohol: alcoholTotal === 0,
  };
}

export function formatINR(amount: number): string {
  return `₹${Math.round(amount).toLocaleString('en-IN')}`;
}

/**
 * Formats a WhatsApp-friendly split summary for the active split mode.
 */
export function formatWhatsAppSummary(result: SplitResult, mode: SplitMode): string {
  const header = [
    `*FairTab Split Summary*`,
    `Total Bill: ${formatINR(result.grandTotal)} (Food & Tax: ${formatINR(result.foodTotal)} | Alcohol: ${formatINR(result.alcoholTotal)})`,
    `Group: ${result.totalPeople} ${result.totalPeople === 1 ? 'person' : 'people'}`,
    '',
  ];

  if (mode === 'equal') {
    return [
      ...header,
      `Mode: Equal Split`,
      `• Everyone pays: *${formatINR(result.equalPerPerson)}*`,
    ].join('\n');
  }

  const lines = [...header, `Mode: Fair Split (Food + Alcohol separated)`];

  if (result.drinkers > 0) {
    lines.push(
      `• Drinkers (${result.drinkers}): *${formatINR(result.drinkerShare)}* each`,
    );
  }
  if (result.nonDrinkers > 0) {
    lines.push(
      `• Non-Drinkers (${result.nonDrinkers}): *${formatINR(result.nonDrinkerShare)}* each`,
    );
  }
  if (result.hasUnassignedAlcohol) {
    lines.push(
      `Note: 0 drinkers selected — ${formatINR(result.alcoholTotal)} alcohol total not split.`,
    );
  }

  return lines.join('\n');
}
