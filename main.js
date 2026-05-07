const express = require('express');
const multer = require('multer');
const { v4: uuidv4 } = require('uuid');
const path = require('path');
const fs = require('fs');
const { Pool } = require('pg');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 3000;

// Підключення до PostgreSQL
const pool = new Pool({
  host: process.env.DB_HOST,
  port: process.env.DB_PORT,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
});

const UPLOAD_DIR = process.env.UPLOAD_DIR || './uploads';
if (!fs.existsSync(UPLOAD_DIR)) {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, UPLOAD_DIR),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname);
    cb(null, `${uuidv4()}${ext}`);
  },
});
const upload = multer({ storage });

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(__dirname)); 
app.use('/uploads', express.static(UPLOAD_DIR));

const getPhotoUrl = (photoPath) => {
  if (!photoPath) return null;
  return `http://localhost:${PORT}${photoPath}`;
};

// 1. POST /register – створення нової речі
app.post('/register', upload.single('photo'), async (req, res) => {
  const { inventory_name, description } = req.body;
  if (!inventory_name) {
    return res.status(400).json({ error: 'Name is required' });
  }
  const id = uuidv4();
  const photoPath = req.file ? `/uploads/${req.file.filename}` : null;
  try {
    await pool.query(
      'INSERT INTO inventories (id, name, description, photo_path) VALUES ($1, $2, $3, $4)',
      [id, inventory_name, description || '', photoPath]
    );
    res.status(201).json({ message: 'Created', id });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Database error' });
  }
});

// 2. GET /inventory – список всіх речей
app.get('/inventory', async (req, res) => {
  try {
    const result = await pool.query('SELECT id, name, description, photo_path FROM inventories');
    const items = result.rows.map(row => ({
      id: row.id,
      name: row.name,
      description: row.description,
      photoUrl: getPhotoUrl(row.photo_path),
    }));
    res.json(items);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Database error' });
  }
});

// 3. GET /inventory/:id – одна річ
app.get('/inventory/:id', async (req, res) => {
  const { id } = req.params;
  try {
    const result = await pool.query('SELECT id, name, description, photo_path FROM inventories WHERE id = $1', [id]);
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Not found' });
    }
    const row = result.rows[0];
    res.json({
      id: row.id,
      name: row.name,
      description: row.description,
      photoUrl: getPhotoUrl(row.photo_path),
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Database error' });
  }
});

// 4. PUT /inventory/:id – оновлення назви/опису
app.put('/inventory/:id', async (req, res) => {
  const { id } = req.params;
  const { name, description } = req.body;
  try {
    const result = await pool.query('SELECT * FROM inventories WHERE id = $1', [id]);
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Not found' });
    }
    let updateQuery = 'UPDATE inventories SET ';
    const updates = [];
    const values = [];
    if (name !== undefined) {
      updates.push('name = $' + (values.length + 1));
      values.push(name);
    }
    if (description !== undefined) {
      updates.push('description = $' + (values.length + 1));
      values.push(description);
    }
    if (updates.length === 0) {
      return res.status(400).json({ error: 'No fields to update' });
    }
    updateQuery += updates.join(', ') + ' WHERE id = $' + (values.length + 1);
    values.push(id);
    await pool.query(updateQuery, values);
    res.status(200).json({ message: 'Updated' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Database error' });
  }
});

// 5. GET /inventory/:id/photo – отримати фото
app.get('/inventory/:id/photo', async (req, res) => {
  const { id } = req.params;
  try {
    const result = await pool.query('SELECT photo_path FROM inventories WHERE id = $1', [id]);
    if (result.rows.length === 0 || !result.rows[0].photo_path) {
      return res.status(404).json({ error: 'Photo not found' });
    }
    const filePath = path.join(UPLOAD_DIR, path.basename(result.rows[0].photo_path));
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ error: 'File missing' });
    }
    res.sendFile(filePath);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Database error' });
  }
});

// 6. PUT /inventory/:id/photo – оновити фото
app.put('/inventory/:id/photo', upload.single('photo'), async (req, res) => {
  const { id } = req.params;
  if (!req.file) {
    return res.status(400).json({ error: 'Photo file is required' });
  }
  try {
    const result = await pool.query('SELECT photo_path FROM inventories WHERE id = $1', [id]);
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Inventory not found' });
    }
    const oldPath = result.rows[0].photo_path;
    if (oldPath) {
      const fullPath = path.join(UPLOAD_DIR, path.basename(oldPath));
      if (fs.existsSync(fullPath)) fs.unlinkSync(fullPath);
    }
    const newPhotoPath = `/uploads/${req.file.filename}`;
    await pool.query('UPDATE inventories SET photo_path = $1 WHERE id = $2', [newPhotoPath, id]);
    res.status(200).json({ message: 'Photo updated' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Database error' });
  }
});

// 7. DELETE /inventory/:id
app.delete('/inventory/:id', async (req, res) => {
  const { id } = req.params;
  try {
    const result = await pool.query('SELECT photo_path FROM inventories WHERE id = $1', [id]);
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Not found' });
    }
    const photoPath = result.rows[0].photo_path;
    if (photoPath) {
      const fullPath = path.join(UPLOAD_DIR, path.basename(photoPath));
      if (fs.existsSync(fullPath)) fs.unlinkSync(fullPath);
    }
    await pool.query('DELETE FROM inventories WHERE id = $1', [id]);
    res.status(200).json({ message: 'Deleted' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Database error' });
  }
});

// 8. POST /search
app.post('/search', async (req, res) => {
  const { id, has_photo } = req.body;
  try {
    const result = await pool.query('SELECT id, name, description, photo_path FROM inventories WHERE id = $1', [id]);
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Not found' });
    }
    const item = result.rows[0];
    let description = item.description;
    if (has_photo === 'on' || has_photo === 'true') {
      const photoLink = `http://localhost:${PORT}${item.photo_path || ''}`;
      description += ` (Photo: ${photoLink})`;
    }
    res.json({ id: item.id, name: item.name, description });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Database error' });
  }
});

app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});
