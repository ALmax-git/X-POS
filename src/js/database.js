import Database from "@tauri-apps/plugin-sql";

let db = null;

export async function initDatabase() {
  if (db) {
    return db;
  }

  db = await Database.load("sqlite:pos.db");

  await db.execute(`
        CREATE TABLE IF NOT EXISTS offline_queue (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            data TEXT NOT NULL,
            created_at TEXT DEFAULT CURRENT_TIMESTAMP
        )
    `);

  return db;
}
