import type { PrismaClient, User } from '@prisma/client'
import type { Env } from '@streambox/config/env'
import type { UserDto } from '@streambox/types'
import type { LoginInput, RegisterInput } from '@streambox/validation'
import { pseudonymise, randomToken, sha256 } from '../lib/crypto.js'
import { parseDurationMs } from '../lib/duration.js'
import { hashPassword, verifyPassword } from '../lib/password.js'
import { badRequest, conflict, forbidden, unauthorized } from '../lib/errors.js'
import type { MailProvider } from '../providers/mail/index.js'
import type { AuditService } from './AuditService.js'

export interface RequestMeta {
  ip?: string | null
  userAgent?: string | null
}

export interface SessionResult {
  user: User
  refreshToken: string
  refreshExpiresAt: Date
}

const RESET_TTL_MS = 60 * 60 * 1000
const VERIFY_TTL_MS = 24 * 60 * 60 * 1000

/**
 * Accounts, passwords and refresh-token lifecycle.
 *
 * Security properties enforced here:
 *  - passwords are Argon2id hashes, never reversible;
 *  - refresh tokens are opaque random strings, stored only as SHA-256 hashes;
 *  - rotation is mandatory, and replaying a rotated token revokes the whole
 *    token family (theft detection);
 *  - login and password-reset responses do not reveal whether an email exists.
 */
