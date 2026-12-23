import { describe, test, expect } from 'vitest';
import { optionValues, findRule, findBreak, tierUnitCents, lineTierCents, combineConfigs } from '../src/quantity_discounts';
import { protectionCents } from '../src/shipping_protection';

const FE = {
  options: ['Area (in²)', 'Shape', 'Colors'],
  rules: [
    { match: { Colors: '1 Color' }, type: 'percentage', breaks: [[25, 20], [51, 33.33]] },
    { match: { Colors: '2 Colors', 'Area (in²)': { max: 35 } }, type: 'percentage', breaks: [[25, 10]] },
    { match: { Colors: '2 Colors', 'Area (in²)': { min: 36 } }, type: 'percentage', breaks: [[25, 30]] },
  ],
};

describe('quantity breaks', () => {
  test('splits the variant title into option values', () => {
    expect(optionValues('16 / Basic / 2 Colors', FE.options)).toEqual({ 'Area (in²)': '16', Shape: 'Basic', Colors: '2 Colors' });
    expect(optionValues('Default Title', FE.options)).toBeNull();
  });

  test('matches by option value and area range', () => {
    expect(findRule(FE, 'gid://shopify/ProductVariant/1', '35 / Basic / 2 Colors')).toBe(FE.rules[1]);
    expect(findRule(FE, 'gid://shopify/ProductVariant/1', '36 / Basic / 2 Colors')).toBe(FE.rules[2]);
    expect(findRule(FE, 'gid://shopify/ProductVariant/1', '36 / Basic / 3 Colors')).toBeNull();
  });

  test('matches by variant id', () => {
    const config = { rules: [{ variants: ['5'], type: 'fixed_price', breaks: [[10, 1]] }] };
    expect(findRule(config, 'gid://shopify/ProductVariant/5', 'Default Title')).toBe(config.rules[0]);
    expect(findRule(config, 'gid://shopify/ProductVariant/6', 'Default Title')).toBeNull();
  });

  test('picks the largest break reached', () => {
    const rule = FE.rules[0];
    expect(findBreak(rule, 24)).toBeNull();
    expect(findBreak(rule, 25)).toEqual([25, 20]);
    expect(findBreak(rule, 500)).toEqual([51, 33.33]);
  });

  test('truncates percentage discounts to whole cents like the theme', () => {
    expect(tierUnitCents('percentage', 36.04, 462)).toBe(296);
  });

  test('fixed price and amount off', () => {
    expect(tierUnitCents('fixed_price', 2.9, 400)).toBe(290);
    expect(tierUnitCents('fixed_price', 5, 400)).toBe(400); // never raises the price
    expect(tierUnitCents('amount_off', 0.5, 400)).toBe(350);
    expect(tierUnitCents('amount_off', 9, 400)).toBe(0);
  });

  test('no change when the tier does not lower the price', () => {
    const config = { rules: [{ type: 'fixed_price', breaks: [[10, 5]] }] };
    expect(lineTierCents(config, { variantId: 'x/1', title: 'Default Title', quantity: 20, unitCents: 400 })).toBeNull();
  });
});

describe('per-variant tiers', () => {
  const line = (quantity, unitCents = 77) => ({ variantId: 'gid://shopify/ProductVariant/1', title: '16 / Basic / 1 Color', quantity, unitCents });
  const productId = 'gid://shopify/Product/77';
  const variantRule = { type: 'fixed_price', breaks: [[24, 0.74], [48, 0.67]] };

  test('the variant rule prices the line', () => {
    const config = combineConfigs(null, null, productId, variantRule);
    expect(lineTierCents(config, line(12))).toBeNull();
    expect(lineTierCents(config, line(24))).toBe(74);
    expect(lineTierCents(config, line(100))).toBe(67);
  });

  test('goes ahead of the product rules', () => {
    expect(lineTierCents(combineConfigs(FE, null, productId, variantRule), line(30))).toBe(74);
    expect(lineTierCents(combineConfigs(FE, null, productId, null), line(30, 500))).toBe(400);
  });

  test('customer special rules go ahead of the variant rule', () => {
    const special = { 77: { rules: [{ type: 'fixed_price', value: 0.5 }] } };
    expect(lineTierCents(combineConfigs(FE, special, productId, variantRule), line(30))).toBe(50);
  });

  test('ignores a variant value that is not a rule object', () => {
    expect(combineConfigs(null, null, productId, [[24, 1]])).toBeNull();
    expect(combineConfigs(null, null, productId, 'x')).toBeNull();
  });
});

describe('customer special discounts', () => {
  const line = (title, quantity) => ({ variantId: 'gid://shopify/ProductVariant/1', title, quantity, unitCents: 500 });
  const productId = 'gid://shopify/Product/77';

  test('without special discounts the product config is used', () => {
    const config = combineConfigs(FE, null, productId);
    expect(lineTierCents(config, line('16 / Basic / 1 Color', 25))).toBe(400);
  });

  test('a matching customer rule replaces the product tiers', () => {
    const special = { 77: { rules: [{ match: { Colors: '1 Color' }, type: 'percentage', breaks: [[10, 50]] }] } };
    const config = combineConfigs(FE, special, productId);
    expect(lineTierCents(config, line('16 / Basic / 1 Color', 25))).toBe(250);
    // Below the customer's break: no discount, the product tier does not come back.
    expect(lineTierCents(config, line('16 / Basic / 1 Color', 9))).toBeNull();
    // Variants the customer rule does not match keep the product tiers.
    expect(lineTierCents(config, line('36 / Basic / 2 Colors', 25))).toBe(350);
  });

  test('"value" is a discount for any quantity', () => {
    const special = { 77: { rules: [{ type: 'fixed_price', value: 3.25 }] } };
    expect(lineTierCents(combineConfigs(FE, special, productId), line('16 / Basic / 1 Color', 1))).toBe(325);
  });

  test('"*" covers every product, after the product-specific entry', () => {
    const special = {
      77: { rules: [{ match: { Colors: '2 Colors' }, type: 'amount_off', value: 1 }] },
      '*': { rules: [{ type: 'percentage', value: 10 }] },
    };
    const config = combineConfigs(FE, special, productId);
    expect(lineTierCents(config, line('16 / Basic / 2 Colors', 1))).toBe(400);
    expect(lineTierCents(config, line('16 / Basic / 1 Color', 1))).toBe(450);
    expect(lineTierCents(combineConfigs(null, special, 'gid://shopify/Product/5'), line('Default Title', 1))).toBe(450);
  });

  test('customer configs use their own options, else the product\'s', () => {
    const special = { 77: { options: ['Size'], rules: [{ match: { Size: 'L' }, type: 'fixed_price', value: 1 }] } };
    const config = combineConfigs(FE, special, productId);
    expect(lineTierCents(config, line('L', 1))).toBe(100);
    expect(lineTierCents(config, line('16 / Basic / 1 Color', 25))).toBe(400);
  });

  test('"breaks": [] blocks the product tiers for that customer', () => {
    const special = { 77: { rules: [{ type: 'percentage', breaks: [] }] } };
    expect(lineTierCents(combineConfigs(FE, special, productId), line('16 / Basic / 1 Color', 100))).toBeNull();
  });
});

describe('shipping protection', () => {
  const config = { percent: 2, threshold: 100, minimum: 0.98 };
  test('flat minimum under the threshold', () => {
    expect(protectionCents(config, 9999)).toBe(98);
  });
  test('2% from the threshold up', () => {
    expect(protectionCents(config, 10000)).toBe(200);
    expect(protectionCents(config, 53980)).toBe(1080);
  });
});
