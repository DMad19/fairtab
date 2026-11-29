import { describe, expect, it } from 'vitest';
import {
  calculateSplit,
  clampBillInputs,
  DEFAULT_BILL_INPUTS,
  formatWhatsAppSummary,
} from './splitMath';

describe('splitMath', () => {
  it('calculates default party bill accurately', () => {
    const result = calculateSplit(DEFAULT_BILL_INPUTS);

    expect(result.grandTotal).toBe(7700);
    expect(result.nonDrinkers).toBe(2);
    // (4500 + 3200) / 6 = 1283.33 -> 1283
    expect(result.equalPerPerson).toBe(1283);
    // 4500 / 6 = 750
    expect(result.nonDrinkerShare).toBe(750);
    // 750 + 3200 / 4 = 1550
    expect(result.drinkerShare).toBe(1550);
    expect(result.hasUnassignedAlcohol).toBe(false);
    expect(result.allDrinkers).toBe(false);
    expect(result.zeroAlcohol).toBe(false);
  });

  it('auto-clamps drinkers when totalPeople decreases below drinkers', () => {
    const clamped = clampBillInputs({
      foodTotal: -100,
      alcoholTotal: 500,
      totalPeople: 3,
      drinkers: 6,
    });

    expect(clamped).toEqual({
      foodTotal: 0,
      alcoholTotal: 500,
      totalPeople: 3,
      drinkers: 3,
    });
  });

  it('handles 0 drinkers with 0 alcohol gracefully', () => {
    const result = calculateSplit({
      foodTotal: 3000,
      alcoholTotal: 0,
      totalPeople: 5,
      drinkers: 0,
    });

    expect(result.equalPerPerson).toBe(600);
    expect(result.nonDrinkerShare).toBe(600);
    expect(result.drinkerShare).toBe(600);
    expect(result.hasUnassignedAlcohol).toBe(false);
    expect(result.zeroAlcohol).toBe(true);
  });

  it('flags unassigned alcohol when drinkers is 0 and alcoholTotal > 0', () => {
    const result = calculateSplit({
      foodTotal: 2000,
      alcoholTotal: 1000,
      totalPeople: 4,
      drinkers: 0,
    });

    expect(result.nonDrinkerShare).toBe(500);
    expect(result.drinkerShare).toBe(500);
    expect(result.hasUnassignedAlcohol).toBe(true);
  });

  it('handles all drinkers edge case cleanly', () => {
    const result = calculateSplit({
      foodTotal: 4000,
      alcoholTotal: 2000,
      totalPeople: 4,
      drinkers: 4,
    });

    expect(result.nonDrinkers).toBe(0);
    expect(result.allDrinkers).toBe(true);
    expect(result.equalPerPerson).toBe(1500);
    expect(result.drinkerShare).toBe(1500);

    const text = formatWhatsAppSummary(result, 'fair');
    expect(text).toContain('Drinkers (4): *₹1,500* each');
    expect(text).not.toContain('Non-Drinkers');
  });

  it('formats WhatsApp summaries for equal and fair modes', () => {
    const result = calculateSplit(DEFAULT_BILL_INPUTS);

    const equalText = formatWhatsAppSummary(result, 'equal');
    expect(equalText).toContain('Mode: Equal Split');
    expect(equalText).toContain('Everyone pays: *₹1,283*');

    const fairText = formatWhatsAppSummary(result, 'fair');
    expect(fairText).toContain('Mode: Fair Split');
    expect(fairText).toContain('Drinkers (4): *₹1,550* each');
    expect(fairText).toContain('Non-Drinkers (2): *₹750* each');
  });
});
