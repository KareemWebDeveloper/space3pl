import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';

const options = { N: 16384, r: 8, p: 5, maxmem: 64 * 1024 * 1024 };
const prefix = 'scrypt$16384$8$5';

function deriveHash(password: string, salt: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, 64, options, (error, hash) => {
      if (error) reject(error);
      else resolve(hash);
    });
  });
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16).toString('hex');
  const hash = await deriveHash(password, salt);
  return `${prefix}$${salt}$${hash.toString('hex')}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split('$');
  const [algorithm, n, r, p, salt, hex] = parts;
  if (parts.length !== 6 || `${algorithm}$${n}$${r}$${p}` !== prefix || !salt || !/^[a-f0-9]{32}$/.test(salt) || !hex || !/^[a-f0-9]{128}$/.test(hex)) {
    throw new Error('Invalid stored password hash');
  }
  const hash = await deriveHash(password, salt);
  return timingSafeEqual(hash, Buffer.from(hex, 'hex'));
}
