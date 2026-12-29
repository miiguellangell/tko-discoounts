import '@shopify/ui-extensions/preact';
import {render} from 'preact';
import {useEffect, useRef, useState} from 'preact/hooks';

// Used only if the shop metafield tko.shipping_protection can't be read.
const DEFAULTS = {variant_id: '68128411156648', percent: 2, threshold: 100, minimum: 0.98};

// Protection is on by default: the extension adds it every time the buyer
// reaches checkout (the theme drops the line whenever they return to the
// store). It only stays off if the buyer unchecks it during this visit.
//
// Exceptions: it isn't offered, and is removed if present, when the buyer
// picks up in store, or every product in the cart is listed in the
// excluded_product_ids setting.

export default async () => {
  render(<Extension />, document.body);
};

function readConfig() {
  const entry = shopify.appMetafields.value.find(
    (m) => m.target.type === 'shop' && m.metafield.namespace === 'tko' && m.metafield.key === 'shipping_protection',
  );
  if (!entry) return DEFAULTS;
  try {
    return {...DEFAULTS, ...JSON.parse(String(entry.metafield.value))};
  } catch {
    return DEFAULTS;
  }
}

// "123, 456" (or product GIDs) -> Set {'123', '456'}
function excludedProductIds() {
  const value = String(shopify.settings.value.excluded_product_ids ?? '');
  return new Set(value.split(',').map((id) => id.trim().split('/').pop()).filter(Boolean));
}

// The carrier service (TKO Sales Rates) returns its pickup as a regular
// shipping rate, so its type isn't 'pickup'; it's matched by service code, or
// by title in case the code checkout exposes differs from the order's.
const PICKUP_RATE_CODES = ['40009']; // "- Pick up at Pompano Beach, FL"
const PICKUP_TITLE = /\bpick[\s-]?up\b/i;

function isPickupOption(option) {
  if (option.type === 'pickup') return true;
  if (option.type === 'pickupPoint') return false;
  return PICKUP_RATE_CODES.includes(option.code) || PICKUP_TITLE.test(option.title ?? '');
}

// Every delivery group that offers pickup has it selected. Lines that don't
// ship (service fees) get their own group with a single "Shipping" option, so
// groups without a pickup option are ignored. null while nothing is selected
// (no address yet, or the rates are being recalculated).
function isStorePickup() {
  const groups = shopify.deliveryGroups.value;
  if (!groups.some((group) => group.deliveryOptions.length)) return null;
  const offering = groups.filter((group) => group.deliveryOptions.some(isPickupOption));
  const selected = offering.map((group) =>
    group.deliveryOptions.find((option) => option.handle === group.selectedDeliveryOption?.handle),
  );
  if (selected.some((option) => !option)) return null;
  return selected.length > 0 && selected.every(isPickupOption);
}

function Extension() {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [declined, setDeclined] = useState(false);
  const autoAddTried = useRef(false);
  const autoRemoveTried = useRef(false);
  const lastPickup = useRef(false);

  const config = readConfig();
  const variantGid = `gid://shopify/ProductVariant/${config.variant_id}`;
  const lines = shopify.lines.value;
  const protectionLines = lines.filter((line) => line.merchandise.id === variantGid);
  const active = protectionLines.length > 0;
  const canAdd = shopify.instructions.value.lines.canAddCartLine;
  const otherLines = lines.filter((line) => line.merchandise.id !== variantGid);
  const hasOtherLines = otherLines.length > 0;
  const excluded = excludedProductIds();
  const onlyExcluded =
    hasOtherLines && otherLines.every((line) => excluded.has(line.merchandise.product.id.split('/').pop()));
  // Keep the last answer during a recalculation, so the line isn't added back.
  const pickup = isStorePickup();
  if (pickup !== null) lastPickup.current = pickup;
  const exempt = onlyExcluded || lastPickup.current;

  useEffect(() => {
    if (exempt) {
      // Add it again if the buyer switches back to shipping.
      autoAddTried.current = false;
      return;
    }
    if (autoAddTried.current || active || declined || !canAdd || !hasOtherLines) return;
    autoAddTried.current = true;
    shopify.applyCartLinesChange({type: 'addCartLine', merchandiseId: variantGid, quantity: 1}).catch(() => {});
  }, [active, declined, canAdd, hasOtherLines, exempt, variantGid]);

  useEffect(() => {
    if (!exempt) {
      autoRemoveTried.current = false;
      return;
    }
    if (!active || autoRemoveTried.current) return;
    autoRemoveTried.current = true;
    for (const line of protectionLines) {
      shopify.applyCartLinesChange({type: 'removeCartLine', id: line.id, quantity: line.quantity}).catch(() => {});
    }
  }, [exempt, active]);

  if (!active && !canAdd) return null;
  // Nothing to protect without other items.
  // If removing it failed, keep the checkbox so the buyer can uncheck it.
  if (!hasOtherLines || (exempt && !active)) return null;

  const currencyCode = shopify.cost.subtotalAmount.value.currencyCode;
  const amount = active ? sumLines(protectionLines) : estimate(config, sumLines(lines.filter((l) => l.merchandise.id !== variantGid)));
  const label = shopify.i18n.translate('label', {
    amount: shopify.i18n.formatCurrency(amount, {currency: currencyCode}),
  });

  async function onChange(event) {
    const wanted = event.target.checked;
    setBusy(true);
    setFailed(false);
    try {
      const results = wanted
        ? [await shopify.applyCartLinesChange({type: 'addCartLine', merchandiseId: variantGid, quantity: 1})]
        : await Promise.all(
            protectionLines.map((line) =>
              shopify.applyCartLinesChange({type: 'removeCartLine', id: line.id, quantity: line.quantity}),
            ),
          );
      if (results.some((result) => result.type === 'error')) {
        setFailed(true);
      } else {
        setDeclined(!wanted);
      }
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <s-stack gap="small-200">
      <s-checkbox
        checked={active}
        disabled={busy || (!active && !canAdd)}
        label={label}
        onChange={onChange}
      />
      <s-text color="subdued">{shopify.i18n.translate('description')}</s-text>
      {failed && <s-banner tone="critical">{shopify.i18n.translate('error')}</s-banner>}
    </s-stack>
  );
}

function sumLines(lines) {
  return lines.reduce((sum, line) => sum + Number(line.cost.totalAmount.amount), 0);
}

// Same math as the Cart Transform (shipping_protection.js); the real charge
// shows once the line is in the cart.
function estimate(config, subtotal) {
  if (subtotal >= Number(config.threshold)) {
    return Math.round(subtotal * Number(config.percent)) / 100;
  }
  return Number(config.minimum);
}
