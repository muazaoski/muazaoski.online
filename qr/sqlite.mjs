import { DatabaseSync } from 'node:sqlite'

export function openLinks(path) {
  const db = new DatabaseSync(path)
  db.exec(`
    CREATE TABLE IF NOT EXISTS links (
      id TEXT PRIMARY KEY, url TEXT NOT NULL, expires TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS links_expiry ON links(expires);
  `)
  const insert = db.prepare('INSERT INTO links (id,url,expires) VALUES (?,?,?)')
  const lookup = db.prepare('SELECT url,expires FROM links WHERE id=?')
  const purge = db.prepare('DELETE FROM links WHERE expires<=?')
  return {
    set: (id, { url, expires }) => insert.run(id, url, expires),
    get: id => lookup.get(id),
    purge: now => purge.run(now.toISOString()),
    close: () => db.close()
  }
}
