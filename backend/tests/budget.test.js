import { describe, it, expect } from 'vitest';
import { parseBudget, matchesBudget } from '../src/utils/budget.js';

describe('Vietnamese budget constraints', () => {
  it('treats under 10 million as a strict upper bound', () => {
    const budget = parseBudget('dien thoai duoi 10 trieu');
    expect(matchesBudget(9999999, budget)).toBe(true);
    expect(matchesBudget(10000000, budget)).toBe(false);
    expect(matchesBudget(10500000, budget)).toBe(false);
  });
  it('supports inclusive upper bounds and decimal comma amounts', () => {
    const budget = parseBudget('khong qua 10,5 tr');
    expect(matchesBudget(10500000, budget)).toBe(true);
    expect(matchesBudget(10500001, budget)).toBe(false);
  });
  it('supports ranges and strict lower bounds', () => {
    expect(matchesBudget(5000000, parseBudget('tu 5 trieu den 10 trieu'))).toBe(true);
    expect(matchesBudget(11000000, parseBudget('5-10tr'))).toBe(false);
    expect(matchesBudget(10000000, parseBudget('tren 10 trieu'))).toBe(false);
    expect(matchesBudget(11000000, parseBudget('tren 10 trieu'))).toBe(true);
  });
  it('does not interpret RAM or battery values as a budget', () => {
    expect(parseBudget('ram tren 8gb pin 5000mah')).toBeNull();
    expect(matchesBudget(12000000, null)).toBe(true);
    expect(matchesBudget(undefined, parseBudget('duoi 10tr'))).toBe(false);
  });
});
