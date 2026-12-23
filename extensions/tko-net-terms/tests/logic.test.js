import { describe, test, expect } from 'vitest';
import { termOf, hiddenMethodIds } from '../src/net_terms';

const methods = [
  { id: 'card', name: 'Credit card' },
  { id: 'n5', name: 'Net 5' },
  { id: 'n15', name: 'Net-15 Terms' },
  { id: 'n30', name: 'Net 30' },
  { id: 'n60', name: 'NET-60 Terms' },
];

describe('net terms', () => {
  test('matches method names loosely', () => {
    expect(termOf('Net30')).toBe('net30');
    expect(termOf('net 60 terms')).toBe('net60');
    expect(termOf('Net 5')).toBe('net5');
    expect(termOf('NET-15 terms')).toBe('net15');
    expect(termOf('Credit card')).toBeNull();
  });

  test('requires the exact number of days', () => {
    expect(termOf('Net 50')).toBeNull();
    expect(termOf('Net 150')).toBeNull();
    expect(termOf('Net 05')).toBe('net5');
  });

  test('hides every term for guests', () => {
    expect(hiddenMethodIds(methods, undefined)).toEqual(['n5', 'n15', 'n30', 'n60']);
  });

  test('keeps the tagged terms only', () => {
    expect(hiddenMethodIds(methods, [{ tag: 'Net60', hasTag: true }, { tag: 'net30', hasTag: false }])).toEqual(['n5', 'n15', 'n30']);
    expect(hiddenMethodIds(methods, [{ tag: 'NET5', hasTag: true }, { tag: 'net15', hasTag: true }])).toEqual(['n30', 'n60']);
  });
});
