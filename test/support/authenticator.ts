import { createHash, generateKeyPairSync, randomBytes, sign } from 'node:crypto';
import { isoCBOR } from '@simplewebauthn/server/helpers';

const sha256 = (data: string | Buffer) => createHash('sha256').update(data).digest();
const url = (data: Uint8Array) => Buffer.from(data).toString('base64url');

export interface Signing {
  host: string;
  origin: string;
  challenge: string;
  /** False when the person's fingerprint, face or PIN wasn't checked. */
  verified?: boolean;
}

/** A pretend security key for tests. It signs whatever it is told to, including lies. */
export class Authenticator {
  readonly id = randomBytes(16);
  readonly #keys = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  #count = 0;

  register({ host, origin, challenge, verified = true }: Signing) {
    const { x = '', y = '' } = this.#keys.publicKey.export({ format: 'jwk' });
    const publicKey = isoCBOR.encode(
      new Map<number, number | Uint8Array>([
        [1, 2],
        [3, -7],
        [-1, 1],
        [-2, new Uint8Array(Buffer.from(x, 'base64url'))],
        [-3, new Uint8Array(Buffer.from(y, 'base64url'))],
      ]),
    );
    const length = Buffer.alloc(2);
    length.writeUInt16BE(this.id.length);
    const key = Buffer.concat([Buffer.alloc(16), length, this.id, publicKey]);
    const authData = Buffer.concat([this.#facts(host, verified ? 0x45 : 0x41), key]);
    const attestation = isoCBOR.encode(
      new Map<string, string | Uint8Array | Map<string, string>>([
        ['fmt', 'none'],
        ['attStmt', new Map<string, string>()],
        ['authData', new Uint8Array(authData)],
      ]),
    );
    const clientDataJSON = this.#client('webauthn.create', challenge, origin);
    return this.#answer({
      clientDataJSON: url(clientDataJSON),
      attestationObject: url(attestation),
    });
  }

  answer({ host, origin, challenge, verified = true }: Signing) {
    const authenticatorData = this.#facts(host, verified ? 0x05 : 0x01);
    const clientDataJSON = this.#client('webauthn.get', challenge, origin);
    const signed = Buffer.concat([authenticatorData, sha256(clientDataJSON)]);
    return this.#answer({
      clientDataJSON: url(clientDataJSON),
      authenticatorData: url(authenticatorData),
      signature: url(sign('sha256', signed, this.#keys.privateKey)),
    });
  }

  #facts(host: string, flags: number): Buffer {
    const count = Buffer.alloc(4);
    count.writeUInt32BE(this.#count++);
    return Buffer.concat([sha256(host), Buffer.from([flags]), count]);
  }

  #client(type: string, challenge: string, origin: string): Buffer {
    return Buffer.from(JSON.stringify({ type, challenge, origin, crossOrigin: false }));
  }

  #answer<T>(response: T) {
    const id = url(this.id);
    return { id, rawId: id, type: 'public-key' as const, clientExtensionResults: {}, response };
  }
}
