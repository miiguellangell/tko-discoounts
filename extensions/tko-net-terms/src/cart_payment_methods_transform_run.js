// @ts-check
import { hiddenMethodIds } from './net_terms';

/**
 * @typedef {import("../generated/api").CartPaymentMethodsTransformRunInput} CartPaymentMethodsTransformRunInput
 * @typedef {import("../generated/api").CartPaymentMethodsTransformRunResult} CartPaymentMethodsTransformRunResult
 */

/**
 * Hides Net5 / Net15 / Net30 / Net60 unless the logged-in customer has the matching tag.
 *
 * @param {CartPaymentMethodsTransformRunInput} input
 * @returns {CartPaymentMethodsTransformRunResult}
 */
export function cartPaymentMethodsTransformRun(input) {
  const hasTags = input.cart.buyerIdentity?.customer?.hasTags;
  return {
    operations: hiddenMethodIds(input.paymentMethods, hasTags).map((paymentMethodId) => ({
      paymentMethodHide: { paymentMethodId },
    })),
  };
}
