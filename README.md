# tko-discounts

Shopify app (extensions only) for TKO. It replaces Orichi Quantity Breaks.

## extensions/tko-cart-transform

One Cart Transform (`cart.transform.run`) that does, in order:

1. **Quantity discounts.** Each cart line (one Job) is priced on its own quantity
   with `lineUpdate` → `fixedPricePerUnit`. Rules come from the product
   metafield `tko.quantity_discounts` (json). The format is documented at the top
   of `src/quantity_discounts.js`. A rule matches by variant ID, by option value
   (`"Colors": "2 Colors"`) or by numeric range (`"Area (in²)": {"min": 36}`).
   Option values are read from the variant title, because the function input
   has no `selectedOptions`.
2. **Shipping protection.** Prices the protection variant at 2% of the rest of
   the cart (after tier prices) when it is >= $100, or a flat $0.98 below that.
   The config is the shop metafield `tko.shipping_protection` (json), written by
   `tko-utils/create_shipping_protection.py`.

`lineUpdate` needs Shopify Plus (TKO is on Plus). There is one Cart Transform
per app per store, so new cart price logic belongs in this same function.

### Tests

```bash
cd extensions/tko-cart-transform
npx vitest run
```

`tests/logic.test.js` holds unit tests. `tests/fixtures/*.json` build the wasm
and run it against sample carts.

### Deploy and activate (once)

1. `npm run deploy` (from the app root).
2. Install the app on the TKO store (Dev Dashboard → the app → Install). It
   asks for the `read/write_cart_transforms` scopes.
3. Register the Cart Transform:

   ```bash
   npx shopify app execute --store <store>.myshopify.com \
     -q 'mutation { cartTransformCreate(functionHandle: "tko-cart-transform", blockOnFailure: false) { cartTransform { id } userErrors { field message } } }'
   ```

   With `blockOnFailure: false`, checkout keeps working at list prices if the
   function fails.

## extensions/shipping-protection-checkout

Checkout UI extension (Preact, target
`purchase.checkout.shipping-option-list.render-after`): a checkbox under the
shipping methods that adds or removes the protection variant with
`applyCartLinesChange`. It reads the same shop metafield
`tko.shipping_protection` to know the variant and show the estimate; once the
line is in the cart it shows the real price from the Cart Transform. It's on by
default: the extension adds the line every time the buyer reaches checkout. It
only stays off if the buyer unchecks it during that visit; nothing remembers the
choice, so the next visit to checkout adds it again. It's hidden when the checkout doesn't allow adding lines (e.g.
accelerated checkouts). Place it in the checkout editor (Settings → Checkout →
Customize) after deploying.

The theme removes the protection line when the buyer goes back to the store,
so it's only ever chosen in checkout.
