// Portable verification adapter. The caller must enforce the session/challenge
// lifecycle, transaction, rate limit and user/credential bindings in the skill.
import {
  generateRegistrationOptions, verifyRegistrationResponse,
  generateAuthenticationOptions, verifyAuthenticationResponse
} from '@simplewebauthn/server';
import {decodeClientDataJSON} from '@simplewebauthn/server/helpers';

const supportedAlgorithmIDs = [-7, -257, -8];

// This adapter supports only same-origin ceremonies, even on clients that
// report crossOrigin without a topOrigin. Library errors can contain challenges.
async function verifyCeremony(verify, options, infoKey) {
  try {
    const {response, expectedChallenge} = options;
    if (typeof expectedChallenge !== 'string' || !expectedChallenge) throw Error();
    const client = decodeClientDataJSON(response.response.clientDataJSON);
    if ((client.crossOrigin !== undefined && client.crossOrigin !== false) ||
        client.topOrigin !== undefined) throw Error();
    const result = await verify(options);
    if (!result.verified || !result[infoKey]) throw Error();
    return result[infoKey];
  } catch {
    throw Error('Passkey verification rejected');
  }
}

export function createPasskeyAdapter(config) {
  const {rpID, rpName, origins} = config;
  if (typeof rpID !== 'string' || !rpID || typeof rpName !== 'string' || !rpName.trim() ||
      !Array.isArray(origins) || !origins.length) throw Error('Explicit RP configuration is required');
  const expectedOrigin = [...origins];
  for (const origin of expectedOrigin) {
    const url = new URL(origin);
    const local = url.protocol === 'http:' && url.hostname === 'localhost';
    if (url.origin !== origin || (url.protocol !== 'https:' && !local) ||
        !(url.hostname === rpID || url.hostname.endsWith('.' + rpID))) throw Error('Origin/RP mismatch');
  }
  const policy = {expectedOrigin, expectedRPID: rpID, requireUserVerification: true};
  return {
    async registrationOptions({userHandle, userName, displayName}) {
      if (!(userHandle instanceof Uint8Array) || userHandle.length < 1 || userHandle.length > 64)
        throw Error('Stable binary user handle required');
      return generateRegistrationOptions({
        rpName, rpID, userID: userHandle, userName, userDisplayName: displayName,
        attestationType: 'none', supportedAlgorithmIDs,
        authenticatorSelection: {residentKey: 'required', userVerification: 'required'}
      });
    },
    async verifyRegistration(response, expectedChallenge) {
      const info = await verifyCeremony(verifyRegistrationResponse, {
        ...policy, response, expectedChallenge, supportedAlgorithmIDs
      }, 'registrationInfo');
      if (info.credential.id !== response.id) throw Error('Mismatched credential ID');
      return info;
    },
    async authenticationOptions(allowCredentials) {
      // An empty WebAuthn allowlist would silently request discoverable login.
      if (allowCredentials !== undefined &&
          (!Array.isArray(allowCredentials) || !allowCredentials.length))
        throw Error('Account-bound sign-in requires an enabled credential');
      return generateAuthenticationOptions({rpID, userVerification: 'required', allowCredentials});
    },
    async verifyAuthentication(response, expectedChallenge, credential) {
      if (!credential?.id || response?.id !== credential.id) throw Error('Missing or mismatched credential');
      return verifyCeremony(verifyAuthenticationResponse, {
        ...policy, response, expectedChallenge, credential
      }, 'authenticationInfo');
    }
  };
}
