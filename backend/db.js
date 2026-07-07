import sqlite3 from 'sqlite3';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const dbPath = path.resolve(__dirname, '../datax.db');

// Connect to SQLite Database
const db = new sqlite3.Database(dbPath, (err) => {
  if (err) {
    console.error('Error connecting to SQLite database:', err.message);
  } else {
    console.log('Connected to SQLite database at:', dbPath);
  }
});

// Enable foreign keys
db.run('PRAGMA foreign_keys = ON;');

// Helper to run query returning all rows
export function query(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.all(sql, params, (err, rows) => {
      if (err) reject(err);
      else resolve(rows);
    });
  });
}

// Helper to run insert/update/delete query
export function run(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.run(sql, params, function (err) {
      if (err) reject(err);
      else resolve({ id: this.lastID, changes: this.changes });
    });
  });
}

// Helper to get a single row
export function get(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.get(sql, params, (err, row) => {
      if (err) reject(err);
      else resolve(row);
    });
  });
}

// Database Transaction helper
export function transaction(fn) {
  return new Promise((resolve, reject) => {
    db.serialize(async () => {
      try {
        db.run('BEGIN TRANSACTION;');
        const result = await fn();
        db.run('COMMIT;', (err) => {
          if (err) reject(err);
          else resolve(result);
        });
      } catch (err) {
        db.run('ROLLBACK;');
        reject(err);
      }
    });
  });
}

// Initialize tables
export async function initDb() {
  // Patients Table
  await run(`
    CREATE TABLE IF NOT EXISTS patients (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      birth_date TEXT NOT NULL,
      gender TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
  `);

  // Conditions Table
  await run(`
    CREATE TABLE IF NOT EXISTS conditions (
      id TEXT PRIMARY KEY,
      patient_id TEXT NOT NULL,
      code TEXT NOT NULL,
      display_name TEXT NOT NULL,
      status TEXT NOT NULL,
      onset_date TEXT NOT NULL,
      evidence_source TEXT NOT NULL,
      FOREIGN KEY(patient_id) REFERENCES patients(id) ON DELETE CASCADE
    );
  `);

  // Medications Table
  await run(`
    CREATE TABLE IF NOT EXISTS medications (
      id TEXT PRIMARY KEY,
      patient_id TEXT NOT NULL,
      name TEXT NOT NULL,
      dosage TEXT NOT NULL,
      frequency TEXT NOT NULL,
      status TEXT NOT NULL,
      start_date TEXT NOT NULL,
      evidence_source TEXT NOT NULL,
      FOREIGN KEY(patient_id) REFERENCES patients(id) ON DELETE CASCADE
    );
  `);

  // Allergies Table
  await run(`
    CREATE TABLE IF NOT EXISTS allergies (
      id TEXT PRIMARY KEY,
      patient_id TEXT NOT NULL,
      substance TEXT NOT NULL,
      severity TEXT NOT NULL,
      status TEXT NOT NULL,
      evidence_source TEXT NOT NULL,
      FOREIGN KEY(patient_id) REFERENCES patients(id) ON DELETE CASCADE
    );
  `);

  // Observations Table (Vitals / Notes / Labs)
  await run(`
    CREATE TABLE IF NOT EXISTS observations (
      id TEXT PRIMARY KEY,
      patient_id TEXT NOT NULL,
      category TEXT NOT NULL, -- vital, lab, note
      type TEXT NOT NULL,     -- e.g. Blood Pressure, Heart Rate, Weight, Clinical Note
      value TEXT NOT NULL,    -- raw value or note content
      unit TEXT,              -- e.g. mmHg, bpm, kg (optional)
      date TEXT NOT NULL,
      evidence_source TEXT NOT NULL,
      FOREIGN KEY(patient_id) REFERENCES patients(id) ON DELETE CASCADE
    );
  `);

  // Saved Drafts Table
  await run(`
    CREATE TABLE IF NOT EXISTS drafts (
      id TEXT PRIMARY KEY,
      patient_id TEXT NOT NULL,
      title TEXT NOT NULL,
      content TEXT NOT NULL,
      task TEXT NOT NULL,
      evidence_sources TEXT NOT NULL, -- JSON string representation
      created_at TEXT NOT NULL,
      FOREIGN KEY(patient_id) REFERENCES patients(id) ON DELETE CASCADE
    );
  `);

  console.log('Database tables verified/created successfully.');
}
