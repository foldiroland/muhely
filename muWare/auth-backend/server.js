import express from 'express';
import cors from 'cors';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import mysql from 'mysql2/promise';

const app = express();
const PORT = 5000;
const JWT_SECRET = 'szuper_titkos_kulcs_123';

const db = await mysql.createPool({
  host: '127.0.0.1',
  user: 'root',
  password: '',
  database: 'react_auth',
});

app.use(cors({ origin: 'http://localhost:5173' }));
app.use(express.json());

// Token ellenőrző middleware védett útvonalakhoz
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

// Összes autó lekérése (legördülőkhöz)
app.get('/api/cars', authenticateToken, async (req, res) => {
  const [cars] = await db.query('SELECT * FROM cars ORDER BY license_plate ASC');
  res.json(cars);
});

// Új autó felvétele
app.post('/api/cars', authenticateToken, async (req, res) => {
  const { license_plate, owner_name, car_model } = req.body;
  try {
    const formattedPlate = license_plate.toUpperCase().trim();
    const [existing] = await db.query('SELECT * FROM cars WHERE license_plate = ?', [formattedPlate]);
    if (existing.length > 0) {
      return res.status(400).json({ message: 'Ez a rendszám már szerepel a rendszerben!' });
    }
    await db.query(
      'INSERT INTO cars (license_plate, owner_name, car_model) VALUES (?, ?, ?)',
      [formattedPlate, owner_name.trim(), car_model.trim()]
    );
    res.status(201).json({ message: 'Autó sikeresen rögzítve!' });
  } catch (err) {
    res.status(500).json({ message: 'Hiba az autó mentésekor!' });
  }
});

// Összes szerelés lekérése az autó adataival együtt
app.get('/api/repairs', authenticateToken, async (req, res) => {
  const [repairs] = await db.query(`
    SELECT 
      repairs.id,
      repairs.repair_type,
      repairs.notes,
      repairs.cost,
      repairs.created_at,
      cars.license_plate,
      cars.owner_name,
      cars.car_model
    FROM repairs
    JOIN cars ON repairs.car_id = cars.id
    ORDER BY repairs.created_at DESC
  `);
  res.json(repairs);
});

// Új szerelés felvétele meglévő autóhoz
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
