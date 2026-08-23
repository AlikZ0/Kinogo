import { hash, verify } from '@node-rs/argon2'

/**
 * Argon2id parameters. Deliberately above the OWASP minimum
 * (19 MiB memory / t=2) while staying fast enough for a login endpoint.
 */
const OPTIONS = {
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
} as const

export async function hashPassword(plain: string): Promise<string> {
  return hash(plain, OPTIONS)
}

export async function verifyPassword(digest: string, plain: string): Promise<boolean> {
  try {
    return await verify(digest, plain, OPTIONS)
  } catch {
    // Malformed hash — treat as a failed login rather than a 500.
    return false
  }
}
