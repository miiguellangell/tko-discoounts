import { describe, test, expect } from 'vitest';
import { MAX_LINES, countedLines, mixesPatchesAndTransfers, cartRuleErrors, hasOrphanFee } from '../src/cart_rules';

const line = (product) => ({
  merchandise: {
    __typename: 'ProductVariant',
    product: { hiddenLine: false, patches: false, transfers: false, ...product },
  },
});
const plain = (n) => Array.from({ length: n }, () => line({}));
const fee = { ...line({ hiddenLine: true }), parentRelationship: { parent: { id: 'gid://shopify/CartLine/1' } } };
const patch = line({ patches: true });
const transfer = line({ transfers: true });

describe('line limit', () => {
  test('hidde-product lines do not count', () => {
    expect(countedLines([...plain(3), fee, fee])).toBe(3);
  });
  test('allows up to the limit', () => {
    expect(cartRuleErrors([...plain(MAX_LINES), fee], 'EN')).toEqual([]);
  });
  test('blocks past the limit, in the buyer language', () => {
    expect(cartRuleErrors(plain(MAX_LINES + 2), 'EN')[0]).toContain('remove 2');
    expect(cartRuleErrors(plain(MAX_LINES + 1), 'ES')[0]).toContain('quita 1');
    expect(cartRuleErrors(plain(MAX_LINES + 1), 'FR')[0]).toContain('Orders are limited to 35');
  });
});

describe('patches and transfers', () => {
  test('either one alone, with neutral products and fees, is fine', () => {
    expect(mixesPatchesAndTransfers([patch, patch, ...plain(2), fee])).toBe(false);
    expect(mixesPatchesAndTransfers([transfer, ...plain(1), fee])).toBe(false);
  });
  test('both together are blocked', () => {
    expect(mixesPatchesAndTransfers([patch, transfer])).toBe(true);
    expect(cartRuleErrors([patch, transfer], 'ES')).toHaveLength(1);
  });
  test('a fee line never counts as either', () => {
    expect(mixesPatchesAndTransfers([patch, line({ hiddenLine: true, transfers: true })])).toBe(false);
  });
  test('both rules can fail at once', () => {
    expect(cartRuleErrors([patch, transfer, ...plain(MAX_LINES)], 'EN')).toHaveLength(2);
  });
});

describe('orphan fees', () => {
  const product = (job) => ({ ...line({ handle: 'tshirt' }), job: { value: job } });
  const feeLine = (extra = {}) => ({ ...line({ hiddenLine: true, handle: 'artwork-service-fee-copy' }), ...extra });
  const nested = { parentRelationship: { parent: { id: 'gid://shopify/CartLine/1' } } };

  test('a nested fee is fine', () => {
    expect(hasOrphanFee([product('J1'), feeLine(nested)])).toBe(false);
  });
  test('a fee whose _Parent Job is in the cart is fine', () => {
    expect(hasOrphanFee([product('J1'), feeLine({ parentJob: { value: 'J1' } })])).toBe(false);
    expect(hasOrphanFee([{ ...line({}), legacyJob: { value: 'J2' } }, feeLine({ parentJob: { value: 'J2' } })])).toBe(false);
  });
  test('a fee with no parent and no job is blocked', () => {
    expect(hasOrphanFee([product('J1'), feeLine()])).toBe(true);
    expect(cartRuleErrors([feeLine()], 'ES')[0]).toContain('cargo de servicio');
  });
  test('a fee whose _Parent Job is gone is blocked', () => {
    expect(hasOrphanFee([product('J1'), feeLine({ parentJob: { value: 'J9' } })])).toBe(true);
  });
  test('shipping protection is never an orphan', () => {
    expect(hasOrphanFee([product('J1'), line({ hiddenLine: true, handle: 'shipping-protection' })])).toBe(false);
  });
});
