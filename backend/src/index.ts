import { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import { SESClient, SendEmailCommand } from '@aws-sdk/client-ses';
import {
  MAX_EMAIL_LENGTH,
  MAX_MESSAGE_LENGTH,
  MAX_NAME_LENGTH,
  validateContactFields,
} from './contact-rules';
import { getStatus, STATUS_CACHE_MS } from './status';

const sesClient = new SESClient({
  region: process.env.AWS_REGION || process.env.AWS_DEFAULT_REGION || 'us-east-1',
});

const RECIPIENT_EMAIL = process.env.RECIPIENT_EMAIL;
const SENDER_EMAIL = process.env.SENDER_EMAIL || 'no-reply@aditya.weinventify.com';
const ALLOWED_ORIGIN = process.env.ALLOWED_ORIGIN || '*';

const MIN_SUBMIT_MS = 3000;

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': ALLOWED_ORIGIN,
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
  'Content-Type': 'application/json',
};

interface ContactPayload {
  name?: string;
  email?: string;
  message?: string;
  website?: unknown;
  elapsedMs?: unknown;
}

function successResponse(): APIGatewayProxyResult {
  return {
    statusCode: 200,
    headers: CORS_HEADERS,
    body: JSON.stringify({
      success: true,
      message: 'Thank you! Your message has been sent successfully.',
    }),
  };
}

