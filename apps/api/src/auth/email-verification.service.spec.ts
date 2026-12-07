import { Logger, ServiceUnavailableException } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';

import { AppConfigService } from '../config/app-config.service.js';

import { EmailVerificationService } from './email-verification.service.js';

jest.mock('@aws-sdk/client-sesv2', () => {
  const send = jest.fn();
  const sendEmailCommand = jest.fn().mockImplementation((input: unknown) => ({ input }));

  return {
    SESv2Client: jest.fn().mockImplementation(() => ({
      send,
      destroy: jest.fn(),
    })),
    SendEmailCommand: sendEmailCommand,
    __send: send,
    __sendEmailCommand: sendEmailCommand,
  };
});

type SesMocks = {
  __send: jest.Mock<Promise<unknown>, [unknown]>;
  __sendEmailCommand: jest.Mock<unknown, [unknown]>;
};

function getSesMocks(value: unknown): SesMocks {
  if (
    typeof value !== 'object' ||
    value === null ||
    !('__send' in value) ||
    !('__sendEmailCommand' in value)
  ) {
    throw new Error('SES test mocks are not available');
  }

  return value as SesMocks;
}

const sesMocks = getSesMocks(jest.requireMock('@aws-sdk/client-sesv2'));
const mockSend = sesMocks.__send;
const mockSendEmailCommand = sesMocks.__sendEmailCommand;

describe('EmailVerificationService', () => {
  let module: TestingModule | undefined;
  let service: EmailVerificationService;

  async function createService(fromEmail?: string) {
    module = await Test.createTestingModule({
      providers: [
        EmailVerificationService,
        {
          provide: AppConfigService,
          useValue: {
            sesRegion: 'us-west-2',
            sesFromEmail: fromEmail,
            nextPublicUrl: 'https://tapsync.example',
          },
        },
      ],
    }).compile();
    service = module.get(EmailVerificationService);
  }

  beforeEach(() => {
    mockSend.mockReset().mockResolvedValue({});
    mockSendEmailCommand.mockClear();
  });

  afterEach(async () => {
    if (module) {
      await module.close();
      module = undefined;
    }
  });

  it('sends an SES email with a website verification link', async () => {
    await createService('auth@tapsync.example');
    const token = 'a'.repeat(43);

    await service.sendVerificationEmail('owner@example.com', token);

    const commandInput = mockSendEmailCommand.mock.calls[0]![0] as {
      FromEmailAddress: string;
      Destination: { ToAddresses: string[] };
      Content: { Simple: { Body: { Text: { Data: string } } } };
    };
    expect(commandInput.FromEmailAddress).toBe('auth@tapsync.example');
    expect(commandInput.Destination.ToAddresses).toEqual(['owner@example.com']);
    expect(commandInput.Content.Simple.Body.Text.Data).toContain(
      `https://tapsync.example/verify-email?token=${token}`,
    );
    expect(mockSend).toHaveBeenCalledTimes(1);
  });

  it('fails explicitly when SES sender configuration is missing', async () => {
    await createService();

    await expect(
      service.sendVerificationEmail('owner@example.com', 'a'.repeat(43)),
    ).rejects.toThrow(ServiceUnavailableException);
    expect(mockSend).not.toHaveBeenCalled();
  });

  it('surfaces SES delivery failures as a retryable service error', async () => {
    await createService('auth@tapsync.example');
    mockSend.mockRejectedValueOnce(new Error('SES unavailable'));

    await expect(
      service.sendVerificationEmail('owner@example.com', 'a'.repeat(43)),
    ).rejects.toThrow(ServiceUnavailableException);
  });

  it('logs SES rejection reasons while redacting emails and long tokens', async () => {
    await createService('auth@tapsync.example');
    const loggerError = jest.spyOn(Logger.prototype, 'error').mockImplementation();
    const error = Object.assign(
      new Error(`Email owner@example.com is not verified. token=${'a'.repeat(43)}`),
      { name: 'MessageRejected' },
    );
    mockSend.mockRejectedValueOnce(error);

    try {
      await expect(
        service.sendVerificationEmail('owner@example.com', 'b'.repeat(43)),
      ).rejects.toThrow(ServiceUnavailableException);

      expect(loggerError).toHaveBeenCalledWith(
        expect.stringContaining(
          'reason="Email [redacted-email] is not verified. token=[redacted-value]"',
        ),
      );
      expect(loggerError.mock.calls.flat().join(' ')).not.toContain('owner@example.com');
      expect(loggerError.mock.calls.flat().join(' ')).not.toContain('a'.repeat(43));
    } finally {
      loggerError.mockRestore();
    }
  });
});
