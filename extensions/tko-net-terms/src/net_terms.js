// Net terms (manual payment methods) are only offered to customers tagged for them.
// A method is matched by its name with case, spaces and punctuation ignored, so
// "Net 30", "NET-30" or "Net 30 Terms" all count as net30. The number must match
// exactly: "Net 50" is not net5.

export const TERMS = ['net5', 'net15', 'net30', 'net60'];

export function normalize(text) {
  return String(text ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

/** The term a payment method name belongs to, or null. */
export function termOf(name) {
  for (const [, days] of normalize(name).matchAll(/net(\d+)/g)) {
    const term = `net${Number(days)}`;
    if (TERMS.includes(term)) return term;
  }
  return null;
}

/** Terms the customer is tagged for (hasTags responses; null when not logged in). */
export function customerTerms(hasTags) {
  const terms = new Set();
  for (const { tag, hasTag } of hasTags ?? []) {
    if (hasTag && TERMS.includes(normalize(tag))) terms.add(normalize(tag));
  }
  return terms;
}

/** IDs of the payment methods to hide. */
export function hiddenMethodIds(paymentMethods, hasTags) {
  const allowed = customerTerms(hasTags);
  return paymentMethods
    .filter((method) => {
      const term = termOf(method.name);
      return term && !allowed.has(term);
    })
    .map((method) => method.id);
}
