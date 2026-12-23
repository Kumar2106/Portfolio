import { describe, it, expect, vi, beforeEach } from 'vitest';
import { APIGatewayProxyEvent } from 'aws-lambda';

// Mock AWS SES Client
const { mockSend } = vi.hoisted(() => {
  process.env.RECIPIENT_EMAIL = 'recipient@example.com';
  return {
    mockSend: vi.fn(),
  };
});

vi.mock('@aws-sdk/client-ses', () => {
  return {
    // Regular functions (not arrows) so the mocks can be invoked with `new`
    SESClient: vi.fn(function () {
      return { send: mockSend };
    }),
    SendEmailCommand: vi.fn(function (args: unknown) {
      return args;
    }),
  };
});

// Import handler after mock
import { handler } from '../src/index';

function createMockEvent(overrides: Partial<APIGatewayProxyEvent> = {}): APIGatewayProxyEvent {
  return {
    body: null,
    headers: {},
    multiValueHeaders: {},
    httpMethod: 'POST',
    isBase64Encoded: false,
    path: '/contact',
    pathParameters: null,
    queryStringParameters: null,
    multiValueQueryStringParameters: null,
    stageVariables: null,
    requestContext: {} as APIGatewayProxyEvent['requestContext'],
    resource: '',
    ...overrides,
  };
}

