import '@shopify/ui-extensions/preact';
import {render} from 'preact';
import {useEffect, useRef, useState} from 'preact/hooks';

// Used only if the shop metafield tko.shipping_protection can't be read.
const DEFAULTS = {variant_id: '68128411156648', percent: 2, threshold: 100, minimum: 0.98};

// Protection is on by default: the extension adds it every time the buyer
// reaches checkout (the theme drops the line whenever they return to the
// store). It only stays off if the buyer unchecks it during this visit.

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

function Extension() {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [declined, setDeclined] = useState(false);
  const autoAddTried = useRef(false);

  const config = readConfig();
  const variantGid = `gid://shopify/ProductVariant/${config.variant_id}`;
  const lines = shopify.lines.value;
  const protectionLines = lines.filter((line) => line.merchandise.id === variantGid);
  const active = protectionLines.length > 0;
  const canAdd = shopify.instructions.value.lines.canAddCartLine;
  const hasOtherLines = lines.some((line) => line.merchandise.id !== variantGid);

  useEffect(() => {
    if (autoAddTried.current || active || declined || !canAdd || !hasOtherLines) return;
    autoAddTried.current = true;
    shopify.applyCartLinesChange({type: 'addCartLine', merchandiseId: variantGid, quantity: 1}).catch(() => {});
  }, [active, declined, canAdd, hasOtherLines, variantGid]);

  if (!active && !canAdd) return null;
  // Nothing to protect without other items.
  if (!hasOtherLines) return null;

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
