const express = require("express");
const path = require("path");
const { Pool } = require("pg");

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname)));

const PORT = process.env.PORT || 3000;
const pool = process.env.DATABASE_URL
  ? new Pool({
      connectionString: process.env.DATABASE_URL,
      ssl: { rejectUnauthorized: false }
    })
  : null;

async function initDb() {
  if (!pool) return;
  await pool.query(`
    CREATE TABLE IF NOT EXISTS posts (
      id SERIAL PRIMARY KEY,
      platform TEXT NOT NULL,
      caption TEXT NOT NULL,
      scheduled_for TEXT,
      status TEXT NOT NULL DEFAULT 'pending_approval',
      created_at TIMESTAMP DEFAULT NOW()
    );
  `);
}

app.get("/health", async (req, res) => {
  if (!pool) {
    return res.json({ status: "ok", service: "socialpilot-ai", db: "not_configured" });
  }
  try {
    await pool.query("SELECT 1");
    res.json({ status: "ok", service: "socialpilot-ai", db: "connected" });
  } catch (err) {
    res.status(500).json({ status: "error", service: "socialpilot-ai", db: "disconnected" });
  }
});

app.get("/api/posts", async (req, res) => {
  if (!pool) return res.status(503).json({ error: "Database not configured" });
  const result = await pool.query("SELECT * FROM posts ORDER BY id DESC");
  res.json(result.rows);
});

app.post("/api/posts", async (req, res) => {
  if (!pool) return res.status(503).json({ error: "Database not configured" });
  const { platform = "facebook", caption = "", scheduled_for = null } = req.body || {};
  const result = await pool.query(
    `INSERT INTO posts (platform, caption, scheduled_for, status)
     VALUES ($1, $2, $3, 'pending_approval') RETURNING *`,
    [platform, caption, scheduled_for]
  );
  res.status(201).json(result.rows[0]);
});

app.post("/api/posts/:id/approve", async (req, res) => {
  if (!pool) return res.status(503).json({ error: "Database not configured" });
  const id = Number(req.params.id);
  const result = await pool.query(
    `UPDATE posts SET status = 'approved_for_publish' WHERE id = $1 RETURNING *`,
    [id]
  );
  if (!result.rows.length) return res.status(404).json({ error: "Post not found" });
  res.json(result.rows[0]);
});

initDb()
  .then(() => {
    app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
  })
  .catch((err) => {
    console.error("DB init error:", err);
    app.listen(PORT, () => console.log(`Server running on port ${PORT} without DB init`));
  });

