import type { Env } from '@streambox/config/env'

export interface MailMessage {
  to: string
  subject: string
  text: string
  html?: string
}

/** Transactional email (verification, password reset). */
export interface MailProvider {
  readonly name: string
  send(message: MailMessage): Promise<void>
}

/**
 * Development provider: logs the message instead of sending it, so the
 * verification / reset links are visible in the API output.
 */
export class ConsoleMailProvider implements MailProvider {
  readonly name = 'console'
  constructor(private readonly log: (message: MailMessage) => void) {}
  async send(message: MailMessage): Promise<void> {
    this.log(message)
  }
}

/** SMTP provider using nodemailer, loaded lazily so dev installs stay slim. */
export class SmtpMailProvider implements MailProvider {
  readonly name = 'smtp'
  private transport: unknown = null

  constructor(
    private readonly config: {
      host: string
      port: number
      user: string
      password: string
      from: string
    },
  ) {}

  async send(message: MailMessage): Promise<void> {
    const transport = await this.getTransport()
    await transport.sendMail({
      from: this.config.from,
      to: message.to,
      subject: message.subject,
      text: message.text,
      html: message.html,
    })
  }

  private async getTransport(): Promise<{
    sendMail(options: Record<string, unknown>): Promise<unknown>
  }> {
    if (this.transport) {
      return this.transport as { sendMail(options: Record<string, unknown>): Promise<unknown> }
    }
    const nodemailer = await import('nodemailer')
    this.transport = nodemailer.createTransport({
      host: this.config.host,
      port: this.config.port,
      secure: this.config.port === 465,
      auth: this.config.user ? { user: this.config.user, pass: this.config.password } : undefined,
    })
    return this.transport as { sendMail(options: Record<string, unknown>): Promise<unknown> }
  }
}

export function createMailProvider(
  env: Env,
  log: (message: MailMessage) => void,
): MailProvider {
  if (env.MAIL_PROVIDER === 'smtp' && env.SMTP_HOST) {
    return new SmtpMailProvider({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      user: env.SMTP_USER,
      password: env.SMTP_PASSWORD,
      from: env.MAIL_FROM,
    })
  }
  return new ConsoleMailProvider(log)
}
