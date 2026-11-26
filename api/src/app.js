import Fastify from 'fastify';
import cookie from '@fastify/cookie';
import cors from '@fastify/cors';
import rateLimit from '@fastify/rate-limit';
import { registerAdminRoutes } from './admin-routes.js';
import { sendError } from './errors.js';
import { createNpmClient } from './npm.js';
import { registerPublicRoutes } from './public-routes.js';
import { startRetentionSweep } from './stats.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const ERROR_CODES = new Map([
  [413, 'PAYLOAD_TOO_LARGE'],
  [415, 'UNSUPPORTED_MEDIA_TYPE'],
  [429, 'RATE_LIMITED'],
]);

/**
 * Builds the Fastify instance without listening, so tests can drive it with
 * `app.inject`. `npm` and `now` exist to be replaced in tests.
 */
export async function buildApp({
  config,
  db,
  npm = createNpmClient({ packageName: config.npmPackage }),
  now = () => new Date(),
}) {
  const app = Fastify({
    logger: {
      level: config.logLevel,
      // The default request serializer logs the client address. Leave it out
      // so raw IP addresses do not end up in log files either.
      serializers: {
        req: (request) => ({ method: request.method, url: request.url }),
      },
    },
    trustProxy: config.trustProxy,
    bodyLimit: config.bodyLimit,
  });

  const allowedOrigins = new Set(config.frontendOrigins);

  app.addHook('onRequest', async (request, reply) => {
    const { headers } = request.raw;
    if (headers.origin && !allowedOrigins.has(headers.origin)) {
      return sendError(reply, 403, 'ORIGIN_NOT_ALLOWED', 'Origin is not allowed.');
    }
    if (!SAFE_METHODS.has(request.method) && headers['sec-fetch-site'] === 'cross-site') {
      return sendError(reply, 403, 'CROSS_SITE_REQUEST', 'Cross-site requests are not allowed.');
    }
    // Clients often send `Content-Type: application/json` on a POST or DELETE
    // that has no body, which the JSON parser would reject as an empty body.
    if (
      headers['content-type'] !== undefined
      && headers['transfer-encoding'] === undefined
      && (headers['content-length'] ?? '0') === '0'
    ) {
      delete headers['content-type'];
    }
  });

  await app.register(cookie);
  await app.register(cors, {
    credentials: true,
    methods: ['GET', 'HEAD', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    maxAge: 600,
    origin(origin, callback) {
      callback(null, !origin || allowedOrigins.has(origin));
    },
  });
  await app.register(rateLimit, { global: false });

  app.addHook('onSend', async (request, reply, payload) => {
    reply.header('X-Content-Type-Options', 'nosniff');
    reply.header('X-Frame-Options', 'DENY');
    reply.header('Referrer-Policy', 'strict-origin-when-cross-origin');
    reply.header('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    return payload;
  });

  // Set before the routes are registered: route plugins inherit these handlers.
  app.setNotFoundHandler((request, reply) => {
    sendError(reply, 404, 'NOT_FOUND', 'Route not found.');
  });

  app.setErrorHandler((error, request, reply) => {
    const status = Number.isInteger(error?.statusCode) && error.statusCode >= 400 && error.statusCode < 500
      ? error.statusCode
      : 500;
    if (status === 500) request.log.error({ err: error }, 'request failed');
    else request.log.debug({ err: error }, 'request rejected');
    if (reply.sent) return;
    if (status === 500) {
      sendError(reply, 500, 'INTERNAL_ERROR', 'The server could not complete the request.');
      return;
    }
    const code = error.validation ? 'VALIDATION_ERROR' : ERROR_CODES.get(status) ?? 'REQUEST_ERROR';
    sendError(reply, status, code, String(error.message ?? 'The request could not be processed.'));
  });

  const health = async () => {
    db.prepare('SELECT 1').get();
    return { ok: true, service: config.service.name, version: config.service.version };
  };
  app.get('/health', health);
  app.get('/api/v1/health', health);

  await app.register(registerPublicRoutes, { prefix: '/api/v1', config, db, now });
  await app.register(registerAdminRoutes, { prefix: '/api/v1/admin', config, db, npm, now });

  const stopRetentionSweep = startRetentionSweep({
    db,
    retentionDays: config.eventRetentionDays,
    log: app.log,
    now,
  });
  app.addHook('onClose', async () => stopRetentionSweep());

  return app;
}
