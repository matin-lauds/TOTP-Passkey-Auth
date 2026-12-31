# TOTP & Passkey Auth

Use this Agent Skill to add authenticator apps, passkeys or recovery codes to an existing sign-in flow. It helps an agent trace each challenge from enrollment to session issuance and identify which checks belong in your database.

[Skill instructions](totp-passkey-auth/SKILL.md) · [Visual reference](#visual-reference) · [Noncommercial license](#license)

## Install the skill

From the target project, use the [Skills CLI](https://github.com/vercel-labs/skills) with Node.js 22.20 or newer. Choose your agent when prompted.

```sh
npx skills add matin-lauds/TOTP-Passkey-Auth --skill totp-passkey-auth
```

For a specific agent, append `-a codex` or `-a claude-code`. To install manually, copy the whole [`totp-passkey-auth/`](totp-passkey-auth/) folder. Check for `.agents/skills/totp-passkey-auth/SKILL.md` in Codex or `.claude/skills/totp-passkey-auth/SKILL.md` in Claude Code. Other [compatible agents](https://github.com/vercel-labs/skills/blob/main/docs/agents.md) may use a different directory.

The optional Node.js package below is separate from the skill installation. If your assistant can read local files but has no skill installer, ask it to read [SKILL.md](totp-passkey-auth/SKILL.md) and follow the linked references for your task.

## Try it

In Codex, try the following prompt. In Claude Code, start it with `/totp-passkey-auth` instead.

> $totp-passkey-auth Review our passkey sign-in and TOTP fallback. Show where a challenge is consumed, then add a test for two requests using the same code.

Look for a map of the challenge and session checks, a replay test and a list of any steps that still need a browser or database.

## Visual reference

![Account settings showing authenticator status, one passkey and the number of unused recovery codes](totp-passkey-auth/references/preview.png)

Open [`totp-passkey-auth/assets/preview.html`](totp-passkey-auth/assets/preview.html) from a local checkout. The read-only view shows factor status and recovery-code counts. No credentials are created.

### Typography

The preview uses 15px body, 31px page title, 16px section titles and 13px supporting labels. The font stack is `"Times New Roman", "Skill Tinos", "Noto Serif SC", "Source Han Serif SC", "Songti SC", serif`.

The [local stylesheet](totp-passkey-auth/assets/fonts/tinos.css) maps the bundled Latin Tinos Regular to 400 and Bold to 600–700. Keep the `fonts/` directory intact. Other families use the fonts available on the device.

## Reference implementation

| Import | Module responsibilities | Application responsibilities |
| --- | --- | --- |
| [`totp-passkey-auth/totp`](totp-passkey-auth/assets/totp.cjs) | Generate seeds and enrollment URIs, encrypt seeds, verify six-digit codes and generate account-bound recovery digests | Protect keys, store credentials, advance accepted steps atomically and limit attempts |
| [`totp-passkey-auth/passkey`](totp-passkey-auth/assets/passkey-adapter.mjs) | Use `@simplewebauthn/server` to generate WebAuthn options and verify registration responses and authentication assertions | Handle browser ceremonies, store and consume challenges, verify credential ownership, update counters and issue sessions |

## Run the server modules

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
| Begin sign-in | `authenticationOptions(allowCredentials)` | Omit the argument for discoverable sign-in. For account-bound sign-in, pass a nonempty array of enabled descriptors. If none exist, offer another approved method. The adapter rejects an empty list. |
| Verify sign-in | `verifyAuthentication(response, expectedChallenge, credential)` | Look up the enabled credential by ID, check ownership and the user handle, then consume the challenge. Persist `authenticationInfo.newCounter` and related metadata on success. |

This adapter accepts same-origin ceremonies only. It rejects cross-origin client data and mismatched credential IDs. All four methods are asynchronous. Registration requires a discoverable credential. Both ceremonies require user verification. The browser handles authenticator interaction. The server receives a credential response without private keys or biometric data. Grant session privileges only after persistence succeeds and any additional factors are satisfied. See the [WebAuthn guide](totp-passkey-auth/references/passkeys.md).

## Recovery and credential lifecycle

- `generateRecoveryCodes()` defaults to eight codes of 16 random characters each, displayed in groups. Show them to the verified owner once at issuance.
- Use a separate key with `hashRecoveryCode(owner, raw, key)` and store the account-bound digest. Invalid formats return `null`. Match by owner and atomically mark a code used.
- Limit a short-lived recovery session to the necessary recovery actions. After successful replacement, invalidate old credentials, recovery codes and related session proofs. Notify the owner. Preserve a working factor if replacement fails.
- Enforce access controls, rate limits and sensitive-action checks on the server. Keep real keys out of source control and raw codes, seeds and recovery material out of logs.

See [credential storage, recovery and session gates](totp-passkey-auth/references/lifecycle.md).

## Run the tests

For a skill-only copy, see [standalone tests](totp-passkey-auth/references/verification.md#included-reference-tests). The TOTP helper uses Node built-ins. The passkey adapter needs `@simplewebauthn/server@14.2.1`. In a checkout, use the repository root.

```sh
npm ci
npm test
```

The [TOTP tests](totp-passkey-auth/assets/totp.test.cjs) and [passkey tests](totp-passkey-auth/assets/passkey-adapter.test.mjs) cover RFC-derived values, replay rejection, encryption context and tampering, account-bound recovery digests, synthetic ES256 registration and assertions, and invalid challenges, origins, signatures and RP settings. Follow the [verification checklist](totp-passkey-auth/references/verification.md) for real browsers, authenticators, database races and session enforcement.

## Standards and dependencies

- [RFC 4226 · HOTP](https://datatracker.ietf.org/doc/html/rfc4226)
- [RFC 6238 · TOTP](https://datatracker.ietf.org/doc/html/rfc6238)
- [W3C Web Authentication](https://www.w3.org/TR/webauthn-3/)
- [SimpleWebAuthn Server](https://simplewebauthn.dev/docs/packages/server)

## GitHub Packages

For projects that use npm, [configure GitHub Packages authentication](https://docs.github.com/en/packages/working-with-a-github-packages-registry/working-with-the-npm-registry#authenticating-to-github-packages) with `read:packages`. Add this scope to your project’s `.npmrc` and keep credentials in your user configuration.

~~~ini
@matin-lauds:registry=https://npm.pkg.github.com
~~~

~~~sh
npm install @matin-lauds/totp-passkey-auth
~~~

For this installation, replace `totp-passkey-auth` in the module imports with `@matin-lauds/totp-passkey-auth`. Keep any subpath such as `/totp` unchanged. To install the skill manually, copy `node_modules/@matin-lauds/totp-passkey-auth/totp-passkey-auth/` into your agent’s skills directory. You can also [download a release ZIP](https://github.com/matin-lauds/TOTP-Passkey-Auth/releases) without registry credentials.

## License

[Noncommercial License 1.0](LICENSE) · Copyright © 2026 Amireux ([@matin-lauds](https://github.com/matin-lauds)).

You may install, use, adapt and share this version for noncommercial purposes under the license. **Commercial use requires prior written permission.** Contact [@matin-lauds](https://github.com/matin-lauds) with the intended use, distribution and duration. Earlier versions retain their original terms.

The bundled [Tinos](https://fontsource.org/fonts/tinos) files from `@fontsource/tinos` 6.0.2 retain their separate [SIL Open Font License 1.1](totp-passkey-auth/assets/fonts/OFL.txt).
