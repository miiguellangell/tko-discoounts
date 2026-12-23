import '@shopify/ui-extensions/preact';
import {render} from 'preact';
import {useState} from 'preact/hooks';

// Optional "Purchase Order" input. Saves cart metafield custom.purchase_order;
// the order metafield definition of the same namespace/key (max 15 chars,
// ^[A-Za-z0-9]{1,15}$) has cartToOrderCopyable on, so Shopify copies the value
// to the order when it's placed.
const NAMESPACE = 'custom';
const KEY = 'purchase_order';
const MAX = 15;

export default async () => {
  render(<Extension />, document.body);
};

function clean(value) {
  return String(value ?? '').replace(/[^A-Za-z0-9]/g, '').slice(0, MAX);
}

function savedValue() {
  const entry = shopify.appMetafields.value.find(
    (m) => m.target.type === 'cart' && m.metafield.namespace === NAMESPACE && m.metafield.key === KEY,
  );
  return entry ? String(entry.metafield.value) : '';
}

function Extension() {
  const [value, setValue] = useState(savedValue);
  const [error, setError] = useState('');

  if (!shopify.instructions.value.metafields.canSetCartMetafields) return null;

  async function save(raw) {
    const next = clean(raw);
    setValue(next);
    setError('');
    if (next === savedValue()) return;
    try {
      const result = next
        ? await shopify.applyMetafieldChange({
            type: 'updateCartMetafield',
            metafield: {namespace: NAMESPACE, key: KEY, type: 'single_line_text_field', value: next},
          })
        : await shopify.applyMetafieldChange({type: 'removeCartMetafield', namespace: NAMESPACE, key: KEY});
      if (result.type === 'error') setError(shopify.i18n.translate('purchaseOrder.error'));
    } catch {
      setError(shopify.i18n.translate('purchaseOrder.error'));
    }
  }

  return (
    <s-stack gap="small-200">
      <s-text-field
        label={shopify.i18n.translate('purchaseOrder.label')}
        value={value}
        maxLength={MAX}
        error={error}
        onInput={(event) => setValue(clean(event.target.value))}
        onChange={(event) => save(event.target.value)}
      />
      <s-text color="subdued">{shopify.i18n.translate('purchaseOrder.details')}</s-text>
    </s-stack>
  );
}
