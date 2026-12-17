import express from 'express';
import cors from 'cors';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import mysql from 'mysql2/promise';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = 5000;
const JWT_SECRET = 'szuper_titkos_kulcs_123';

const uploadDir = path.join(__dirname, 'uploads');
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
    const ext = path.extname(file.originalname) || '.jpg';
    cb(null, `doc-${uniqueSuffix}${ext}`);
  },
});

const upload = multer({ storage });

const db = await mysql.createPool({
  host: '127.0.0.1',
  user: 'root',
  password: '',
  database: 'react_auth',
});

app.use(cors({ origin: 'http://localhost:5173' }));
app.use(express.json());
app.use('/uploads', express.static(uploadDir));

// Magyar rendszám formázó és ellenőrző segédfüggvény (ASD-123 vagy AA-BB-123)
function normalizeHungarianPlate(raw) {
  const clean = (raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (/^[A-Z]{4}[0-9]{3}$/.test(clean)) {
    return `${clean.slice(0, 2)}-${clean.slice(2, 4)}-${clean.slice(4, 7)}`;
  }
  if (/^[A-Z]{3}[0-9]{3}$/.test(clean)) {
    return `${clean.slice(0, 3)}-${clean.slice(3, 6)}`;
  }
  return null;
}

const authenticateToken = (req, res, next) => {
  const authHeader = req.headers.authorization;
  if (!authHeader) return res.status(401).json({ message: 'Nincs token!' });

  const token = authHeader.split(' ')[1];
  try {
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch (err) {
    res.status(403).json({ message: 'Érvénytelen vagy lejárt token!' });
  }
};

// --- AUTH VÉGPONTOK ---

app.post('/api/register', async (req, res) => {
  const { username, email, password } = req.body;
  try {
    const [existingUsers] = await db.query('SELECT * FROM users WHERE email = ?', [email]);
    if (existingUsers.length > 0) {
      return res.status(400).json({ message: 'Ez az email cím már foglalt!' });
    }
    const hashedPassword = await bcrypt.hash(password, 10);
    await db.query('INSERT INTO users (username, email, password) VALUES (?, ?, ?)', [username, email, hashedPassword]);
    res.status(201).json({ message: 'Sikeres regisztráció!' });
  } catch (err) {
    res.status(500).json({ message: 'Szerver hiba!' });
  }
});

app.post('/api/login', async (req, res) => {
  const { email, password } = req.body;
  try {
    const [users] = await db.query('SELECT * FROM users WHERE email = ?', [email]);
    const user = users[0];
    if (!user || !(await bcrypt.compare(password, user.password))) {
      return res.status(400).json({ message: 'Hibás email vagy jelszó!' });
    }
    const token = jwt.sign({ id: user.id, email: user.email }, JWT_SECRET, { expiresIn: '2h' });
    res.json({ token, username: user.username });
  } catch (err) {
    res.status(500).json({ message: 'Szerver hiba!' });
  }
});

app.get('/api/profile', authenticateToken, async (req, res) => {
  const [users] = await db.query('SELECT id, username, email FROM users WHERE id = ?', [req.user.id]);
  res.json({ user: users[0] });
});

// --- AUTÓK ÉS SZERELÉSEK VÉGPONTOK ---

app.get('/api/cars', authenticateToken, async (req, res) => {
  const [cars] = await db.query('SELECT * FROM cars ORDER BY license_plate ASC');
  res.json(cars);
});

app.post('/api/cars', authenticateToken, upload.array('documents', 10), async (req, res) => {
  const { license_plate, owner_name, car_model } = req.body;
  try {
    const formattedPlate = normalizeHungarianPlate(license_plate);
    if (!formattedPlate) {
      if (req.files) {
        req.files.forEach((f) => fs.unlinkSync(f.path));
      }
      return res.status(400).json({
        message: 'Érvénytelen magyar rendszám formátum! (Pl. ASD-123 vagy AA-BB-123)',
      });
    }

    const [existing] = await db.query('SELECT * FROM cars WHERE license_plate = ?', [formattedPlate]);
    if (existing.length > 0) {
      if (req.files) {
        req.files.forEach((f) => fs.unlinkSync(f.path));
      }
      return res.status(400).json({ message: 'Ez a rendszám már szerepel a rendszerben!' });
    }

    const [result] = await db.query(
      'INSERT INTO cars (license_plate, owner_name, car_model) VALUES (?, ?, ?)',
      [formattedPlate, owner_name.trim(), car_model.trim()]
    );
    const newCarId = result.insertId;

    if (req.files && req.files.length > 0) {
      for (const file of req.files) {
        const relativePath = `/uploads/${file.filename}`;
        await db.query(
          'INSERT INTO car_documents (car_id, file_path) VALUES (?, ?)',
          [newCarId, relativePath]
        );
      }
    }

    res.status(201).json({ message: 'Autó és dokumentumok sikeresen rögzítve!' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Hiba az autó mentésekor!' });
  }
});

// Utólagos dokumentumok feltöltése meglévő autóhoz
app.post('/api/cars/:id/documents', authenticateToken, upload.array('documents', 10), async (req, res) => {
  const carId = req.params.id;
  try {
    const [cars] = await db.query('SELECT id FROM cars WHERE id = ?', [carId]);
    if (cars.length === 0) {
      if (req.files) {
        req.files.forEach((f) => fs.unlinkSync(f.path));
      }
      return res.status(404).json({ message: 'Az autó nem található!' });
    }

    if (!req.files || req.files.length === 0) {
      return res.status(400).json({ message: 'Nem választottál ki egyetlen képet sem!' });
    }

    for (const file of req.files) {
      const relativePath = `/uploads/${file.filename}`;
      await db.query(
        'INSERT INTO car_documents (car_id, file_path) VALUES (?, ?)',
        [carId, relativePath]
      );
    }

    res.status(201).json({ message: 'Dokumentumok sikeresen hozzáadva!' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Hiba a dokumentumok mentésekor!' });
  }
});

app.get('/api/repairs', authenticateToken, async (req, res) => {
  try {
    const [repairs] = await db.query(`
      SELECT 
        repairs.id,
        cars.id AS car_id,
        repairs.repair_type,
        repairs.notes,
        repairs.cost,
        repairs.created_at,
        cars.license_plate,
        cars.owner_name,
        cars.car_model
      FROM cars
      LEFT JOIN repairs ON repairs.car_id = cars.id
      ORDER BY COALESCE(repairs.created_at, cars.created_at) DESC
    `);

    const [docs] = await db.query('SELECT * FROM car_documents');

    const repairsWithDocs = repairs.map((repair) => ({
      ...repair,
      documents: docs.filter((doc) => doc.car_id === repair.car_id),
    }));

    res.json(repairsWithDocs);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Hiba a szerelések lekérésekor!' });
  }
});

app.post('/api/repairs', authenticateToken, async (req, res) => {
  const { car_id, repair_type, notes, cost } = req.body;
  try {
    await db.query(
      'INSERT INTO repairs (car_id, repair_type, notes, cost) VALUES (?, ?, ?, ?)',
      [car_id, repair_type, notes, Number(cost)]
    );
    res.status(201).json({ message: 'Szerelés sikeresen rögzítve!' });
  } catch (err) {
    res.status(500).json({ message: 'Hiba a szerelés mentésekor!' });
  }
});

app.listen(PORT, () => {
  console.log(`Szerver fut: http://localhost:${PORT}`);
});
