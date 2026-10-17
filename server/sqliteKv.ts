import { Database } from 'bun:sqlite';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import type { KvStore } from './core/hub';

/** Mundo das salas num arquivo SQLite em `dir` (na Railway, o volume montado em `DATA_DIR`). */
export function sqliteKv(dir: string): KvStore & { close(): void } {
  mkdirSync(dir, { recursive: true });
  const db = new Database(join(dir, 'mar.sqlite'), { create: true });
  db.exec('PRAGMA journal_mode = WAL');
  db.exec('CREATE TABLE IF NOT EXISTS room_data (room TEXT NOT NULL, key TEXT NOT NULL, value TEXT NOT NULL, PRIMARY KEY (room, key))');
  const get = db.query('SELECT value FROM room_data WHERE room = ? AND key = ?');
  const put = db.query(
    'INSERT INTO room_data (room, key, value) VALUES (?, ?, ?) ON CONFLICT (room, key) DO UPDATE SET value = excluded.value'
  );
  return {
    get: (room, key) => (get.get(room, key) as { value: string } | null)?.value,
    put: (room, key, value) => void put.run(room, key, value),
    close: () => db.close(),
  };
}
