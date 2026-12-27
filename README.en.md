# TOTP & Passkey Auth

[简体中文](README.md) · **English**

Add authenticator apps, passkeys and recovery codes to an existing account system. This repository includes two Node.js server modules, an [Agent Skill](totp-passkey-auth/SKILL.md), a [runtime guide](totp-passkey-auth/references/runtime.md) and tests using synthetic credentials.

| Import | Module responsibilities | Application responsibilities |
| --- | --- | --- |
| [`totp-passkey-auth/totp`](totp-passkey-auth/assets/totp.cjs) | Generate seeds and enrollment URIs, encrypt seeds, verify six-digit codes and generate account-bound recovery digests | Protect keys, store credentials, advance accepted steps atomically and limit attempts |
| [`totp-passkey-auth/passkey`](totp-passkey-auth/assets/passkey-adapter.mjs) | Use `@simplewebauthn/server` to generate WebAuthn options and verify registration responses and authentication assertions | Handle browser ceremonies, store and consume challenges, verify credential ownership, update counters and issue sessions |

## Install and try it

Use Node.js 22 or newer with npm in a server environment. Run the following command in the target application.

```sh
npm install github:matin-lauds/TOTP-Passkey-Auth
```

For a local copy, use `npm install /path/to/TOTP-Passkey-Auth`. To run the example directly in this repository, run `npm ci` at the root first. CommonJS callers can use `require('totp-passkey-auth/totp')`.

Save the following as `demo.mjs` and run `node demo.mjs`. The example uses an ephemeral seed and a fixed test clock to accept a step once, then generates passkey authentication options. It needs no database, browser or real credentials.

```js
import totp from 'totp-passkey-auth/totp'
import { createPasskeyAdapter } from 'totp-passkey-auth/passkey'

const nowMs = 1_800_000_000_000
const seed = totp.generateSeed()
const code = totp.hotp(seed, Math.floor(nowMs / 30_000))
const input = { seed, code, nowMs, window: 0 }
const first = totp.verifyTotp({ ...input, lastStep: -1 })
if (!first.valid) throw new Error('Unexpected test result')
const replay = totp.verifyTotp({ ...input, lastStep: first.step })
console.log(first.valid, first.step, replay.valid)

const passkeys = createPasskeyAdapter({
  rpID: 'example.test',
  rpName: 'Example App',
  origins: ['https://example.test']
})
const options = await passkeys.authenticationOptions()
console.log(options.rpId, options.userVerification, Boolean(options.challenge))
```

Expected output

```text
true 60000000 false
example.test required true
```

The first line shows a successful match followed by rejection of the same step. The second shows a challenge requiring user verification. A complete passkey login still needs a browser response and server verification. The example calls `hotp` only to produce test input. For real verification use the user’s six-digit string, the server clock and the stored `lastStep`.

## Authenticator apps

### Enrollment and verification

1. After recent authentication, call `generateSeed()` for a Base32-encoded random 20-byte seed. `otpAuthUri({ seed, issuer, account })` returns an enrollment URI. Render the QR code locally on the authorized enrollment page. Keep the URI away from external services.
2. Encrypt the pending seed with `encryptSeed(seed, key, context)`. Use a dedicated server-side 32-byte `Buffer` and a stable context identifying the account and credential. Bind pending enrollment to a session, purpose and expiry.
3. Call `decryptSeed(envelope, key, context)` with the same key and context. Stop if it returns `null`. Verify the first code using `verifyTotp({ seed, code, lastStep })`, then atomically activate the credential and persist the accepted step.
4. On subsequent attempts, grant privileges only if `valid` is `true` and a conditional database update changes exactly one row. Match the owner, enabled credential and an earlier `lastStep`. If a concurrent request wins the update, require a fresh code.

The helper uses HMAC-SHA1, six digits and 30-second steps. The default `window` of 1 includes adjacent steps. A value of 0 accepts only the current step. Use `lastStep: -1` before the first acceptance. Preserve leading zeros. The module also exports `encodeBase32`, `decodeBase32` and `hotp`. See the [TOTP guide](totp-passkey-auth/references/totp.md).

### Interpret the result

| Result | Response |
| --- | --- |
| `{ valid: true, step }` | The supplied state permits this step. Commit the conditional update before granting privileges. |
| `{ valid: false }` | Check format, clock skew, the allowed window and the previously accepted step. Rate-limit retries and return a generic failure. |
| Decryption returns `null` | Check the key version, credential context and envelope integrity. Keep keys, seeds and URIs out of logs. |
| WebAuthn verification throws | Deny the session. Generate a fresh challenge for a retry. |

