# V2 Store Environment and PayFast CSP Specification

**Status:** M0 design; no production migration or credential has been applied.  
**Last verified:** 4 December 2026

## 1. Required environment variables

Add these server-side values to local, preview/staging and production
environments:

| Variable | Required | Meaning |
| --- | --- | --- |
| `MERCHANT_CREDENTIALS_ENCRYPTION_KEY` | M1+ | Versioned 32-byte AES-256 key used to encrypt merchant credentials at rest. |
| `MERCHANT_CREDENTIALS_ENCRYPTION_KEY_PREVIOUS` | Rotation only | Previous key retained for decryption while records are re-encrypted. |
| `PAYFAST_ALLOW_LIVE` | Yes | Environment-level guard. Must be `false` locally, in preview and in staging. |
| `NEXT_PUBLIC_STORE_USE_MOCKS` | Frontend only | Development-only UI mock switch. Must remain `false` in production. |

`.env.example` contains placeholders only and must never contain a real key,
merchant credential, passphrase or service-role token.

## 2. Merchant credential encryption

### Key format

```text
v1:<64 lowercase hex characters>
```

- `v1` is the encryption-key version.
- The 64 hex characters decode to exactly 32 bytes.
- Generate with a cryptographically secure source, for example Node:
  `crypto.randomBytes(32).toString('hex')`.
- Do not reuse the Supabase service-role key, JWT secret or email credentials.

The environment value itself is **server-only**. It must never have a
`NEXT_PUBLIC_` prefix.

### Ciphertext format expected in M1

Merchant secrets will use AES-256-GCM with:

- A random 12-byte IV per encryption.
- A 16-byte authentication tag.
- A key/version identifier persisted outside the plaintext.
- An encoded value shaped as:
  `v1:<base64url(iv)>:<base64url(tag)>:<base64url(ciphertext)>`
- Additional authenticated data binding the ciphertext to:
  `workshop_id | provider | mode | field_name`

That AAD prevents a ciphertext from being swapped between workshops, modes or
the merchant-key/passphrase fields.

### Rotation procedure

1. Generate a new key with a new version, e.g. `v2`.
2. Set `MERCHANT_CREDENTIALS_ENCRYPTION_KEY` to the new key.
3. Set `MERCHANT_CREDENTIALS_ENCRYPTION_KEY_PREVIOUS` to the old `v1` key.
4. Deploy the keyring-aware reader; it selects the key by ciphertext version.
5. Run a controlled, audited re-encryption job over all payment configurations.
6. Verify every record decrypts with the new key.
7. Remove the previous key from the environment only after verification.
8. Never delete or overwrite the old key before re-encryption is complete.

Production key changes require a staging rehearsal, database backup and an
explicit release-owner approval. The key must never be printed in logs, exposed
to a client component, placed in a URL, or included in a support export.

## 3. PayFast mode control

There is one source of truth for whether live payments are permitted in an
environment:

```text
PAYFAST_ALLOW_LIVE=false
```

Expected values:

| Environment | Value | Behaviour |
| --- | --- | --- |
| Local | `false` | Sandbox only; live configuration rejected. |
| Preview/staging | `false` | Sandbox only; no real money. |
| Production | `true` only at go-live | Either sandbox or live, controlled by the workshop's verified active mode. |

`PAYFAST_ALLOW_LIVE=true` does **not** make every workshop live. Each workshop
has separate sandbox and live configurations. The workshop's
`payfast_active_mode` selects which verified configuration is used. A checkout
must fail closed if the selected mode is not allowed by the environment, not
verified, disabled or incomplete.

Changing credentials or mode increments the configuration version and clears
the prior verification.

## 4. Canonical PayFast checkout URLs

### Verified routing behaviour

On 4 December 2026:

| URL requested | Observed result |
| --- | --- |
| `https://www.payfast.co.za/eng/process` | Final host: `www.payfast.co.za`; 0 redirects. |
| `https://payfast.co.za/eng/process` | 301 redirect to `https://www.payfast.co.za/eng/process`. |
| `https://sandbox.payfast.co.za/eng/process` | Final host: `sandbox.payfast.co.za`; 0 redirects. |

Use these exact application checkout URLs:

```text
Live:    https://www.payfast.co.za/eng/process
Sandbox: https://sandbox.payfast.co.za/eng/process
```

Do **not** use `https://payfast.co.za/eng/process` as the form action. It
301-redirects, and Chromium enforces `form-action` across redirects. A
redirected POST can also lose its submitted fields, breaking checkout.

## 5. Required CSP `form-action` origins

The current CSP in `next.config.ts` has `form-action 'self'`. M3 must update it
to:

```text
form-action 'self' https://www.payfast.co.za https://sandbox.payfast.co.za
```

Do not rely on a redirect from the non-`www` host. The non-`www` origin is not
required for the canonical checkout URLs above. If a future redirect or
different PayFast endpoint is introduced, it must be tested in Chromium before
adding another origin to CSP.

The customer POSTs directly to PayFast's hosted checkout. This is why
`merchant_id` and `merchant_key` are browser-visible PayFast checkout fields,
while the passphrase remains server-only. The browser must submit the ordered
`fields[]` returned by checkout; it must never calculate or expose the
passphrase or create its own signature.

## 6. Environment separation checks

Before enabling checkout:

- [ ] V2 preview is linked to the intended preview/staging deployment and not
      the live V1 production project.
- [ ] `PAYFAST_ALLOW_LIVE=false` in local, preview and staging.
- [ ] Production service-role and encryption keys are not in Vic's local
      environment.
- [ ] No real merchant credential or passphrase appears in `.env.example`,
      fixtures, tests, docs, logs or source control.
- [ ] Sandbox configuration and live configuration are stored and verified
      separately.
- [ ] A workshop's checkout cannot activate until its selected mode is allowed
      and verified.
- [ ] CSP includes exactly the tested canonical PayFast origins.
