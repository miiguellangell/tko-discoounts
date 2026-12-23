// Per-order cart rules:
// - At most MAX_LINES customer-facing lines (Jobs). Lines of products tagged
//   "hidde-product" (art-service / setup / color fees, shipping protection)
//   ride along with their parent line and don't count.
// - Patches (tag "Patches") and transfers (tag "transfer"/"transfers") can't
//   share an order. "hidde-product" lines are never either.
// - Every fee line ("hidde-product", except shipping protection, which is
//   chosen in checkout on its own) belongs to a product line: nested under
//   it, or with a "_Parent Job" equal to a line's "Job". A fee with neither
//   (e.g. re-added by a cart permalink, which drops properties) blocks
//   checkout; the theme's cart drawer removes it on the next page load.
// The theme stops adds that break them with the same rules:
// tko-web-site/src/scripts/components/cart-rules.js and
// snippets/product-category.liquid (keep the number and tags in sync).

export const MAX_LINES = 35;

const MESSAGES = {
  en: {
    lines: (max, count) =>
      `Orders are limited to ${max} items. Your cart has ${count}: remove ${count - max} to check out, or place a second order.`,
    mixed: () => 'Patches and transfers need separate orders: remove one or the other from your cart to check out.',
    orphanFee: () => 'Your cart has a service fee without its product. Go back to your cart to update it, then check out again.',
  },
  es: {
    lines: (max, count) =>
      `Las órdenes tienen un límite de ${max} ítems. Tu carrito tiene ${count}: quita ${count - max} para pagar, o haz una segunda orden.`,
    mixed: () => 'Los patches y los transfers van en órdenes separadas: quita unos u otros del carrito para poder pagar.',
    orphanFee: () => 'Tu carrito tiene un cargo de servicio sin su producto. Vuelve al carrito para actualizarlo y paga de nuevo.',
  },
};

const productOf = (line) => line.merchandise?.product;

/** Lines that count toward the line limit. */
export function countedLines(lines) {
  return lines.filter((line) => !productOf(line)?.hiddenLine).length;
}

/** Whether the cart has both patches and transfers. */
export function mixesPatchesAndTransfers(lines) {
  const visible = lines.map(productOf).filter((product) => product && !product.hiddenLine);
  return visible.some((p) => p.patches) && visible.some((p) => p.transfers && !p.patches);
}

export const SHIPPING_PROTECTION_HANDLE = 'shipping-protection';

/** Whether a fee line has no product line to belong to. */
function isOrphanFee(line, jobs) {
  const product = productOf(line);
  if (!product?.hiddenLine || product.handle === SHIPPING_PROTECTION_HANDLE) return false;
  if (line.parentRelationship?.parent) return false;
  const parentJob = line.parentJob?.value;
  return !(parentJob && jobs.has(String(parentJob)));
}

/** Whether the cart has a fee line with no product line. */
export function hasOrphanFee(lines) {
  const jobs = new Set();
  lines.forEach((line) => {
    const job = line.job?.value || line.legacyJob?.value;
    if (job) jobs.add(String(job));
  });
  return lines.some((line) => isOrphanFee(line, jobs));
}

/** The error messages for this cart (empty when it follows every rule). */
export function cartRuleErrors(lines, languageIsoCode) {
  const lang = String(languageIsoCode || '').toLowerCase().startsWith('es') ? 'es' : 'en';
  const errors = [];
  if (hasOrphanFee(lines)) errors.push(MESSAGES[lang].orphanFee());
  if (mixesPatchesAndTransfers(lines)) errors.push(MESSAGES[lang].mixed());
  const count = countedLines(lines);
  if (count > MAX_LINES) errors.push(MESSAGES[lang].lines(MAX_LINES, count));
  return errors;
}