## Passkeys

Set the relying party ID `rpID`, display name `rpName` and exact HTTPS `origins` in trusted server configuration. The example uses a test domain. Supply a domain for the RP ID and include the scheme and any required port in each origin. The adapter permits HTTP only for local development on `localhost`.

| Stage | Method | State to store or verify |
| --- | --- | --- |
| Begin registration | `registrationOptions({ userHandle, userName, displayName })` | Supply a stable 1–64 byte `Uint8Array` as `userHandle`. Bind the challenge to account, session, purpose and expiry. |
| Verify registration | `verifyRegistration(response, expectedChallenge)` | Atomically claim the unused server challenge. Persist the ID, public key and counter from `registrationInfo.credential` against the verified owner. |
| Begin sign-in | `authenticationOptions(allowCredentials)` | Omit the argument for discoverable sign-in. For account-bound sign-in, pass descriptors for that account’s enabled credentials only. |
| Verify sign-in | `verifyAuthentication(response, expectedChallenge, credential)` | Look up the enabled credential by ID, verify ownership and consume the challenge. Persist `authenticationInfo.newCounter` and related metadata on success. |

All four methods are asynchronous. Registration requires a discoverable credential. Both ceremonies require user verification. The browser handles authenticator interaction. The server receives a credential response without private keys or biometric data. Grant session privileges only after persistence succeeds and any additional factors are satisfied. See the [WebAuthn guide](totp-passkey-auth/references/passkeys.md).

## Recovery and credential lifecycle

- `generateRecoveryCodes()` defaults to eight codes of 16 random characters each, displayed in groups. Show them to the verified owner once at issuance.
- Use a separate key with `hashRecoveryCode(owner, raw, key)` and store the account-bound digest. Invalid formats return `null`. Match by owner and atomically mark a code used.
- Limit a short-lived recovery session to the necessary recovery actions. After successful replacement, invalidate old credentials, recovery codes and related session proofs. Notify the owner. Preserve a working factor if replacement fails.
- Enforce access controls, rate limits and sensitive-action checks on the server. Keep real keys out of source control and raw codes, seeds and recovery material out of logs.

See [credential storage, recovery and session gates](totp-passkey-auth/references/lifecycle.md).

## Use with a coding agent

From the target project root, use **one** of the following commands to install the [Agent Skill](totp-passkey-auth/SKILL.md). If you already have a clone, skip the clone command and adjust the source path.

**Bash**

```bash
git clone https://github.com/matin-lauds/TOTP-Passkey-Auth.git
mkdir -p .agents/skills
cp -R TOTP-Passkey-Auth/totp-passkey-auth .agents/skills/
```

**PowerShell**

```powershell
git clone https://github.com/matin-lauds/TOTP-Passkey-Auth.git
New-Item -ItemType Directory -Force .agents/skills | Out-Null
Copy-Item -Recurse TOTP-Passkey-Auth/totp-passkey-auth .agents/skills/
```

The installed path should be `.agents/skills/totp-passkey-auth/SKILL.md`. For all projects, copy the same inner directory to `~/.agents/skills/`. Other compatible agents can import that directory. In Codex, try the following request.

> $totp-passkey-auth Review authenticator and passkey enrollment using our existing accounts and sessions. Add tests for concurrent replay, expired challenges, revoked credentials and failed recovery.

## Run the tests

From the repository root, run the following commands.

```sh
npm ci
npm test
```

The [TOTP tests](totp-passkey-auth/assets/totp.test.cjs) and [passkey tests](totp-passkey-auth/assets/passkey-adapter.test.mjs) include five cases covering RFC-derived values, replay rejection, encryption context and tampering, account-bound recovery digests, synthetic ES256 registration and assertions, and invalid challenges, origins, signatures and RP settings. Follow the [verification checklist](totp-passkey-auth/references/verification.md) for real browsers, authenticators, database races and session enforcement.

## Standards and dependencies

- [RFC 4226 · HOTP](https://datatracker.ietf.org/doc/html/rfc4226)
- [RFC 6238 · TOTP](https://datatracker.ietf.org/doc/html/rfc6238)
- [W3C Web Authentication](https://www.w3.org/TR/webauthn-3/)
- [SimpleWebAuthn Server](https://simplewebauthn.dev/docs/packages/server)

## License

[MIT](LICENSE). Third-party dependencies retain their respective licenses.