export class AuthService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly mail: MailProvider,
    private readonly env: Env,
    private readonly audit: AuditService,
  ) {}

  /* --------------------------------------------------------------- accounts */

  async register(input: RegisterInput, meta: RequestMeta): Promise<SessionResult> {
    const existing = await this.prisma.user.findUnique({ where: { email: input.email } })
    if (existing) throw conflict('An account with this email already exists', 'EMAIL_TAKEN')

    const user = await this.prisma.user.create({
      data: {
        email: input.email,
        passwordHash: await hashPassword(input.password),
        displayName: input.displayName ?? null,
        termsAcceptedAt: new Date(),
        plan: 'FREE',
      },
    })

    this.audit.record({
      actorId: user.id,
      action: 'auth.register',
      entity: 'User',
      entityId: user.id,
      ipHash: pseudonymise(meta.ip, this.env.ANALYTICS_SALT),
    })

    await this.sendVerificationEmail(user)
    return this.startSession(user, meta)
  }

  async login(input: LoginInput, meta: RequestMeta): Promise<SessionResult> {
    const user = await this.prisma.user.findUnique({ where: { email: input.email } })
    // Always run a verification to keep the timing profile flat.
    const ok = user
      ? await verifyPassword(user.passwordHash, input.password)
      : await verifyPassword(await getDummyHash(), input.password)

    if (!user || !ok) {
      this.audit.record({
        action: 'auth.login_failed',
        entity: 'User',
        entityId: user?.id ?? null,
        meta: { email: input.email },
        ipHash: pseudonymise(meta.ip, this.env.ANALYTICS_SALT),
      })
      throw unauthorized('Invalid email or password', 'INVALID_CREDENTIALS')
    }
    if (!user.isActive) throw forbidden('This account has been disabled', 'ACCOUNT_DISABLED')

    await this.prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    })

    this.audit.record({
      actorId: user.id,
      action: 'auth.login',
      entity: 'User',
      entityId: user.id,
      ipHash: pseudonymise(meta.ip, this.env.ANALYTICS_SALT),
    })

    return this.startSession(user, meta)
  }

  /* --------------------------------------------------------- refresh tokens */

  async startSession(user: User, meta: RequestMeta, family?: string): Promise<SessionResult> {
    const token = randomToken(48)
    const ttlMs = parseDurationMs(this.env.JWT_REFRESH_TTL, 30 * 86_400_000)
    const expiresAt = new Date(Date.now() + ttlMs)

    await this.prisma.refreshToken.create({
      data: {
        userId: user.id,
        tokenHash: sha256(token),
        family: family ?? randomToken(16),
        expiresAt,
        userAgentHash: pseudonymise(meta.userAgent, this.env.ANALYTICS_SALT),
        ipHash: pseudonymise(meta.ip, this.env.ANALYTICS_SALT),
      },
    })

    return { user, refreshToken: token, refreshExpiresAt: expiresAt }
  }

  /**
   * Exchanges a refresh token for a new one.
   *
   * Reuse of an already-rotated token means the token leaked, so the entire
   * family is revoked and the caller must sign in again.
   */
  async rotate(rawToken: string, meta: RequestMeta): Promise<SessionResult> {
    const tokenHash = sha256(rawToken)
    const record = await this.prisma.refreshToken.findUnique({
      where: { tokenHash },
      include: { user: true },
    })

    if (!record) throw unauthorized('Session expired, please sign in again', 'REFRESH_INVALID')

    if (record.revokedAt) {
      await this.prisma.refreshToken.updateMany({
        where: { family: record.family, revokedAt: null },
        data: { revokedAt: new Date() },
      })
      this.audit.record({
        actorId: record.userId,
        action: 'auth.refresh_reuse_detected',
        entity: 'RefreshToken',
        entityId: record.id,
        ipHash: pseudonymise(meta.ip, this.env.ANALYTICS_SALT),
      })
      throw unauthorized('Session was revoked, please sign in again', 'REFRESH_REUSED')
    }

    if (record.expiresAt.getTime() < Date.now()) {
      throw unauthorized('Session expired, please sign in again', 'REFRESH_EXPIRED')
    }
    if (!record.user.isActive) throw forbidden('This account has been disabled', 'ACCOUNT_DISABLED')

    const next = await this.startSession(record.user, meta, record.family)
    await this.prisma.refreshToken.update({
      where: { id: record.id },
      data: {
        revokedAt: new Date(),
        replacedById: sha256(next.refreshToken).slice(0, 32),
      },
    })
    return next
  }

  async revoke(rawToken: string | undefined | null): Promise<void> {
    if (!rawToken) return
    await this.prisma.refreshToken.updateMany({
      where: { tokenHash: sha256(rawToken), revokedAt: null },
      data: { revokedAt: new Date() },
    })
  }

  async revokeAll(userId: string): Promise<void> {
    await this.prisma.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    })
  }

  /* ------------------------------------------------------ password recovery */

  /** Always resolves, whether or not the email exists (no account probing). */
  async forgotPassword(email: string): Promise<void> {
    const user = await this.prisma.user.findUnique({ where: { email } })
    if (!user) return

    const token = randomToken(32)
    await this.prisma.passwordResetToken.create({
      data: {
        userId: user.id,
        tokenHash: sha256(token),
        expiresAt: new Date(Date.now() + RESET_TTL_MS),
      },
    })

    const link = `${this.env.WEB_URL}/reset-password?token=${token}`
    await this.mail.send({
      to: user.email,
      subject: 'Reset your StreamBox password',
      text: `Use this link within one hour to choose a new password: ${link}`,
      html: `<p>Use this link within one hour to choose a new password:</p><p><a href="${link}">${link}</a></p>`,
    })
  }

  async resetPassword(token: string, password: string): Promise<void> {
    const record = await this.prisma.passwordResetToken.findUnique({
      where: { tokenHash: sha256(token) },
    })
    if (!record || record.usedAt || record.expiresAt.getTime() < Date.now()) {
      throw badRequest('This reset link is invalid or has expired', 'RESET_TOKEN_INVALID')
    }

    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: record.userId },
        data: { passwordHash: await hashPassword(password) },
      }),
      this.prisma.passwordResetToken.update({
        where: { id: record.id },
        data: { usedAt: new Date() },
      }),
      // A password change invalidates every existing session.
      this.prisma.refreshToken.updateMany({
        where: { userId: record.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ])

    this.audit.record({
      actorId: record.userId,
      action: 'auth.password_reset',
      entity: 'User',
      entityId: record.userId,
    })
  }

  async changePassword(userId: string, currentPassword: string, newPassword: string): Promise<void> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } })
    if (!user) throw unauthorized()
    if (!(await verifyPassword(user.passwordHash, currentPassword))) {
      throw badRequest('Current password is incorrect', 'INVALID_CREDENTIALS')
    }
    await this.prisma.user.update({
      where: { id: userId },
      data: { passwordHash: await hashPassword(newPassword) },
    })
    await this.revokeAll(userId)
    this.audit.record({
      actorId: userId,
      action: 'auth.password_changed',
      entity: 'User',
      entityId: userId,
    })
  }

  /* ------------------------------------------------------ email verification */

  async sendVerificationEmail(user: User): Promise<void> {
    if (user.emailVerified) return
    const token = randomToken(32)
    await this.prisma.emailVerificationToken.create({
      data: {
        userId: user.id,
        tokenHash: sha256(token),
        expiresAt: new Date(Date.now() + VERIFY_TTL_MS),
      },
    })
    const link = `${this.env.WEB_URL}/verify-email?token=${token}`
    await this.mail.send({
      to: user.email,
      subject: 'Confirm your StreamBox email',
      text: `Confirm your email address: ${link}`,
      html: `<p>Confirm your email address:</p><p><a href="${link}">${link}</a></p>`,
    })
  }

  async verifyEmail(token: string): Promise<void> {
    const record = await this.prisma.emailVerificationToken.findUnique({
      where: { tokenHash: sha256(token) },
    })
    if (!record || record.usedAt || record.expiresAt.getTime() < Date.now()) {
      throw badRequest('This confirmation link is invalid or has expired', 'VERIFY_TOKEN_INVALID')
    }
    await this.prisma.$transaction([
      this.prisma.user.update({ where: { id: record.userId }, data: { emailVerified: true } }),
      this.prisma.emailVerificationToken.update({
        where: { id: record.id },
        data: { usedAt: new Date() },
      }),
    ])
  }

  /* ---------------------------------------------------------------- profile */

  async updateProfile(userId: string, displayName: string | null): Promise<User> {
    return this.prisma.user.update({ where: { id: userId }, data: { displayName } })
  }

  async findById(userId: string): Promise<User | null> {
    return this.prisma.user.findUnique({ where: { id: userId } })
  }

  toDto(user: User, isPremium: boolean): UserDto {
    return {
      id: user.id,
      email: user.email,
      displayName: user.displayName,
      role: user.role,
      emailVerified: user.emailVerified,
      plan: user.plan,
      isPremium,
      createdAt: user.createdAt.toISOString(),
    }
  }

  /** Housekeeping: drop expired/revoked tokens. Called by the cleanup script. */
  async pruneTokens(): Promise<number> {
    const cutoff = new Date(Date.now() - 7 * 86_400_000)
    const [refresh, resets, verifications] = await this.prisma.$transaction([
      this.prisma.refreshToken.deleteMany({
        where: { OR: [{ expiresAt: { lt: new Date() } }, { revokedAt: { lt: cutoff } }] },
      }),
      this.prisma.passwordResetToken.deleteMany({ where: { expiresAt: { lt: new Date() } } }),
      this.prisma.emailVerificationToken.deleteMany({ where: { expiresAt: { lt: new Date() } } }),
    ])
    return refresh.count + resets.count + verifications.count
  }
}

/**
 * Argon2id hash of a throwaway secret, computed once per process. Verifying an
 * unknown email against it keeps login timing identical whether or not the
 * account exists, which prevents account enumeration.
 */
let dummyHash: Promise<string> | null = null
function getDummyHash(): Promise<string> {
  dummyHash ??= hashPassword(randomToken(16))
  return dummyHash
}