export const handler = async (event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> => {
  // Handle CORS preflight
  if (event.httpMethod === 'OPTIONS') {
    return {
      statusCode: 200,
      headers: CORS_HEADERS,
      body: JSON.stringify({ message: 'OK' }),
    };
  }

  // Handle health check endpoint
  const path = event.path || event.resource || '';
  if (event.httpMethod === 'GET' && (path === '/health' || path === '/health/')) {
    return {
      statusCode: 200,
      headers: CORS_HEADERS,
      body: JSON.stringify({
        status: 'ok',
        service: 'portfolio-contact-service',
        timestamp: new Date().toISOString(),
      }),
    };
  }

  // Live status of the showcased projects. Always 200: another site being down is not an error here,
  // and a 5XX would set off this API's alarm. Nothing from the request is used.
  if (event.httpMethod === 'GET' && (path === '/status' || path === '/status/')) {
    return {
      statusCode: 200,
      headers: {
        ...CORS_HEADERS,
        'Cache-Control': `public, max-age=${STATUS_CACHE_MS / 1000}`,
      },
      body: JSON.stringify(await getStatus()),
    };
  }

  if (event.httpMethod !== 'POST') {
    return {
      statusCode: 405,
      headers: CORS_HEADERS,
      body: JSON.stringify({ error: 'Method Not Allowed. Use POST.' }),
    };
  }

  if (!RECIPIENT_EMAIL || !RECIPIENT_EMAIL.trim()) {
    console.error('RECIPIENT_EMAIL environment variable is not configured.');
    return {
      statusCode: 500,
      headers: CORS_HEADERS,
      body: JSON.stringify({
        error: 'Failed to deliver message. Please try again later or contact directly via email.',
      }),
    };
  }

  let cleanName = '';
  let cleanMessage = '';

  try {
    if (!event.body) {
      return {
        statusCode: 400,
        headers: CORS_HEADERS,
        body: JSON.stringify({ error: 'Request body is empty' }),
      };
    }

    let payload: ContactPayload;
    try {
      payload = JSON.parse(event.body);
    } catch {
      return {
        statusCode: 400,
        headers: CORS_HEADERS,
        body: JSON.stringify({ error: 'Invalid JSON format in request body' }),
      };
    }

    // `null`, `5` and `[]` are valid JSON but not a form submission
    if (typeof payload !== 'object' || payload === null || Array.isArray(payload)) {
      return {
        statusCode: 400,
        headers: CORS_HEADERS,
        body: JSON.stringify({ error: 'Request body must be a JSON object' }),
      };
    }

    const { name, email, message, website, elapsedMs } = payload;

    // Silent bot checks (honeypot and minimum submit time) before field validation
    // The form always sends a string, so any other type was not sent by the form either.
    const honeypot = website ?? '';
    if (typeof honeypot !== 'string' || honeypot.trim() !== '') {
      console.warn('contact: dropped submission', { reason: 'honeypot' });
      return successResponse();
    }

    if (typeof elapsedMs !== 'number' || !Number.isFinite(elapsedMs) || elapsedMs < MIN_SUBMIT_MS) {
      console.warn('contact: dropped submission', { reason: 'too_fast' });
      return successResponse();
    }

    // Validate fields with the rules shared with the frontend (see contact-rules.ts)
    const fieldErrors = validateContactFields({ name, email, message });

    if (fieldErrors.name === 'required') {
      return {
        statusCode: 400,
        headers: CORS_HEADERS,
        body: JSON.stringify({ error: 'Name is required' }),
      };
    }

    if (fieldErrors.email === 'required') {
      return {
        statusCode: 400,
        headers: CORS_HEADERS,
        body: JSON.stringify({ error: 'A valid email address is required' }),
      };
    }

    if (fieldErrors.message === 'required') {
      return {
        statusCode: 400,
        headers: CORS_HEADERS,
        body: JSON.stringify({ error: 'Message is required' }),
      };
    }

    if (
      fieldErrors.name === 'too_long' ||
      fieldErrors.email === 'too_long' ||
      fieldErrors.message === 'too_long'
    ) {
      return {
        statusCode: 400,
        headers: CORS_HEADERS,
        body: JSON.stringify({
          error: `Input too long. Limits: name ${MAX_NAME_LENGTH}, email ${MAX_EMAIL_LENGTH}, message ${MAX_MESSAGE_LENGTH} characters.`,
        }),
      };
    }

    // The format check runs only after the length cap, so the regex never sees unbounded input
    if (fieldErrors.email === 'invalid') {
      return {
        statusCode: 400,
        headers: CORS_HEADERS,
        body: JSON.stringify({ error: 'A valid email address is required' }),
      };
    }

    // Every field passed validation, so all three are non-empty strings
    const validName = name as string;
    const validEmail = email as string;
    const validMessage = message as string;

    // Sanitize input. toWellFormed: the SES client throws on half of a surrogate pair ("\ud800")
    cleanName = validName
      .toWellFormed()
      .trim()
      .replace(/[\r\n]/g, ' ');
    const cleanEmail = validEmail.trim().replace(/[\r\n]/g, '');
    cleanMessage = validMessage.toWellFormed().trim();

    const timestamp = new Date().toUTCString();

    // Prepare SES email command
    const emailCommand = new SendEmailCommand({
      Source: `Portfolio Contact Form <${SENDER_EMAIL}>`,
      Destination: {
        ToAddresses: [RECIPIENT_EMAIL],
      },
      ReplyToAddresses: [cleanEmail],
      Message: {
        Subject: {
          Data: `[Portfolio Contact] New message from ${cleanName}`,
          Charset: 'UTF-8',
        },
        Body: {
          Text: {
            Data: `You received a new message from your portfolio contact form:\n\nName: ${cleanName}\nEmail: ${cleanEmail}\nDate: ${timestamp}\n\nMessage:\n${cleanMessage}\n`,
            Charset: 'UTF-8',
          },
          Html: {
            Data: `
              <!DOCTYPE html>
              <html>
              <body style="font-family: Arial, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px;">
                <h2 style="color: #00bcd4; border-bottom: 2px solid #eee; padding-bottom: 8px;">New Contact Message</h2>
                <p><strong>From:</strong> ${escapeHtml(cleanName)} (&lt;<a href="mailto:${escapeHtml(cleanEmail)}">${escapeHtml(cleanEmail)}</a>&gt;)</p>
                <p><strong>Received:</strong> ${timestamp}</p>
                <div style="background-color: #f9f9f9; border-left: 4px solid #00bcd4; padding: 15px; margin: 20px 0; border-radius: 4px;">
                  <h4 style="margin-top: 0; color: #555;">Message:</h4>
                  <p style="white-space: pre-wrap; margin-bottom: 0;">${escapeHtml(cleanMessage)}</p>
                </div>
                <hr style="border: none; border-top: 1px solid #eee; margin: 20px 0;" />
                <p style="font-size: 12px; color: #888;">Sent from Kumar Aditya's Developer Portfolio Contact Form</p>
              </body>
              </html>
            `,
            Charset: 'UTF-8',
          },
        },
      },
    });

    await sesClient.send(emailCommand);

    return successResponse();
  } catch (err) {
    const error = err as
      | {
          name?: string;
          message?: string;
          $metadata?: { requestId?: string; httpStatusCode?: number };
        }
      | undefined;
    console.error('contact: send_failed', {
      errorName: error?.name,
      errorMessage: error?.message,
      sesRequestId: error?.$metadata?.requestId,
      httpStatus: error?.$metadata?.httpStatusCode,
      nameLength: cleanName.length,
      messageLength: cleanMessage.length,
    });

    return {
      statusCode: 500,
      headers: CORS_HEADERS,
      body: JSON.stringify({
        error: 'Failed to deliver message. Please try again later or contact directly via email.',
      }),
    };
  }
};

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}
