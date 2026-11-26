import { recordAudit } from './audit.js';
import { transaction } from './db.js';
import { sendError } from './errors.js';
import { isSemver, sortNewestFirst } from './semver.js';
import { bearerToken, createSessionToken, deriveSessionKey, safeEqual, verifySessionToken } from './session.js';
import { readStats, utcDay } from './stats.js';
import {
  CHANNELS,
  STATUSES,
  adminVersion,
  createVersion,
  defaultChannel,
  deleteVersion,
  getVersion,
  listVersions,
  updateVersion,
} from './versions.js';

const bytes = { type: 'integer', minimum: 0, maximum: 1_000_000_000_000, nullable: true };
const versionFields = {
  channel: { type: 'string', enum: CHANNELS },
  status: { type: 'string', enum: STATUSES },
  notes: { type: 'string', maxLength: 50_000 },
  gitSha: { type: 'string', pattern: '^[0-9a-fA-F]{7,64}$', nullable: true },
  sizeBytes: bytes,
  gzipBytes: bytes,
};

const loginBody = {
  type: 'object',
  additionalProperties: false,
  required: ['password'],
  properties: { password: { type: 'string', minLength: 1, maxLength: 1024 } },
};
const createBody = {
  type: 'object',
  additionalProperties: false,
  required: ['version'],
  properties: {
    version: { type: 'string', minLength: 5, maxLength: 64 },
    ...versionFields,
    publishedAt: { type: 'string', maxLength: 40, pattern: '^\\d{4}-\\d{2}-\\d{2}', nullable: true },
  },
};
const patchBody = {
  type: 'object',
  additionalProperties: false,
  properties: versionFields,
};

const SEMVER_MESSAGE = 'version must be a SemVer string such as 1.2.3 or 2.0.0-beta.1.';

/** Maps a validated request body to column changes; absent fields are left out. */
function columnChanges(body) {
  const changes = {};
  if (body.channel !== undefined) changes.channel = body.channel;
  if (body.status !== undefined) changes.status = body.status;
  if (body.notes !== undefined) changes.notes = body.notes;
  if (body.gitSha !== undefined) changes.git_sha = body.gitSha === null ? null : body.gitSha.toLowerCase();
  if (body.sizeBytes !== undefined) changes.size_bytes = body.sizeBytes;
  if (body.gzipBytes !== undefined) changes.gzip_bytes = body.gzipBytes;
  if (body.publishedAt !== undefined) {
    const time = body.publishedAt === null ? null : Date.parse(body.publishedAt);
    if (Number.isNaN(time)) return { error: 'publishedAt must be an ISO 8601 date.' };
    changes.published_at = time === null ? null : new Date(time).toISOString();
  }
  return { changes };
}

function parseDays(raw) {
  const days = Number.parseInt(String(raw ?? ''), 10);
  if (!Number.isInteger(days)) return 30;
  return Math.min(365, Math.max(7, days));
}

