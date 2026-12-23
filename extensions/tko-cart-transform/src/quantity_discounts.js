// Quantity-break (volume) pricing per cart line. Each line (one Job) is
// priced on its own quantity, the same way the product page quotes it.
//
// Config: product metafield tko.quantity_discounts (json), written by tko-utils.
// {
//   "options": ["Area (in²)", "Shape", "Colors"],  // option names, in variant-title order
//   "rules": [
//     {
//       "variants": ["49012345678901"],             // optional: numeric variant IDs
//       "match": {                                  // optional: option conditions
//         "Colors": "2 Colors",                     //   exact value
//         "Area (in²)": { "min": 36, "max": 99 }    //   numeric range, inclusive
//       },
//       "type": "percentage" | "amount_off" | "fixed_price",
//       "breaks": [[25, 20.83], [51, 34.48]]        // [min quantity, value]
//     }
//   ]
// }
// The first rule that matches the variant wins; a rule with neither
// `variants` nor `match` covers every variant. `amount_off` and
// `fixed_price` are per unit, in the shop currency. A rule without quantity
// breaks can give `"value": 10` instead, same as `"breaks": [[1, 10]]`.
//
// Per-variant tiers: variant metafield tko.quantity_discounts (json), one
// rule without `variants`/`match`, for products whose tiers don't fit the
// product metafield (functions get null for a metafield over 10,000 bytes):
//   { "type": "fixed_price", "breaks": [[24, 0.74], [32, 0.70]] }
// It goes after the customer's special rules and before the product's.
//
// Special discounts per customer: customer metafield tko.special_discounts
// (json), keyed by numeric product ID, plus "*" for every product:
// {
//   "8123456789012": { "options": [...], "rules": [...] },  // same format
//   "*": { "rules": [{ "type": "percentage", "value": 5 }] }
// }
// Its rules go before the product's: when one of them matches the variant it
// replaces the product's tiers; otherwise the product's tiers still apply.
// A matching rule with `"breaks": []` gives no discount at all. A customer
// config without `options` uses the product's.
//
// The function input has no selectedOptions, so option values come from the
// variant title ("16 / Basic / 2 Colors") split in `options` order.

const EPSILON = 1e-9;

export function numericId(gid) {
  return String(gid).split('/').pop();
}

export function optionValues(title, optionNames) {
  if (!Array.isArray(optionNames) || !optionNames.length || !title) return null;
  const values = String(title).split(' / ');
  if (values.length !== optionNames.length) return null;
  return Object.fromEntries(optionNames.map((name, i) => [name, values[i]]));
}

function conditionHolds(condition, value) {
  if (value == null) return false;
  if (condition !== null && typeof condition === 'object') {
    const n = parseFloat(value);
    if (!Number.isFinite(n)) return false;
    if (condition.min != null && n < condition.min - EPSILON) return false;
    if (condition.max != null && n > condition.max + EPSILON) return false;
    return true;
  }
  return String(condition) === String(value);
}

export function ruleMatches(rule, variantId, values) {
  if (Array.isArray(rule.variants) && rule.variants.length) {
    if (!rule.variants.map(String).includes(numericId(variantId))) return false;
  }
  const conditions = Object.entries(rule.match || {});
  if (!conditions.length) return true;
  return !!values && conditions.every(([name, condition]) => conditionHolds(condition, values[name]));
}

function validConfig(config) {
  return config && typeof config === 'object' && Array.isArray(config.rules) ? config : null;
}

function variantLayer(variantRule) {
  return variantRule && typeof variantRule === 'object' && !Array.isArray(variantRule)
    ? { rules: [variantRule] }
    : null;
}

// One config: the customer's rules, then the variant's rule, then the
// product's. Each rule keeps the option names of its own config in `options`.
export function combineConfigs(productConfig, specialDiscounts, productId, variantRule = null) {
  const product = validConfig(productConfig);
  const special = specialDiscounts && typeof specialDiscounts === 'object' ? specialDiscounts : {};
  const layers = [
    validConfig(special[numericId(productId)]),
    validConfig(special['*']),
    variantLayer(variantRule),
    product,
  ];
  const rules = [];
  for (const config of layers) {
    if (!config) continue;
    const options = config.options || product?.options;
    for (const rule of config.rules) {
      if (rule && typeof rule === 'object') rules.push({ ...rule, options: rule.options || options });
    }
  }
  return rules.length ? { rules } : null;
}

export function findRule(config, variantId, title) {
  if (!config || !Array.isArray(config.rules)) return null;
  return (
    config.rules.find((rule) =>
      ruleMatches(rule, variantId, optionValues(title, rule.options || config.options)),
    ) || null
  );
}

export function ruleBreaks(rule) {
  if (Array.isArray(rule.breaks)) return rule.breaks;
  return rule.value != null ? [[1, rule.value]] : [];
}

// Largest break whose minimum quantity is <= quantity.
export function findBreak(rule, quantity) {
  let matched = null;
  for (const [minQty, value] of ruleBreaks(rule)) {
    if (quantity >= minQty && (!matched || minQty > matched[0])) matched = [minQty, value];
  }
  return matched;
}

// New unit price in cents. Percentages truncate the per-unit discount to
// whole cents, like the theme's percentOffUnitPrice(): $4.62 at 36.04% →
// $1.66 off → $2.96. Never above the current price, never below zero.
export function tierUnitCents(type, value, unitCents, currencyRate = 1) {
  const v = Number(value);
  if (!Number.isFinite(v) || unitCents <= 0) return unitCents;
  let cents;
  if (type === 'percentage') cents = unitCents - Math.floor((unitCents * v) / 100 + EPSILON);
  else if (type === 'amount_off') cents = unitCents - Math.round(v * currencyRate * 100);
  else if (type === 'fixed_price') cents = Math.round(v * currencyRate * 100);
  else return unitCents;
  return Math.max(0, Math.min(unitCents, cents));
}

// Tier unit price in cents for a line, or null when no tier lowers it.
export function lineTierCents(config, { variantId, title, quantity, unitCents, currencyRate = 1 }) {
  const rule = findRule(config, variantId, title);
  if (!rule) return null;
  const tier = findBreak(rule, quantity);
  if (!tier) return null;
  const cents = tierUnitCents(rule.type, tier[1], unitCents, currencyRate);
  return cents < unitCents ? cents : null;
}
