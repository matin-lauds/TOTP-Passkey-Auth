# Verification checklist

Run isolated development/synthetic tests. Do not use real accounts or secrets. A Skill cannot guarantee security; review integration and current dependency versions before production release.

## TOTP
- RFC 6238 known input/expected output, leading zero, invalid digits, expired/too-far windows.
- Valid code once; same and older steps rejected. Simultaneous valid submissions must produce one successful compare-and-set.
- Fresh seed and fresh IV; correct encryption context decrypts; altered ciphertext/tag/context and wrong key fail closed.
- Registration expiry, wrong user/session, wrong-purpose email code, repeat enrollment confirmation; active credential survives failed replacement.
- Rate limiter works under actual failures and concurrency; no bypass on store unavailable.

## Passkey
- Registration and assertion on real browser+authenticator or virtual synthetic authenticator, including ES256 and any other enabled algorithms.
- Wrong challenge, origin, RP ID, user handle, credential ID, clientData type, missing UV/UP, tampered signature, disabled/revoked keys each fail.
- Expired/purpose-mismatched/replayed challenge and two concurrent submissions cannot issue two proofs.
- Counters: zero accepted where the authenticator reports zero; positive regressions follow configured risk policy; updates cannot lose races.
- Login does not pass required TOTP gate prematurely. Admin and user RP/origin settings are tested separately.
- Access via every protected API tested, not only UI. Account A cannot mutate account B's credentials.

## Recovery
- One-time recovery codes consumed atomically; expiry, incorrect account and rate limit cases; failed reset doesn't remove the only working authenticator.
- Recovery scope cannot access protected data until required reset/proof completed. Old codes revoked after rotation, and previous session proofs rejected according to policy.
- No seeds, full recovery codes, keys or sensitive tokens appear in logs, analytics, frontend storage, API lists or error messages.

## Included reference tests
Use Node.js 22 or newer. In a repository checkout run `npm ci` and `npm test` from the root. For a skill-only installation, run `node --test assets/totp.test.cjs` from the directory containing this skill's SKILL.md. To test passkeys independently, copy both `assets/passkey-adapter*.mjs` files into an isolated test project, install `@simplewebauthn/server@14.2.1` there and run `node --test passkey-adapter.test.mjs`.

Synthetic ES256 checks include registration, signed assertions, account-bound and discoverable options, invalid challenges, embedded contexts, unexpected origins, mismatched IDs, counters and tampered signatures. Test database concurrency and real browsers separately.
