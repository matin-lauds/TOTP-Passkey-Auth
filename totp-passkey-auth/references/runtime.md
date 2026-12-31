# Direct application integration

Use the JavaScript examples on Node.js 22+ servers. Each application supplies its own accounts, sessions, secure storage and secret keys. The package imports below assume the repository is installed as a Node.js dependency. Installing only the skill leaves these imports unresolved. In that case copy the desired helper into the server project and import it by relative path. [totp.cjs](../assets/totp.cjs) uses Node built-ins. [passkey-adapter.mjs](../assets/passkey-adapter.mjs) requires `@simplewebauthn/server` (tested with 14.2.1) installed in the server project.

```js
// CommonJS, server only
const { generateSeed, otpAuthUri, encryptSeed, decryptSeed, verifyTotp } =
  require('totp-passkey-auth/totp');
```

Generate the seed and QR URI only in authorized enrollment; pass your own dedicated 32-byte encryption key and credential context into encryptSeed/decryptSeed. Verify the input with the decrypted seed. Commit the accepted step atomically before issuing a proof or session. The code cannot verify a login without the target application's stored seed and state.

```js
// ESM, server only
import {createPasskeyAdapter} from 'totp-passkey-auth/passkey';
const passkeys = createPasskeyAdapter({
  rpID: 'example.test', rpName: 'Example', origins: ['https://example.test']
});
```

Use `registrationOptions` and `authenticationOptions` to generate ceremonies. Store expected challenges in your own database, then call verification methods with a server-claimed one-use challenge. Bind results to the target account and persist credentials and counters in your own transaction. Use the target app's normal browser WebAuthn API or maintained browser helper. The private key stays on the user's authenticator.

See the corresponding skill reference for complete request sequencing and session gates. This package neither accesses another project's database nor contains any production credentials or endpoint. It is not a drop-in session server.
