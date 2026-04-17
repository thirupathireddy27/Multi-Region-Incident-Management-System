const { Pool } = require('pg');

const pool = new Pool({
  host: process.env.DB_HOST,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  port: 5432,
});

async function initDB() {
  const query = `
    CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
    CREATE TABLE IF NOT EXISTS incidents (
      id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
      title VARCHAR(255) NOT NULL,
      description TEXT,
      status VARCHAR(50) NOT NULL,
      severity VARCHAR(50) NOT NULL,
      assigned_team VARCHAR(100),
      vector_clock JSONB NOT NULL,
      version_conflict BOOLEAN NOT NULL DEFAULT false,
      updated_at TIMESTAMP NOT NULL DEFAULT NOW()
    );
  `;
  try {
    await pool.query(query);
    console.log('Database schema initialized.');
  } catch (err) {
    console.error('Error initializing schema:', err);
    process.exit(1);
  }
}

module.exports = {
  query: (text, params) => pool.query(text, params),
  initDB,
};
