import { randomBytes, scryptSync } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

let configuredCache: { secret: string; key: Buffer } | undefined;

/** All public server instances must use the same configured key. */
export function getSessionEncryptionKey(options: {
  configuredSecret?: string;
  localSecretPath?: string;
}): Buffer {
  const secret = options.configuredSecret?.trim();
  if (secret) {
    if (secret.length < 32) {
      throw new Error('CPER_SESSION_SECRET 至少需要 32 個字元。');
    }
    if (configuredCache?.secret !== secret) {
      configuredCache = { secret, key: scryptSync(secret, 'cper-uva-vault-v1', 32) };
    }
    return configuredCache.key;
  }

  const file = options.localSecretPath;
  if (!file) {
    throw new Error('UVa 直連尚未完成設定，請由網站管理者設定固定的 CPER_SESSION_SECRET。');
  }

  mkdirSync(dirname(file), { recursive: true });
  try {
    writeFileSync(file, randomBytes(32).toString('hex'), { mode: 0o600, flag: 'wx' });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
  }
  const hex = readFileSync(file, 'utf8').trim();
  if (!/^[a-f0-9]{64}$/i.test(hex)) {
    throw new Error('本機 UVa 工作階段金鑰格式錯誤，請檢查 data/local/.session_secret。');
  }
  return Buffer.from(hex, 'hex');
}
