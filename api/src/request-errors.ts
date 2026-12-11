import type { INestApplication } from '@nestjs/common';
import type { Server } from 'node:http';
import type { Duplex } from 'node:stream';

const ANSWERS: Record<string, [number, string, string]> = {
  HPE_HEADER_OVERFLOW: [431, 'Request Header Fields Too Large', 'This request is too long.'],
  ERR_HTTP_REQUEST_TIMEOUT: [408, 'Request Timeout', 'This request took too long to arrive.'],
};

/**
 * Node refuses a request it cannot read (an address or headers over 16 KB) before Nest sees it,
 * with an empty answer. This gives the same JSON shape as every other error.
 */
export function explainUnreadableRequests(app: INestApplication): void {
  const server = app.getHttpServer() as Server;
  server.on('clientError', (error: NodeJS.ErrnoException, socket: Duplex) => {
    if (!socket.writable) return;
    const [statusCode, reason, message] = ANSWERS[error.code ?? ''] ?? [400, 'Bad Request', 'Unreadable request.'];
    const body = JSON.stringify({ message, error: reason, statusCode });
    socket.end(
      `HTTP/1.1 ${statusCode} ${reason}\r\n` +
        'Content-Type: application/json; charset=utf-8\r\n' +
        `Content-Length: ${Buffer.byteLength(body)}\r\n` +
        'X-Content-Type-Options: nosniff\r\n' +
        `Connection: close\r\n\r\n${body}`,
    );
  });
}
