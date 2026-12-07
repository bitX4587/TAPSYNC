import { SESv2Client, SendEmailCommand } from '@aws-sdk/client-sesv2';
import {
  Injectable,
  Logger,
  OnModuleDestroy,
  ServiceUnavailableException,
} from '@nestjs/common';

import { AppConfigService } from '../config/app-config.service.js';

function getSesErrorDetails(error: unknown): {
  code?: string;
  httpStatusCode?: number;
  reason?: string;
  requestId?: string;
} {
  if (typeof error !== 'object' || error === null) {
    return {};
  }

  const code = 'Code' in error && typeof error.Code === 'string' ? error.Code : undefined;
  const reason =
    error instanceof Error
      ? error.message
          .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[redacted-email]')
          .replace(/https?:\/\/\S+/gi, '[redacted-url]')
          .replace(/\b[A-Za-z0-9_-]{32,}\b/g, '[redacted-value]')
          .replace(/[\r\n\t]+/g, ' ')
          .slice(0, 300)
      : undefined;
  const metadata = '$metadata' in error ? error.$metadata : undefined;
  const httpStatusCode =
    typeof metadata === 'object' &&
    metadata !== null &&
    'httpStatusCode' in metadata &&
    typeof metadata.httpStatusCode === 'number'
      ? metadata.httpStatusCode
      : undefined;
  const requestId =
    typeof metadata === 'object' &&
    metadata !== null &&
    'requestId' in metadata &&
    typeof metadata.requestId === 'string'
      ? metadata.requestId
      : undefined;

  return {
    ...(code === undefined ? {} : { code }),
    ...(httpStatusCode === undefined ? {} : { httpStatusCode }),
    ...(reason === undefined ? {} : { reason }),
    ...(requestId === undefined ? {} : { requestId }),
  };
}

@Injectable()
export class EmailVerificationService implements OnModuleDestroy {
  private readonly logger = new Logger(EmailVerificationService.name);
  private readonly sesClient: SESv2Client;

  constructor(private readonly config: AppConfigService) {
    this.sesClient = new SESv2Client({ region: config.sesRegion });
  }

  async sendVerificationEmail(email: string, token: string): Promise<void> {
    const fromEmail = this.config.sesFromEmail;
    if (!fromEmail) {
      this.logger.error('Email verification is unavailable: SES_FROM_EMAIL is not configured.');
      throw new ServiceUnavailableException(
        'Email verification is not configured. Please try again later.',
      );
    }

    const verificationUrl = new URL('/verify-email', this.config.nextPublicUrl);
    verificationUrl.searchParams.set('token', token);
    const url = verificationUrl.toString();
    const escapedUrl = url.replace(/&/g, '&amp;').replace(/"/g, '&quot;');

    this.logger.log(`Submitting email verification through SES (region=${this.config.sesRegion}).`);
    try {
      const result = await this.sesClient.send(
        new SendEmailCommand({
          FromEmailAddress: fromEmail,
          Destination: { ToAddresses: [email] },
          Content: {
            Simple: {
              Subject: {
                Data: 'Verify your TapSync email address',
                Charset: 'UTF-8',
              },
              Body: {
                Text: {
                  Data: `Verify your TapSync email address by opening this link:\n\n${url}\n\nThis link expires in 24 hours. If you did not request this, you can ignore this email.`,
                  Charset: 'UTF-8',
                },
                Html: {
                  Data: `<p>Verify your TapSync email address to enable email and password account recovery.</p><p><a href="${escapedUrl}">Verify email address</a></p><p>This link expires in 24 hours. If you did not request this, you can ignore this email.</p>`,
                  Charset: 'UTF-8',
                },
              },
            },
          },
        }),
      );
      this.logger.log(
        `SES accepted email verification request (messageId=${result.MessageId ?? 'unknown'}).`,
      );
    } catch (error: unknown) {
      const errorName = error instanceof Error ? error.name : 'UnknownError';
      const { code, httpStatusCode, reason, requestId } = getSesErrorDetails(error);
      this.logger.error(
        `AWS SES rejected email verification (name=${errorName}, code=${code ?? 'unknown'}, status=${httpStatusCode ?? 'unknown'}, requestId=${requestId ?? 'unknown'}${reason === undefined ? '' : `, reason=${JSON.stringify(reason)}`}).`,
      );
      throw new ServiceUnavailableException(
        'Verification email could not be sent. Please try again later.',
      );
    }
  }

  onModuleDestroy(): void {
    this.sesClient.destroy();
  }
}