/** Registered with the prefix `/api/v1/admin`. */
export async function registerAdminRoutes(app, { config, db, npm, now }) {
  const { cookieName, secret, ttlHours, secureCookie } = config.session;
  const sessionKey = deriveSessionKey(secret, config.adminPassword);
  const cookieOptions = { path: '/', httpOnly: true, sameSite: 'lax', secure: secureCookie };

  const sessionExpiry = (request) => verifySessionToken(sessionKey, request.cookies[cookieName], now().getTime());

  function hasReleaseToken(request) {
    const token = bearerToken(request.headers.authorization);
    return Boolean(config.releaseToken) && token !== null && safeEqual(token, config.releaseToken);
  }

  // Runs in onRequest, before the body is parsed, so an anonymous caller
  // always gets 401 and never a validation error.
  const requireActor = ({ allowReleaseToken = false } = {}) => async (request, reply) => {
    if (sessionExpiry(request)) request.actor = 'admin';
    else if (allowReleaseToken && hasReleaseToken(request)) request.actor = 'release-token';
    else return sendError(reply, 401, 'UNAUTHENTICATED', 'Sign in to continue.');
  };
  const requireAdmin = requireActor();

  app.decorateRequest('actor', null);
  app.addHook('onSend', async (request, reply, payload) => {
    reply.header('Cache-Control', 'no-store');
    return payload;
  });

  app.post('/login', {
    config: { rateLimit: { max: 5, timeWindow: '1 minute' } },
    schema: { body: loginBody },
  }, async (request, reply) => {
    if (!safeEqual(request.body.password, config.adminPassword)) {
      return sendError(reply, 401, 'INVALID_CREDENTIALS', 'Incorrect password.');
    }
    const maxAge = ttlHours * 3600;
    const expiresAt = now().getTime() + maxAge * 1000;
    reply.setCookie(cookieName, createSessionToken(sessionKey, expiresAt), { ...cookieOptions, maxAge });
    return { ok: true, expiresAt: new Date(expiresAt).toISOString() };
  });

  app.post('/logout', async (request, reply) => {
    reply.clearCookie(cookieName, cookieOptions);
    return { ok: true };
  });

  app.get('/session', async (request) => {
    const expiresAt = sessionExpiry(request);
    return expiresAt
      ? { authenticated: true, expiresAt: new Date(expiresAt).toISOString() }
      : { authenticated: false };
  });

  app.get('/stats', { onRequest: requireAdmin }, async (request) => ({
    ...readStats(db, { days: parseDays(request.query.days), today: utcDay(now()) }),
    npm: await npm.downloads(),
  }));

  app.get('/versions', { onRequest: requireAdmin }, async () => ({
    versions: listVersions(db).map(adminVersion),
  }));

  // The one route CI may call with `Authorization: Bearer <RELEASE_TOKEN>`.
  app.post('/versions', {
    onRequest: requireActor({ allowReleaseToken: true }),
    schema: { body: createBody },
  }, async (request, reply) => {
    const { version } = request.body;
    if (!isSemver(version)) return sendError(reply, 400, 'VALIDATION_ERROR', SEMVER_MESSAGE);
    const { changes, error } = columnChanges(request.body);
    if (error) return sendError(reply, 400, 'VALIDATION_ERROR', error);

    const { actor } = request;
    const timestamp = now().toISOString();
    const { row, created } = transaction(db, () => {
      const existing = getVersion(db, version);
      if (existing) {
        const result = updateVersion(db, existing, changes, timestamp);
        if (result.changed.length > 0) {
          recordAudit(db, {
            action: 'version.update',
            target: version,
            metadata: { actor, changed: result.changed, status: result.row.status, channel: result.row.channel },
            createdAt: timestamp,
          });
        }
        return { row: result.row, created: false };
      }
      const inserted = createVersion(db, {
        version,
        channel: defaultChannel(version),
        // The admin UI starts with a draft; CI registers what it just published.
        status: actor === 'release-token' ? 'published' : 'draft',
        ...changes,
      }, timestamp);
      recordAudit(db, {
        action: 'version.create',
        target: version,
        metadata: { actor, status: inserted.status, channel: inserted.channel },
        createdAt: timestamp,
      });
      return { row: inserted, created: true };
    });
    return reply.code(created ? 201 : 200).send(adminVersion(row));
  });

  app.post('/versions/sync', { onRequest: requireAdmin }, async () => {
    const packument = await npm.packument({ fresh: true });
    if (!packument) return { added: [], updated: [], unreachable: true };

    const timestamp = now().toISOString();
    const added = [];
    const updated = [];
    const channelOf = (version) => {
      if (packument.distTags.next === version) return 'next';
      if (packument.distTags.latest === version) return 'latest';
      return defaultChannel(version);
    };

    transaction(db, () => {
      for (const remote of packument.versions) {
        if (!isSemver(remote.version)) continue;
        const local = getVersion(db, remote.version);
        if (!local) {
          createVersion(db, {
            version: remote.version,
            channel: channelOf(remote.version),
            status: remote.deprecated ? 'deprecated' : 'published',
            published_at: remote.publishedAt ?? timestamp,
            git_sha: remote.gitSha ?? null,
          }, timestamp);
          added.push(remote.version);
        } else if (remote.deprecated && local.status === 'published') {
          updateVersion(db, local, { status: 'deprecated' }, timestamp);
          updated.push(remote.version);
        }
      }
      if (added.length > 0 || updated.length > 0) {
        recordAudit(db, {
          action: 'versions.sync',
          target: npm.packageName ?? config.npmPackage,
          metadata: { actor: 'admin', added, updated },
          createdAt: timestamp,
        });
      }
    });

    return { added: sortNewestFirst(added), updated: sortNewestFirst(updated), unreachable: false };
  });

  app.patch('/versions/:version', {
    onRequest: requireAdmin,
    schema: { body: patchBody },
  }, async (request, reply) => {
    const { version } = request.params;
    const { changes } = columnChanges(request.body);
    const timestamp = now().toISOString();
    const row = transaction(db, () => {
      const existing = getVersion(db, version);
      if (!existing) return null;
      const result = updateVersion(db, existing, changes, timestamp);
      if (result.changed.length > 0) {
        recordAudit(db, {
          action: 'version.update',
          target: version,
          metadata: { actor: 'admin', changed: result.changed, status: result.row.status, channel: result.row.channel },
          createdAt: timestamp,
        });
      }
      return result.row;
    });
    if (!row) return sendError(reply, 404, 'VERSION_NOT_FOUND', 'Version not found.');
    return adminVersion(row);
  });

  app.delete('/versions/:version', { onRequest: requireAdmin }, async (request, reply) => {
    const { version } = request.params;
    const outcome = transaction(db, () => {
      const existing = getVersion(db, version);
      if (!existing) return 'missing';
      if (existing.status !== 'draft') return 'not-draft';
      deleteVersion(db, version);
      recordAudit(db, {
        action: 'version.delete',
        target: version,
        metadata: { actor: 'admin' },
        createdAt: now().toISOString(),
      });
      return 'deleted';
    });
    if (outcome === 'missing') return sendError(reply, 404, 'VERSION_NOT_FOUND', 'Version not found.');
    if (outcome === 'not-draft') {
      return sendError(reply, 409, 'VERSION_NOT_DRAFT', 'Only draft versions can be deleted.');
    }
    return { ok: true };
  });
}
