---
name: totp-passkey-auth
description: Implement or review authenticator-app TOTP, WebAuthn passkeys, recovery codes and server-side MFA in web apps. Use for enrollment, sign-in, factor replacement and account recovery.
license: Noncommercial use only. See LICENSE for terms and commercial permissions.
---

# TOTP & Passkey Auth

Identify the requested ceremony, the target app's identity provider, session middleware and credential store. Reuse its existing authentication stack. Paths below are relative to this file. The Node.js examples are optional and can be tested independently of the target app.

## Choose the flow

- Authenticator apps (Google Authenticator, Microsoft Authenticator, etc.): read [TOTP](references/totp.md). The portable Node.js helper in [assets/totp.cjs](assets/totp.cjs) implements Base32 seeds, standard 6-digit SHA-1 TOTP, time-window verification, authenticated encryption and one-time recovery-code hashing. Use the application's existing reviewed OTP library if it has one.
- Passkeys: read [WebAuthn](references/passkeys.md). Prefer a maintained standards-compliant browser/server library. Do not implement a bespoke CBOR/COSE parser when a maintained standards-compliant library is available. [assets/passkey-adapter.mjs](assets/passkey-adapter.mjs) illustrates a portable server adapter.
- Both methods, account recovery or disabling/replacing credentials: read [lifecycle](references/lifecycle.md). First-factor success must not bypass any required second-factor gate.
- Implementation and acceptance: read [verification checklist](references/verification.md). Run tests in an isolated development environment with synthetic identities and generated credentials.

## When designing account settings

Open the [offline status preview](assets/preview.html) for visual guidance. Use the app's existing components where available. The reference uses a pale gray canvas, a white navigation rail and paired, rounded factor rows below the account summary. Set a 30px serif title, 15px labels and quieter 13px supporting text. Prefer Times New Roman with the bundled [Tinos fallback](assets/fonts/tinos.css). Stack rows on narrow screens. Keep status visible in words and derive it from verified server state. The sample contains no enrollment actions or credentials.

## Integration invariants

1. Enforce required factors on every protected API. For credential changes, identify the owner from the verified session and require fresh authorization. For discoverable sign-in, resolve the account from the verified credential binding and check the user handle.
2. Keep TOTP seeds encrypted, expected challenges and recovery digests server-side, and passkey private keys on authenticators. Never log raw codes, seeds, credential challenges, tokens or unfiltered library errors.
3. Apply a short expiry, purpose and actor binding, and atomic single-use consumption to challenges and recovery codes. For TOTP, atomically advance the stored accepted time step before granting access. Use transactions for credential replacement and recovery-code rotation.
4. Implement rate limits, safe generic errors, revocation/session invalidation, and audit events. Preserve existing stronger security policies and test concurrency, replay, and authorization failures.
5. Do not silently deploy, modify real credentials, or enable a new factor for existing users. Stage migration and test recovery first.

Use the [runtime integration guide](references/runtime.md) for direct helper imports. Report which checks the application enforces, which tests ran and which browser, database or recovery scenarios remain unverified.

For UI work, compare the rendered result with the [visual reference](references/preview.png). Keep the [font files and notices](assets/fonts/) together if reusing the sample styles.
