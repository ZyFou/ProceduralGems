// Query helpers for the `events` table: inserts, the admin stats report, and
// the retention sweep.

const DAY_MS = 86_400_000;

/** UTC calendar day of a Date, as YYYY-MM-DD. */
export const utcDay = (date) => date.toISOString().slice(0, 10);

export const addDays = (day, amount) => utcDay(new Date(Date.parse(`${day}T00:00:00.000Z`) + amount * DAY_MS));

export function insertEvent(db, { kind, name, path, referrerHost = null, version = null, visitorHash, day, createdAt }) {
  db.prepare(
    `INSERT INTO events (kind, name, path, referrer_host, version, visitor_hash, day, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(kind, name, path, referrerHost, version, visitorHash, day, createdAt);
}

const count = (value) => Number(value ?? 0);

function dailyRows(db, since, until) {
  return db.prepare(
    `SELECT day,
            SUM(kind = 'pageview') AS views,
            SUM(kind = 'event') AS events,
            COUNT(DISTINCT visitor_hash) AS visitors
       FROM events
      WHERE day BETWEEN ? AND ?
      GROUP BY day`,
  ).all(since, until).map((row) => ({
    day: row.day,
    views: count(row.views),
    visitors: count(row.visitors),
    events: count(row.events),
  }));
}

const sum = (rows) => rows.reduce(
  (totals, row) => ({
    views: totals.views + row.views,
    visitors: totals.visitors + row.visitors,
    events: totals.events + row.events,
  }),
  { views: 0, visitors: 0, events: 0 },
);

/**
 * Usage report for the last `days` UTC days, today included. `visitors` is the
 * number of distinct visitor hashes per day, summed; because the hash rotates
 * daily, someone who returns on another day counts again.
 */
export function readStats(db, { days, today }) {
  const since = addDays(today, -(days - 1));
  const byDay = new Map(dailyRows(db, since, today).map((row) => [row.day, row]));
  const series = Array.from({ length: days }, (_, index) => {
    const day = addDays(since, index);
    return byDay.get(day) ?? { day, views: 0, visitors: 0, events: 0 };
  });

  const range = [since, today];
  const topPaths = db.prepare(
    `SELECT path, COUNT(*) AS views FROM events
      WHERE kind = 'pageview' AND day BETWEEN ? AND ?
      GROUP BY path ORDER BY views DESC, path ASC LIMIT 10`,
  ).all(...range);
  const topReferrers = db.prepare(
    `SELECT referrer_host AS host, COUNT(*) AS views FROM events
      WHERE kind = 'pageview' AND referrer_host IS NOT NULL AND day BETWEEN ? AND ?
      GROUP BY referrer_host ORDER BY views DESC, host ASC LIMIT 10`,
  ).all(...range);
  const events = db.prepare(
    `SELECT name, COUNT(*) AS count FROM events
      WHERE kind = 'event' AND day BETWEEN ? AND ?
      GROUP BY name ORDER BY count DESC, name ASC LIMIT 20`,
  ).all(...range);
  const siteVersions = db.prepare(
    `SELECT version, COUNT(*) AS views FROM events
      WHERE kind = 'pageview' AND version IS NOT NULL AND day BETWEEN ? AND ?
      GROUP BY version ORDER BY views DESC, version ASC LIMIT 20`,
  ).all(...range);

  return {
    days,
    since,
    totals: sum(series),
    previous: sum(dailyRows(db, addDays(since, -days), addDays(since, -1))),
    series,
    topPaths: topPaths.map((row) => ({ path: row.path, views: count(row.views) })),
    topReferrers: topReferrers.map((row) => ({ host: row.host, views: count(row.views) })),
    events: events.map((row) => ({ name: row.name, count: count(row.count) })),
    siteVersions: siteVersions.map((row) => ({ version: row.version, views: count(row.views) })),
  };
}

/** Deletes events older than the retention window. Returns how many went. */
export function purgeExpiredEvents(db, { retentionDays, today }) {
  const result = db.prepare('DELETE FROM events WHERE day < ?').run(addDays(today, -retentionDays));
  return Number(result.changes);
}

/** Sweeps once now and then every 24 hours. Returns a function that stops it. */
export function startRetentionSweep({ db, retentionDays, log, now = () => new Date(), intervalMs = DAY_MS }) {
  const sweep = () => {
    try {
      const removed = purgeExpiredEvents(db, { retentionDays, today: utcDay(now()) });
      if (removed > 0) log.info({ removed, retentionDays }, 'expired events removed');
    } catch (error) {
      log.error({ err: error }, 'event retention sweep failed');
    }
  };
  sweep();
  const timer = setInterval(sweep, intervalMs);
  timer.unref();
  return () => clearInterval(timer);
}
