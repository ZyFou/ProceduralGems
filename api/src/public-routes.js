import { sendError } from './errors.js';
import { cleanPath, hasOptedOut, hostnameOf, isBot, referrerHost, visitorHash } from './privacy.js';
import { isSemver } from './semver.js';
import { insertEvent, utcDay } from './stats.js';
import { PUBLIC_STATUSES, listVersions, publicVersion, resolveHeads } from './versions.js';

const eventBody = {
  type: 'object',
  additionalProperties: false,
  required: ['kind', 'path'],
  properties: {
    kind: { type: 'string', enum: ['pageview', 'event'] },
    name: { type: 'string', pattern: '^[a-z0-9][a-z0-9_.:-]{0,47}$' },
    path: { type: 'string', maxLength: 255, pattern: '^/' },
    referrer: { type: 'string', maxLength: 2048 },
    version: { type: 'string', maxLength: 64 },
  },
  if: { type: 'object', properties: { kind: { const: 'event' } } },
  then: { required: ['name'] },
};

/** Registered with the prefix `/api/v1`. */
export async function registerPublicRoutes(app, { config, db, now }) {
  const ownHosts = new Set(config.frontendOrigins.map(hostnameOf).filter(Boolean));

  const publicVersions = () => listVersions(db).filter((row) => PUBLIC_STATUSES.includes(row.status));
  const cacheBriefly = (reply) => reply.header('Cache-Control', 'public, max-age=60');

  app.get('/versions', async (request, reply) => {
    const rows = publicVersions();
    const { latest, next } = resolveHeads(rows);
    cacheBriefly(reply);
    return {
      latest: latest?.version ?? null,
      next: next?.version ?? null,
      versions: rows.map(publicVersion),
    };
  });

  app.get('/versions/latest', async (request, reply) => {
    const { latest } = resolveHeads(publicVersions());
    if (!latest) return sendError(reply, 404, 'VERSION_NOT_FOUND', 'No version has been published yet.');
    cacheBriefly(reply);
    return publicVersion(latest);
  });

  app.post('/events', {
    config: { rateLimit: { max: 60, timeWindow: '1 minute' } },
    schema: { body: eventBody },
  }, async (request, reply) => {
    const accepted = () => reply.code(202).send({ ok: true });
    const userAgent = request.headers['user-agent'];
    // Bots and visitors who opted out get the same answer, but nothing is stored.
    if (isBot(userAgent) || hasOptedOut(request.headers)) return accepted();

    const { kind, name, path, referrer, version } = request.body;
    const timestamp = now();
    const day = utcDay(timestamp);
    const origin = hostnameOf(request.headers.origin);

    insertEvent(db, {
      kind,
      name: kind === 'pageview' ? 'pageview' : name,
      path: cleanPath(path),
      referrerHost: referrerHost(referrer, origin ? new Set([...ownHosts, origin]) : ownHosts),
      version: isSemver(version) ? version : null,
      visitorHash: visitorHash(config.privacyHashSecret, { ip: request.ip, userAgent, day }),
      day,
      createdAt: timestamp.toISOString(),
    });
    return accepted();
  });
}
