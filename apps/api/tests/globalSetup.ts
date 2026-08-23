import { execSync } from 'node:child_process'

/**
 * Test database bootstrap.
 *
 * Tests run against a dedicated Postgres *schema* (`streambox_test`) inside the
 * same database as development. Using a schema instead of a separate database
 * keeps setup portable — no `createdb` privileges required — while still giving
 * the suite its own isolated tables.
 */
export default function setup() {
  const url = testDatabaseUrl()
  process.env.DATABASE_URL = url

  execSync('pnpm exec prisma migrate deploy', {
    stdio: 'inherit',
    env: { ...process.env, DATABASE_URL: url },
  })
}

export function testDatabaseUrl(): string {
  const base =
    process.env.TEST_DATABASE_URL ??
    process.env.DATABASE_URL ??
    'postgresql://streambox:streambox@localhost:5432/streambox'
  const url = new URL(base)
  url.searchParams.set('schema', 'streambox_test')
  return url.toString()
}
