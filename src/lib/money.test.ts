import { describe, expect, it } from 'vitest';
import { formatCents, formatSigned, parseDollars } from './money';

describe('formatCents', () => {
  it('formats as $X.XX', () => {
    expect(formatCents(1250)).toBe('$12.50');
    expect(formatCents(0)).toBe('$0.00');
    expect(formatCents(5)).toBe('$0.05');
    expect(formatCents(-500)).toBe('−$5.00');
  });
  it('formatSigned always has a sign', () => {
    expect(formatSigned(50)).toBe('+$0.50');
    expect(formatSigned(-500)).toBe('−$5.00');
  });
});

describe('parseDollars', () => {
  it('parses plain and $-prefixed amounts', () => {
    expect(parseDollars('5')).toBe(500);
    expect(parseDollars('5.5')).toBe(550);
    expect(parseDollars('$0.75')).toBe(75);
    expect(parseDollars('.25')).toBe(25);
    expect(parseDollars(' 12.50 ')).toBe(1250);
    expect(parseDollars('0')).toBe(0);
  });
  it('rejects junk and too many decimals', () => {
    expect(parseDollars('')).toBeNull();
    expect(parseDollars('abc')).toBeNull();
    expect(parseDollars('1.234')).toBeNull();
    expect(parseDollars('.')).toBeNull();
  });
  it('rejects negatives unless allowed', () => {
    expect(parseDollars('-0.50')).toBeNull();
    expect(parseDollars('-0.50', { allowNegative: true })).toBe(-50);
    expect(parseDollars('−$1', { allowNegative: true })).toBe(-100);
  });
});
