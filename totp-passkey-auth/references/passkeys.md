# WebAuthn passkeys

This design supports discoverable credentials (resident keys), required user verification (PIN/biometric on the authenticator), separate registration and login ceremonies, credential enable/disable/revocation, and a recovery reset flow. The browser never sends the private key or biometrics. For portability use a maintained WebAuthn implementation; verify its installed version's method signatures.

## Configuration

Define RP ID, RP display name and an explicit exact HTTPS origin allowlist in trusted server configuration. An RP ID may be a registrable parent domain for approved sibling apps; the allowed origins must still be individually enumerated. Keep privileged admin credentials scoped separately. Do not accept an arbitrary Host or Origin as configuration. localhost is acceptable only for local development as supported by the browser.

## Registration

1. Verify the initiating user/session and a recent strong step-up. If using email-based enrollment verification, consume a short-lived code bound to the user, session and registration purpose; do not use email alone to silently remove a stronger existing factor.
2. Generate 32 random challenge bytes. Persist challenge ID, expected challenge, purpose, verified account, session binding, RP context, expiration (e.g. 5 minutes), and unconsumed status. Request a discoverable credential, userVerification=required, attestation=none unless policy requires verified attestation. Use a stable opaque user handle, not an editable email address.
3. Browser calls `navigator.credentials.create({publicKey: options})` after decoding binary fields. Send the resulting credential JSON, not a boolean.
4. On the server atomically claim the matching unexpired challenge. Validate WebAuthn type, challenge, exact origin, cross-origin policy, RP ID hash, user presence (UP), user verification (UV), credential ID, credential public key/algorithm, and relevant extensions/backup flags according to the library and spec. Accept only supported algorithms (the supplied adapter requests ES256 / RS256 / Ed25519; verify runtime support).
5. Store the globally unique credential ID, account binding, public key, algorithm/counter as required by the library, transports, backup state if available, and enabled/revoked status. Use a transaction to replace old keys and rotate recovery codes only after successful verification. Never expose private keys.

## Authentication

1. Generate and store a short-lived single-use challenge with purpose login and trusted RP context. Call `authenticationOptions()` for discoverable login. For account-bound login, supply a nonempty list of enabled credential descriptors for the account and bind that list to the challenge. If none are available, stop this flow. WebAuthn treats an empty list as unrestricted, so the adapter rejects it.
2. Browser calls `navigator.credentials.get({publicKey: options})`; return credential JSON including authenticatorData, clientDataJSON, signature and userHandle when provided.
3. Atomically claim the challenge and fetch the active credential by ID. Reject revoked or disabled credentials. In account-bound login, verify membership in the original allowlist, ownership by the expected account and any returned user handle. Discoverable login requires a user handle matching the credential owner. These account checks belong to the application. The adapter and library verify ceremony type, origin, challenge, RP ID hash, UP/UV flags and the assertion signature.
4. Treat nonzero signature-counter regression as a risk signal according to policy; counters of zero are legitimate for some authenticators including synced passkeys. Update counter with concurrency-aware persistence. Account identity comes from the validated credential binding.
5. Create the normal first-factor session only after successful verification. If the app requires TOTP after passkey login, route through that second-factor gate; don't issue a full-session proof prematurely.

## Portable adapter

[assets/passkey-adapter.mjs](../assets/passkey-adapter.mjs) demonstrates registration and assertion verification via SimpleWebAuthn with configuration injected. It assumes an external, authenticated challenge lifecycle, persistence, session issuance, recovery and rate limiter. Store COSE key bytes returned by the library (do not confuse these bytes with DER/SPKI). Test the installed library and real platform authenticators in development; use the target application's existing integration where available.

The adapter accepts only same-origin ceremonies, checks the registered ID against the credential returned by the authenticator and keeps verifier errors generic. The expected challenge must be a server-stored string. Never log raw responses or library errors. See [WebAuthn registration](https://www.w3.org/TR/webauthn-3/#sctn-registering-a-new-credential), [assertion verification](https://www.w3.org/TR/webauthn-3/#sctn-verifying-assertion) and [SimpleWebAuthn Server](https://simplewebauthn.dev/docs/packages/server).