describe('Contact Form Lambda Handler', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSend.mockResolvedValue({ MessageId: 'test-message-id' });
  });

  it('should handle OPTIONS preflight request with CORS headers', async () => {
    const event = createMockEvent({ httpMethod: 'OPTIONS' });
    const response = await handler(event);

    expect(response.statusCode).toBe(200);
    expect(response.headers?.['Access-Control-Allow-Origin']).toBe('*');
    expect(response.headers?.['Access-Control-Allow-Methods']).toContain('GET');
    expect(response.headers?.['Access-Control-Allow-Methods']).toContain('POST');
  });

  it('should return 200 and healthy status for GET /health', async () => {
    const event = createMockEvent({ httpMethod: 'GET', path: '/health' });
    const response = await handler(event);

    expect(response.statusCode).toBe(200);
    expect(response.headers?.['Access-Control-Allow-Origin']).toBe('*');
    const body = JSON.parse(response.body);
    expect(body.status).toBe('ok');
    expect(body.service).toBe('portfolio-contact-service');
    expect(body.timestamp).toBeDefined();
  });

  it('should reject GET on non-health paths with 405', async () => {
    const event = createMockEvent({ httpMethod: 'GET', path: '/contact' });
    const response = await handler(event);

    expect(response.statusCode).toBe(405);
    const body = JSON.parse(response.body);
    expect(body.error).toContain('Method Not Allowed');
  });

  it('should return 400 when body is empty', async () => {
    const event = createMockEvent({ body: null });
    const response = await handler(event);

    expect(response.statusCode).toBe(400);
    expect(JSON.parse(response.body).error).toBe('Request body is empty');
  });

  it('should return 400 when body is invalid JSON', async () => {
    const event = createMockEvent({ body: 'invalid-json{' });
    const response = await handler(event);

    expect(response.statusCode).toBe(400);
    expect(JSON.parse(response.body).error).toContain('Invalid JSON');
  });

  it('should return 400 when name is missing or empty', async () => {
    const event = createMockEvent({
      body: JSON.stringify({
        name: '',
        email: 'alex@example.com',
        message: 'Hello!',
        elapsedMs: 5000,
      }),
    });
    const response = await handler(event);

    expect(response.statusCode).toBe(400);
    expect(JSON.parse(response.body).error).toBe('Name is required');
  });

  it('should return 400 when name is whitespace only', async () => {
    const event = createMockEvent({
      body: JSON.stringify({
        name: '   ',
        email: 'alex@example.com',
        message: 'Hello!',
        elapsedMs: 5000,
      }),
    });
    const response = await handler(event);

    expect(response.statusCode).toBe(400);
    expect(JSON.parse(response.body).error).toBe('Name is required');
  });

  it('should return 400 when email is invalid', async () => {
    const event = createMockEvent({
      body: JSON.stringify({
        name: 'Alex',
        email: 'not-an-email',
        message: 'Hello!',
        elapsedMs: 5000,
      }),
    });
    const response = await handler(event);

    expect(response.statusCode).toBe(400);
    expect(JSON.parse(response.body).error).toBe('A valid email address is required');
  });

  it('should return 400 when message is missing or empty', async () => {
    const event = createMockEvent({
      body: JSON.stringify({
        name: 'Alex',
        email: 'alex@example.com',
        message: '   ',
        elapsedMs: 5000,
      }),
    });
    const response = await handler(event);

    expect(response.statusCode).toBe(400);
    expect(JSON.parse(response.body).error).toBe('Message is required');
  });

  it('should return 400 when message exceeds the length limit', async () => {
    const event = createMockEvent({
      body: JSON.stringify({
        name: 'Alex',
        email: 'alex@example.com',
        message: 'a'.repeat(5001),
        elapsedMs: 5000,
      }),
    });
    const response = await handler(event);

    expect(response.statusCode).toBe(400);
    expect(JSON.parse(response.body).error).toContain('Input too long');
    expect(mockSend).not.toHaveBeenCalled();
  });

  it('should return 400 when name exceeds the length limit', async () => {
    const event = createMockEvent({
      body: JSON.stringify({
        name: 'a'.repeat(101),
        email: 'alex@example.com',
        message: 'Hello!',
        elapsedMs: 5000,
      }),
    });
    const response = await handler(event);

    expect(response.statusCode).toBe(400);
    expect(JSON.parse(response.body).error).toContain('Input too long');
  });

  it('should reject a crafted ReDoS email payload quickly without sending', async () => {
    // Shape reported by CodeQL js/polynomial-redos: '!@!.' followed by many '!.' repetitions
    const crafted = '!@!.' + '!.'.repeat(50_000) + ' ';
    const event = createMockEvent({
      body: JSON.stringify({ name: 'Alex', email: crafted, message: 'Hello!', elapsedMs: 5000 }),
    });

    const start = performance.now();
    const response = await handler(event);
    const elapsed = performance.now() - start;

    expect(response.statusCode).toBe(400);
    expect(elapsed).toBeLessThan(100);
    expect(mockSend).not.toHaveBeenCalled();
  });

  it('should reject emails with empty domain labels', async () => {
    for (const email of [
      'alex@example..com',
      'alex@.example.com',
      'alex@example.com.',
      'alex@example',
    ]) {
      const event = createMockEvent({
        body: JSON.stringify({ name: 'Alex', email, message: 'Hello!', elapsedMs: 5000 }),
      });
      const response = await handler(event);

      expect(response.statusCode, email).toBe(400);
      expect(JSON.parse(response.body).error).toBe('A valid email address is required');
    }
  });

  it('should accept common valid email formats', async () => {
    for (const email of [
      'alex@example.com',
      'alex.morgan+portfolio@mail.example.co.in',
      'a_b-c@sub-domain.example.io',
    ]) {
      const event = createMockEvent({
        body: JSON.stringify({ name: 'Alex', email, message: 'Hello!', elapsedMs: 5000 }),
      });
      const response = await handler(event);

      expect(response.statusCode, email).toBe(200);
    }
  });

  it('should successfully send email and return 200 for valid input', async () => {
    const event = createMockEvent({
      body: JSON.stringify({
        name: 'Alex Morgan',
        email: 'alex@example.com',
        message: 'Excited to discuss your portfolio projects!',
        elapsedMs: 5000,
      }),
    });

    const response = await handler(event);

    expect(response.statusCode).toBe(200);
    expect(mockSend).toHaveBeenCalledTimes(1);

    const body = JSON.parse(response.body);
    expect(body.success).toBe(true);
    expect(body.message).toContain('successfully');
  });

  it('should handle SES delivery errors gracefully with 500 and log structured metadata without PII', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    mockSend.mockRejectedValueOnce(new Error('SES Service Unavailable'));

    try {
      const event = createMockEvent({
        body: JSON.stringify({
          name: 'Alex',
          email: 'alex@example.com',
          message: 'Hello!',
          elapsedMs: 5000,
        }),
      });

      const response = await handler(event);

      expect(response.statusCode).toBe(500);
      expect(JSON.parse(response.body).error).toContain('Failed to deliver message');

      expect(errorSpy).toHaveBeenCalledWith(
        'contact: send_failed',
        expect.objectContaining({
          errorMessage: 'SES Service Unavailable',
          nameLength: 4,
          messageLength: 6,
        }),
      );
      const loggedMeta = errorSpy.mock.calls.find(
        ([tag]) => tag === 'contact: send_failed',
      )?.[1] as Record<string, unknown>;
      expect(loggedMeta).not.toHaveProperty('email');
      expect(loggedMeta).not.toHaveProperty('name');
      expect(loggedMeta).not.toHaveProperty('message');

      // Check every argument of every console.error call, not just the send_failed metadata
      const allLogged = JSON.stringify(errorSpy.mock.calls);
      for (const visitorValue of ['Alex', 'alex@example.com', 'Hello!']) {
        expect(allLogged).not.toContain(visitorValue);
      }
    } finally {
      errorSpy.mockRestore();
    }
  });

  it('should return 500 without calling SES when RECIPIENT_EMAIL is unset', async () => {
    const previous = process.env.RECIPIENT_EMAIL;
    delete process.env.RECIPIENT_EMAIL;
    vi.resetModules();

    try {
      const { handler: unconfiguredHandler } = await import('../src/index');
      const event = createMockEvent({
        body: JSON.stringify({
          name: 'Visitor',
          email: 'visitor@example.com',
          message: 'Hello!',
          elapsedMs: 5000,
        }),
      });

      const response = await unconfiguredHandler(event);
      expect(response.statusCode).toBe(500);
      expect(mockSend).not.toHaveBeenCalled();
      expect(JSON.parse(response.body).error).toContain('Failed to deliver message');
    } finally {
      process.env.RECIPIENT_EMAIL = previous;
      vi.resetModules();
    }
  });

  it('should silently drop submission with 200 when honeypot website is filled', async () => {
    const event = createMockEvent({
      body: JSON.stringify({
        name: 'Bot',
        email: 'bot@example.com',
        message: 'Buy now!',
        website: 'http://spam.example',
        elapsedMs: 5000,
      }),
    });

    const response = await handler(event);
    expect(response.statusCode).toBe(200);
    expect(mockSend).not.toHaveBeenCalled();
    expect(JSON.parse(response.body)).toEqual({
      success: true,
      message: 'Thank you! Your message has been sent successfully.',
    });
  });

  it('should silently drop submission with 200 when elapsedMs is below 3000', async () => {
    const event = createMockEvent({
      body: JSON.stringify({
        name: 'Fast Bot',
        email: 'fast@example.com',
        message: 'Hello!',
        elapsedMs: 500,
      }),
    });

    const response = await handler(event);
    expect(response.statusCode).toBe(200);
    expect(mockSend).not.toHaveBeenCalled();
    expect(JSON.parse(response.body)).toEqual({
      success: true,
      message: 'Thank you! Your message has been sent successfully.',
    });
  });

  it('should silently drop submission with 200 when elapsedMs is missing', async () => {
    const event = createMockEvent({
      body: JSON.stringify({
        name: 'No Timing Bot',
        email: 'notime@example.com',
        message: 'Hello!',
      }),
    });

    const response = await handler(event);
    expect(response.statusCode).toBe(200);
    expect(mockSend).not.toHaveBeenCalled();
    expect(JSON.parse(response.body)).toEqual({
      success: true,
      message: 'Thank you! Your message has been sent successfully.',
    });
  });

  it('should silently drop submission with 200 when elapsedMs is not a number', async () => {
    const event = createMockEvent({
      body: JSON.stringify({
        name: 'String Timing Bot',
        email: 'badtime@example.com',
        message: 'Hello!',
        elapsedMs: 'fast',
      }),
    });

    const response = await handler(event);
    expect(response.statusCode).toBe(200);
    expect(mockSend).not.toHaveBeenCalled();
    expect(JSON.parse(response.body)).toEqual({
      success: true,
      message: 'Thank you! Your message has been sent successfully.',
    });
  });

  it('should drop honeypot submission with 200 before field validation even if email is invalid', async () => {
    const event = createMockEvent({
      body: JSON.stringify({
        name: 'Bot',
        email: 'not-an-email',
        message: 'Spam',
        website: 'http://spam.example',
        elapsedMs: 5000,
      }),
    });

    const response = await handler(event);
    expect(response.statusCode).toBe(200);
    expect(mockSend).not.toHaveBeenCalled();
    expect(JSON.parse(response.body)).toEqual({
      success: true,
      message: 'Thank you! Your message has been sent successfully.',
    });
  });

  it('should send email when website is whitespace-only and elapsedMs is valid', async () => {
    const event = createMockEvent({
      body: JSON.stringify({
        name: 'Real Visitor',
        email: 'visitor@example.com',
        message: 'Hello!',
        website: '   ',
        elapsedMs: 5000,
      }),
    });

    const response = await handler(event);
    expect(response.statusCode).toBe(200);
    expect(mockSend).toHaveBeenCalledTimes(1);
  });
});
