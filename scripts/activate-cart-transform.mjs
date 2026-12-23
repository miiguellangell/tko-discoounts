// Registers the tko-cart-transform function on the store (once).
// `shopify app execute` only runs mutations on dev stores, so this script
// authenticates as the app itself with the client credentials grant, which
// works because the app and the store belong to the same organization.
//
// Needs .env in the app root (gitignored):
//   CLIENT_SECRET=...            (Dev Dashboard → tko-discounts → Credentials)
//   SHOPIFY_STORE=...            (optional, defaults to tko-sales-3416.myshopify.com)
//
// Usage:
//   node scripts/activate-cart-transform.mjs            # show current state
//   node scripts/activate-cart-transform.mjs --create   # register it

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const API_VERSION = '2026-07';
const FUNCTION_HANDLE = 'tko-cart-transform';
const DEFAULT_STORE = 'tko-sales-3416.myshopify.com';
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

function loadEnv() {
  const file = path.join(root, '.env');
  if (!fs.existsSync(file)) throw new Error(`Missing ${file}`);
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z_]+)\s*=\s*"?([^"\n]*)"?\s*$/);
    if (m) process.env[m[1]] ??= m[2];
  }
}

function clientId() {
  const toml = fs.readFileSync(path.join(root, 'shopify.app.toml'), 'utf8');
  return toml.match(/^client_id\s*=\s*"([^"]+)"/m)[1];
}

async function getToken(store) {
  const res = await fetch(`https://${store}/admin/oauth/access_token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'client_credentials',
      client_id: clientId(),
      client_secret: clientSecret,
    }),
  });
  if (!res.ok) throw new Error(`Token request failed: ${res.status} ${await res.text()}`);
  return (await res.json()).access_token;
}

async function gql(store, token, query) {
  const res = await fetch(`https://${store}/admin/api/${API_VERSION}/graphql.json`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Shopify-Access-Token': token },
    body: JSON.stringify({ query }),
  });
  const body = await res.json();
  if (body.errors) throw new Error(JSON.stringify(body.errors));
  return body.data;
}

loadEnv();
const store = process.env.SHOPIFY_STORE || DEFAULT_STORE;
const clientSecret = process.env.SHOPIFY_CLIENT_SECRET || process.env.CLIENT_SECRET;
if (!clientSecret) throw new Error('Set CLIENT_SECRET (or SHOPIFY_CLIENT_SECRET) in .env');
const token = await getToken(store);

const current = await gql(store, token, '{ cartTransforms(first: 5) { nodes { id functionId blockOnFailure } } }');
console.log('Current cart transforms:', JSON.stringify(current.cartTransforms.nodes));

if (process.argv.includes('--create')) {
  if (current.cartTransforms.nodes.length) {
    console.log('Already registered, nothing to do.');
  } else {
    const data = await gql(store, token, `mutation {
      cartTransformCreate(functionHandle: "${FUNCTION_HANDLE}", blockOnFailure: false) {
        cartTransform { id functionId blockOnFailure }
        userErrors { field message }
      }
    }`);
    console.log(JSON.stringify(data.cartTransformCreate, null, 2));
  }
}
