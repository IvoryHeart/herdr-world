/**
 * Public keys with no private half, for tests: each is shaped as OpenSSH
 * writes one and made of one repeated byte.
 */
const publicKey = (type: string, fill: number): string => {
  const part = (bytes: Buffer) => {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(bytes.length);
    return Buffer.concat([length, bytes]);
  };
  const blob = Buffer.concat([
    part(Buffer.from(type)),
    part(Buffer.alloc(32, fill)),
  ]);
  return `${type} ${blob.toString("base64")}`;
};

export const LOGIN_KEY = publicKey("ssh-ed25519", 1);
export const OTHER_LOGIN_KEY = publicKey("ssh-ed25519", 2);
export const HOST_KEY = publicKey("ssh-ed25519", 3);
export const OTHER_HOST_KEY = publicKey("ssh-ed25519", 4);
