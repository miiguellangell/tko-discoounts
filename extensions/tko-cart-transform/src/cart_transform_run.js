// @ts-check
import { combineConfigs, lineTierCents, numericId } from './quantity_discounts';
import { protectionCents } from './shipping_protection';

/**
 * @typedef {import("../generated/api").CartTransformRunInput} CartTransformRunInput
 * @typedef {import("../generated/api").CartTransformRunResult} CartTransformRunResult
 */

/**
 * @param {number} cents
 */
function priceUpdate(cartLineId, cents) {
  return {
    lineUpdate: {
      cartLineId,
      price: { adjustment: { fixedPricePerUnit: { amount: (cents / 100).toFixed(2) } } },
    },
  };
}

/**
 * Quantity breaks first (the customer's special discounts, then the
 * variant's tiers, then the product's), then shipping protection on the
 * resulting subtotal, so the protection fee always matches what the buyer
 * pays for the rest.
 *
 * @param {CartTransformRunInput} input
 * @returns {CartTransformRunResult}
 */
export function cartTransformRun(input) {
  const operations = [];
  const currencyRate = Number(input.presentmentCurrencyRate) || 1;
  const protection = input.shop.shippingProtection?.jsonValue;
  const protectionVariantId = protection?.variant_id ? String(protection.variant_id) : null;
  const specialDiscounts = input.cart.buyerIdentity?.customer?.specialDiscounts?.jsonValue;

  let subtotalCents = 0;
  const protectionLines = [];

  for (const line of input.cart.lines) {
    const unitCents = Math.round(Number(line.cost.amountPerQuantity.amount) * 100);
    const merchandise = line.merchandise;
    if (merchandise.__typename !== 'ProductVariant') {
      subtotalCents += unitCents * line.quantity;
      continue;
    }
    if (protectionVariantId && numericId(merchandise.id) === protectionVariantId) {
      protectionLines.push(line);
      continue;
    }

    const config = combineConfigs(
      merchandise.product.quantityDiscounts?.jsonValue,
      specialDiscounts,
      merchandise.product.id,
      merchandise.variantQuantityDiscounts?.jsonValue,
    );
    const tierCents = lineTierCents(config, {
      variantId: merchandise.id,
      title: merchandise.title,
      quantity: line.quantity,
      unitCents,
      currencyRate,
    });
    if (tierCents != null) operations.push(priceUpdate(line.id, tierCents));
    subtotalCents += (tierCents ?? unitCents) * line.quantity;
  }

  if (protectionLines.length) {
    const cents = protectionCents(protection, subtotalCents, currencyRate);
    // The fee is per cart: one unit carries it, any extra lines/units are free.
    protectionLines.forEach((line, i) => {
      operations.push(priceUpdate(line.id, i === 0 ? Math.round(cents / line.quantity) : 0));
    });
  }

  return { operations };
}
