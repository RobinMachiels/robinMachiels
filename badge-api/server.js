import express from 'express';
import mysql from 'mysql2/promise';
import bcrypt from 'bcrypt';
import cookieParser from 'cookie-parser';

const app = express();
app.use(express.json());              // body van requests als JSON inlezen
app.use(express.static('public'));    // docs.html en openapi.yaml serveren

// Databaseverbinding (een pool hergebruikt verbindingen)
const db = mysql.createPool({
  host: process.env.DB_HOST,
  port: process.env.DB_PORT,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
});
//Middleware

function auth(req, res, next) {
    const header = req.headers.authorization || '';
    const [type, token] = header.split(' ');
  
    if (!token || type !== 'Bearer' || token !== process.env.API_TOKEN) {
      return res.status(401).json({ error: 'Ongeldig of ontbrekend token' });
    }
    next();
  }

//END Middleware

//helpers
// Maakt een JWT voor een gebruiker. Er wordt niets in de database bewaard.
async function createToken(user) {
  const payload = { id: user.id, email: user.email };
  const token = jwt.sign(payload, process.env.JWT_SECRET, { expiresIn: '1h' });
  return token;
}

// Zoekt het token in de request: eerst in de header, daarna in de cookie.
function getToken(req) {
  const header = req.headers.authorization || '';
  const [type, token] = header.split(' ');
  if (type === 'Bearer' && token) {
    return token;
  }

  if (typeof req.cookies.token === 'string') {
    return req.cookies.token;
  }

  return null;
}

// Controleert de handtekening en de vervaldatum van een JWT.
// Geeft de gebruiker uit het token terug, of null als het token niet geldig is.
async function findUserByToken(token) {
  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    return payload;
  } catch (error) {
    return null;
  }
}


//Endpoints
// Login met cookie: het token zit in een httpOnly cookie
app.post('/login', async (req, res) => {
  const { email, password } = req.body ?? {};

  const user = await checkLogin(email, password);
  if (!user) {
    return res.status(401).json({ error: 'E-mail of wachtwoord is fout' });
  }

  const token = await createToken(user);
  res.cookie('token', token, {
    httpOnly: true,            // JavaScript in de browser kan de cookie niet lezen
    sameSite: 'strict',        // de cookie gaat enkel mee met requests van je eigen site
    maxAge: 60 * 60 * 1000,    // 1 uur, in milliseconden
  });
  res.json({ message: 'Ingelogd' });
});

app.post('/logout', auth, async (req, res) => {
    await db.query('UPDATE users SET token = NULL WHERE id = ?', [req.user.id]);
    res.clearCookie('token');
    res.status(204).end();
  });

//End Endpoints

const port = process.env.PORT || 3000;
app.listen(port, () => {
  console.log(`API draait op http://localhost:${port}`);
});