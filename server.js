const express = require('express');
const cors = require('cors');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const { MongoClient } = require('mongodb');

const PORT = 3000;
const MONGO_URL = 'mongodb://localhost:27017';
const DB_NAME = 'tarsasjatek';
const JWT_SECRET = 'beadando-titkos-kulcs';

const app = express();
app.use(cors());
app.use(express.json());

let users, games;

// Bejelentkezés: név + jelszó
app.post('/api/login', async (req, res) => {
  const { username, password } = req.body;
  const user = await users.findOne({ username });
  if (!user || !(await bcrypt.compare(password || '', user.passwordHash))) {
    return res.status(401).json({ message: 'Hibás felhasználónév vagy jelszó.' });
  }
  const token = jwt.sign({ username }, JWT_SECRET, { expiresIn: '2h' });
  res.json({ token });
});


function auth(req, res, next) {
  const header = req.headers.authorization || '';
  try {
    req.user = jwt.verify(header.replace('Bearer ', ''), JWT_SECRET);
    next();
  } catch {
    res.status(401).json({ message: 'Nincs bejelentkezve.' });
  }
}

// Adatok ellenőrzése mentés előtt
function validate(g) {
  const isInt = (v, min, max = Infinity) => Number.isInteger(v) && v >= min && v <= max;
  if (typeof g.name !== 'string' || g.name.trim().length < 2) return 'A név legalább 2 karakter legyen.';
  if (typeof g.publisher !== 'string' || !g.publisher.trim()) return 'A kiadó megadása kötelező.';
  if (!isInt(g.minPlayers, 1, 20) || !isInt(g.maxPlayers, 1, 20)) return 'A játékosszám 1 és 20 közötti egész szám legyen.';
  if (g.minPlayers > g.maxPlayers) return 'A minimum játékosszám nem lehet nagyobb a maximumnál.';
  if (!isInt(g.playTime, 1)) return 'A játékidő pozitív egész szám legyen.';
  if (typeof g.price !== 'number' || !(g.price >= 0)) return 'Az ár nem lehet negatív szám.';
  return null;
}

app.get('/api/games', auth, async (req, res) => {
  res.json(await games.find().sort({ name: 1 }).toArray());
});

app.post('/api/games', auth, async (req, res) => {
  const error = validate(req.body);
  if (error) return res.status(400).json({ message: error });

  const game = {
    name: req.body.name.trim(),
    publisher: req.body.publisher.trim(),
    minPlayers: req.body.minPlayers,
    maxPlayers: req.body.maxPlayers,
    playTime: req.body.playTime,
    price: req.body.price,
  };

  // Csak akkor vesszük fel, ha még nincs ilyen nevű játék
  const exists = await games.findOne({
    name: { $regex: `^${game.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, $options: 'i' },
  });
  if (exists) return res.status(409).json({ message: 'Ilyen nevű társasjáték már szerepel a listában.' });

  await games.insertOne(game);
  res.status(201).json(game);
});

async function start() {
  const client = await MongoClient.connect(MONGO_URL);
  const db = client.db(DB_NAME);
  users = db.collection('users');
  games = db.collection('games');

  // Első indításkor létrehozzuk a belépéshez használható felhasználót
  if ((await users.countDocuments({ username: 'admin' })) === 0) {
    await users.insertOne({ username: 'admin', passwordHash: await bcrypt.hash('admin123', 10) });
    console.log('Alap felhasználó létrehozva: admin / admin123');
  }

  app.listen(PORT, () => console.log(`Szerver fut: http://localhost:${PORT}`));
}

start().catch((err) => {
  console.error('Nem sikerült csatlakozni a MongoDB-hez:', err.message);
  process.exit(1);
});
