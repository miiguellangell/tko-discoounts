// Shipping protection: the storefront toggle adds the protection variant
// (quantity 1); this prices it from the rest of the cart.
//
// Config: shop metafield tko.shipping_protection (json), written by
// tko-utils/create_shipping_protection.py.
// {
//   "variant_id": "49012345678901",
//   "percent": 2,        // % of the cart subtotal ...
//   "threshold": 100,    // ... when the subtotal is >= threshold
//   "minimum": 0.98      // flat price below the threshold
// }
// Amounts are in the shop currency; the subtotal is in cents of the
// presentment currency (after quantity-break prices).

export function protectionCents(config, subtotalCents, currencyRate = 1) {
  const percent = Number(config.percent);
  const thresholdCents = Math.round(Number(config.threshold) * currencyRate * 100);
  const minimumCents = Math.round(Number(config.minimum) * currencyRate * 100);
  if (subtotalCents >= thresholdCents) return Math.round((subtotalCents * percent) / 100);
  return minimumCents;
}
