// @ts-check
import { cartRuleErrors } from './cart_rules';

/**
 * @typedef {import("../generated/api").CartValidationsGenerateRunInput} CartValidationsGenerateRunInput
 * @typedef {import("../generated/api").CartValidationsGenerateRunResult} CartValidationsGenerateRunResult
 */

/**
 * Blocks checkout when the cart breaks a rule in cart_rules.js.
 * Cart interactions (storefront add/change/remove) are left alone: the theme
 * already stops adds that break them, and an error there would also block
 * the buyer from removing lines to fix the cart.
 *
 * @param {CartValidationsGenerateRunInput} input
 * @returns {CartValidationsGenerateRunResult}
 */
export function cartValidationsGenerateRun(input) {
  if (input.buyerJourney.step === 'CART_INTERACTION') return { operations: [] };

  const messages = cartRuleErrors(input.cart.lines, input.localization.language.isoCode);
  if (!messages.length) return { operations: [] };

  return {
    operations: [{ validationAdd: { errors: messages.map((message) => ({ message, target: '$.cart' })) } }],
  };
}
