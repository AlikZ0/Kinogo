#!/usr/bin/env node
/**
 * Housekeeping job. Safe to run repeatedly; intended for a daily cron.
 *
 *   node scripts/maintenance.mjs
 *
 * 1. Prunes expired and long-revoked tokens.
 * 2. Expires subscriptions whose paid period has ended.
 *
 * Both jobs are also handled opportunistically at request time, so a missed run
 * degrades tidiness rather than correctness.
 */
import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient()
const now = new Date()
const revokedCutoff = new Date(now.getTime() - 7 * 86_400_000)

async function pruneTokens() {
  const [refresh, resets, verifications] = await prisma.$transaction([
    prisma.refreshToken.deleteMany({
      where: { OR: [{ expiresAt: { lt: now } }, { revokedAt: { lt: revokedCutoff } }] },
    }),
    prisma.passwordResetToken.deleteMany({ where: { expiresAt: { lt: now } } }),
    prisma.emailVerificationToken.deleteMany({ where: { expiresAt: { lt: now } } }),
  ])
  console.log(
    `[maintenance] pruned tokens: ${refresh.count} refresh, ${resets.count} reset, ${verifications.count} verification`,
  )
}

async function expireSubscriptions() {
  const due = await prisma.subscription.findMany({
    where: { status: 'ACTIVE', expiresAt: { lt: now } },
    select: { id: true, userId: true },
  })

  for (const subscription of due) {
    await prisma.$transaction([
      prisma.subscription.update({ where: { id: subscription.id }, data: { status: 'EXPIRED' } }),
      prisma.user.update({ where: { id: subscription.userId }, data: { plan: 'FREE' } }),
    ])
  }
  console.log(`[maintenance] expired subscriptions: ${due.length}`)
}

try {
  await pruneTokens()
  await expireSubscriptions()
} catch (error) {
  console.error('[maintenance] failed:', error)
  process.exitCode = 1
} finally {
  await prisma.$disconnect()
}
