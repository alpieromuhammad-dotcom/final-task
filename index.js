const express = require("express");
const session = require("express-session");
const bcrypt = require("bcrypt");
const path = require("path");
const hbs = require("hbs");
const multer = require("multer");
const pool = require("./db");
const fs = require("fs");

const app = express();
const PORT = 3000;

// Middleware
app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(session({
  secret: "rahasia_login",
  resave: false,
  saveUninitialized: true,
}));

// === Middleware proteksi login ===
function requireLogin(req, res, next) {
    if (!req.session.user) {
        req.session.error = "Silakan login terlebih dahulu!";
        return res.redirect("/login");
    }
    next();
}
// Public folder
app.use(express.static(path.join(__dirname, "public")));

// Pastikan folder uploads ada
const uploadDir = path.join(__dirname, "public/uploads");
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

// View Engine
app.set("view engine", "hbs");
app.set("views", path.join(__dirname, "views"));

// Helper HBS
hbs.registerHelper("splitLines", function (text) {
  if (!text) return [];
  return text
    .split("\n")
    .map(line => line.trim())
    .filter(line => line.length > 0);
});

// Middleware agar user bisa diakses dari semua view
app.use((req, res, next) => {
  res.locals.user = req.session.user || null;
  next();
});

// Konfigurasi Multer
const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, "public/uploads/");
  },
  filename: function (req, file, cb) {
    cb(null, Date.now() + "-" + file.originalname);
  },
});
const upload = multer({ storage });

// ROUTES

// 🏠 Home Page
app.get("/", async (req, res) => {
  try {
    const projectResult = await pool.query("SELECT * FROM projects ORDER BY id ASC");
    const experienceResult = await pool.query("SELECT * FROM experiences ORDER BY id DESC");

    res.render("home", {
      title: "My Portfolio",
      projects: projectResult.rows,
      experiences: experienceResult.rows,
      user: req.session.user,
    });
  } catch (err) {
    console.error("Error fetching data:", err);
    res.send("Error fetching data");
  }
});

// === LOGIN ===
app.get("/login", (req, res) => {
  res.render("login", { title: "Silahkan Login", error: req.session.error });
  req.session.error = null;
});

app.post("/login", async (req, res) => {
  try {
    const { email, password } = req.body;

    const result = await pool.query("SELECT * FROM users WHERE email = $1", [email]);
    const user = result.rows[0];

    if (!user) {
      req.session.error = "Email tidak ditemukan!";
      return res.redirect("/login");
    }

    // sementara: kalau password belum di-hash
    const isMatch = password === user.password;

    if (!isMatch) {
      req.session.error = "Password salah!";
      return res.redirect("/login");
    }

    // simpan user ke session
    req.session.user = {
      id: user.id,
      name: user.name,
      email: user.email,
    };

    res.redirect("/");
  } catch (err) {
    console.error("❌ Gagal login:", err);
    req.session.error = "Terjadi kesalahan pada server!";
    res.redirect("/login");
  }
});

app.get("/logout", (req, res) => {
  req.session.destroy((err) => {
    if (err) console.error(err);
    res.redirect("/login");
  });
});

app.get("/delete-experience/:id", requireLogin, async (req, res) => {
  try {
    const { id } = req.params;
    await pool.query("DELETE FROM experiences WHERE id = $1", [id]);
    console.log(`✅ Experience ${id} berhasil dihapus!`);
    res.redirect("/");
  } catch (err) {
    console.error("❌ Error deleting experience:", err);
    res.status(500).send("Error deleting experience");
  }
});

app.post("/edit-project/:id", upload.single("image"), requireLogin, async (req, res) => {
  try {
    const { id } = req.params;
    const { name, desc, tech_stack } = req.body;

    // ambil data lama
    const result = await pool.query("SELECT image FROM projects WHERE id=$1", [id]);
    let oldImage = result.rows[0].image;

    // default pakai gambar lama
    let image = oldImage;
    if (req.file) { // kalau ada file baru
      // hapus file lama
      if (oldImage) {
        const imagePath = path.join(__dirname, "public", oldImage);
        if (fs.existsSync(imagePath)) fs.unlinkSync(imagePath);
      }
      image = `/uploads/${req.file.filename}`; // pakai gambar baru
    }

    // tech stack
    let processedTechStack = Array.isArray(tech_stack) ? tech_stack.join(", ") : tech_stack;

    // update database
    await pool.query(
      'UPDATE projects SET name=$1, "desc"=$2, tech_stack=$3, image=$4 WHERE id=$5',
      [name, desc, processedTechStack, image, id]
    );

    res.redirect("/");
  } catch (err) {
    console.error(err);
    res.status(500).send("Error updating project");
  }
});


// ================== EXPERIENCES ==================
app.get("/add-experiences", requireLogin, (req, res) => {
  res.render("add-experiences", { title: "Tambah Experience" });
});

app.post("/add-experiences", async (req, res) => {
  try {
    const { position, company, period, desc } = req.body;
    const result = await pool.query('SELECT MAX(id) as max_id FROM experiences');
    const nextId = (result.rows[0].max_id || 0) + 1;

    await pool.query(
      'INSERT INTO experiences (id, "position", "company", "period", "desc") VALUES ($1, $2, $3, $4, $5)',
      [nextId, position, company, period, desc]
    );

    console.log("✅ Experience berhasil ditambahkan!");
    res.redirect("/");
  } catch (err) {
    console.error("❌ Error adding experience:", err);
    res.status(500).send(`Error adding experience: ${err.message}`);
  }
});

// ================== PROJECTS ==================
app.get("/add-projects",requireLogin, (req, res) => {
  res.render("add-projects", { title: "Tambah Project" });
});

app.post("/add-projects", upload.single("image"), async (req, res) => {
  try {
    const { name, desc, tech_stack } = req.body;
    const image = req.file ? `/uploads/${req.file.filename}` : null;

    let processedTechStack = "";
    if (Array.isArray(tech_stack)) {
      processedTechStack = tech_stack.join(", ");
    } else if (typeof tech_stack === "string") {
      processedTechStack = tech_stack;
    }

    const result = await pool.query("SELECT MAX(id) AS max_id FROM projects");
    const nextId = (result.rows[0].max_id || 0) + 1;

    await pool.query(
      'INSERT INTO projects (id, name, "desc", tech_stack, image) VALUES ($1, $2, $3, $4, $5)',
      [nextId, name, desc, processedTechStack, image]
    );

    console.log("✅ Project berhasil ditambahkan:", name);
    res.redirect("/");
  } catch (err) {
    console.error("❌ Error adding project:", err);
    res.status(500).send(`Error adding project: ${err.message}`);
  }
});

// === Start Server ===
app.listen(PORT, () => {
  console.log(`🚀 Server running at http://localhost:${PORT}`);
});
