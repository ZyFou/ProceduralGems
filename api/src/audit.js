/** Appends one row to `audit_log`. Call it inside the write's transaction. */
export function recordAudit(db, { action, target = null, metadata = null, createdAt }) {
  db.prepare('INSERT INTO audit_log (action, target, metadata, created_at) VALUES (?, ?, ?, ?)')
    .run(action, target, metadata ? JSON.stringify(metadata) : null, createdAt);
}
