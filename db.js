const { Pool } = require("pg");

const pool = new Pool({
  host: "localhost",
  user: "postgres",      // ubah sesuai user PostgreSQL kamu
  password: "admin",     // ubah sesuai password kamu
  database: "portofolio", // ubah sesuai nama DB kamu
  port: 5432,
});

// Tes koneksi
pool.connect()
  .then(() => console.log("✅ Koneksi ke PostgreSQL berhasil"))
  .catch(err => console.error("❌ Gagal koneksi ke PostgreSQL:", err));

module.exports = pool;
