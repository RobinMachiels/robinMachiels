import express from 'express';
import mysql from 'mysql2/promise';
import bcrypt from 'bcrypt';
import cookieParser from 'cookie-parser';
import jwt from 'jsonwebtoken';
import swaggerUi from 'swagger-ui-express';
import cors from 'cors';
import { readFileSync } from 'fs';

const openapiSpec = JSON.parse(
  readFileSync(new URL('./openapi.json', import.meta.url), 'utf8')
);

const app = express();
app.use(express.json());
app.use(cookieParser());
app.use(cors({ origin: process.env.CORS_ORIGIN }));
app.use(express.static('public'));
app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(openapiSpec));
app.get('/api-docs.json', (req, res) => res.json(openapiSpec));

const db = mysql.createPool({
  host: process.env.DB_HOST,
  port: process.env.DB_PORT,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
});

const ROLES = {
  SUPERADMIN: 'Superadmin',
  NOC_ADMIN: 'NOC admins',
  SECURITY: 'Security',
  CLIENT: 'Clients',
  BADGEHOLDER: 'Badgeholders',
};

// --- Helpers ---

function createToken(user) {
  const payload = { id: user.id, email: user.email, role: user.role };
  return jwt.sign(payload, process.env.JWT_SECRET, { expiresIn: '1h' });
}

function getToken(req) {
  const header = req.headers.authorization || '';
  const [type, token] = header.split(' ');
  if (type === 'Bearer' && token) {
    return token;
  }
  if (typeof req.cookies?.token === 'string') {
    return req.cookies.token;
  }
  return null;
}

async function getClientByUserId(userId) {
  const [rows] = await db.query('SELECT * FROM clients WHERE user_id = ?', [userId]);
  return rows[0] || null;
}

async function getBadgeholderByUserId(userId) {
  const [rows] = await db.query('SELECT * FROM badgeholders WHERE user_id = ?', [userId]);
  return rows[0] || null;
}

// --- Middleware ---

async function authenticate(req, res, next) {
  const token = getToken(req);
  if (!token) {
    return res.status(401).json({ error: 'Ontbrekend token' });
  }

  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    const [rows] = await db.query(
      'SELECT id, name, email, role FROM users WHERE id = ?',
      [payload.id]
    );
    if (!rows[0]) {
      return res.status(401).json({ error: 'Gebruiker niet gevonden' });
    }
    req.user = rows[0];
    next();
  } catch {
    return res.status(401).json({ error: 'Ongeldig of verlopen token' });
  }
}

function authorize(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user || !allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ error: 'Onvoldoende rechten' });
    }
    next();
  };
}

// --- Auth Endpoints ---

app.post('/login', async (req, res) => {
  const { email, password } = req.body ?? {};
  if (!email || !password) {
    return res.status(400).json({ error: 'E-mail en wachtwoord zijn verplicht' });
  }

  const [rows] = await db.query('SELECT * FROM users WHERE email = ?', [email]);
  const user = rows[0];
  if (!user || !(await bcrypt.compare(password, user.password))) {
    return res.status(401).json({ error: 'E-mail of wachtwoord is fout' });
  }

  const token = createToken(user);
  res.cookie('token', token, {
    httpOnly: true,
    sameSite: 'strict',
    maxAge: 60 * 60 * 1000,
  });

  res.json({
    message: 'Ingelogd',
    token,
  });
});

app.post('/logout', authenticate, (req, res) => {
  res.clearCookie('token');
  res.status(204).end();
});

app.get('/me', authenticate, async (req, res) => {
  const profile = { ...req.user };
  if (req.user.role === ROLES.CLIENT) {
    profile.client = await getClientByUserId(req.user.id);
  } else if (req.user.role === ROLES.BADGEHOLDER) {
    profile.badgeholder = await getBadgeholderByUserId(req.user.id);
  }
  res.json(profile);
});

// --- Users (Superadmin only) ---

app.get('/users', authenticate, authorize(ROLES.SUPERADMIN), async (req, res) => {
  const [rows] = await db.query('SELECT id, name, email, role FROM users');
  res.json(rows);
});

app.post('/users', authenticate, authorize(ROLES.SUPERADMIN), async (req, res) => {
  const { name, email, password, role } = req.body ?? {};
  if (!name || !email || !password || !role) {
    return res.status(400).json({ error: 'name, email, password en role zijn verplicht' });
  }

  const hashedPassword = await bcrypt.hash(password, 10);
  const [result] = await db.query(
    'INSERT INTO users (name, email, password, role) VALUES (?, ?, ?, ?)',
    [name, email, hashedPassword, role]
  );
  res.status(201).json({ id: result.insertId, name, email, role });
});

app.patch('/users/:id', authenticate, authorize(ROLES.SUPERADMIN), async (req, res) => {
  const { name, email, password, role } = req.body ?? {};
  const updates = [];
  const params = [];

  if (name !== undefined) { updates.push('name = ?'); params.push(name); }
  if (email !== undefined) { updates.push('email = ?'); params.push(email); }
  if (password !== undefined) {
    updates.push('password = ?');
    params.push(await bcrypt.hash(password, 10));
  }
  if (role !== undefined) { updates.push('role = ?'); params.push(role); }

  if (updates.length === 0) {
    return res.status(400).json({ error: 'Geen velden om te updaten' });
  }

  params.push(req.params.id);
  const [result] = await db.query(`UPDATE users SET ${updates.join(', ')} WHERE id = ?`, params);
  if (result.affectedRows === 0) {
    return res.status(404).json({ error: 'Gebruiker niet gevonden' });
  }
  res.json({ message: 'Gebruiker bijgewerkt' });
});

app.delete('/users/:id', authenticate, authorize(ROLES.SUPERADMIN), async (req, res) => {
  const [result] = await db.query('DELETE FROM users WHERE id = ?', [req.params.id]);
  if (result.affectedRows === 0) {
    return res.status(404).json({ error: 'Gebruiker niet gevonden' });
  }
  res.status(204).end();
});

// --- Companies ---

app.get('/companies', authenticate, async (req, res) => {
  const [rows] = await db.query('SELECT * FROM companies');
  res.json(rows);
});

app.post('/companies', authenticate, authorize(ROLES.SUPERADMIN), async (req, res) => {
  const { name, address, city, zip } = req.body ?? {};
  if (!name || !address || !city || !zip) {
    return res.status(400).json({ error: 'name, address, city en zip zijn verplicht' });
  }
  const [result] = await db.query(
    'INSERT INTO companies (name, address, city, zip) VALUES (?, ?, ?, ?)',
    [name, address, city, zip]
  );
  res.status(201).json({ id: result.insertId, name, address, city, zip });
});

app.put('/companies/:id', authenticate, authorize(ROLES.SUPERADMIN), async (req, res) => {
  const { name, address, city, zip } = req.body ?? {};
  const [result] = await db.query(
    'UPDATE companies SET name = ?, address = ?, city = ?, zip = ? WHERE id = ?',
    [name, address, city, zip, req.params.id]
  );
  if (result.affectedRows === 0) {
    return res.status(404).json({ error: 'Bedrijf niet gevonden' });
  }
  res.json({ message: 'Bedrijf bijgewerkt' });
});

app.delete('/companies/:id', authenticate, authorize(ROLES.SUPERADMIN), async (req, res) => {
  const [result] = await db.query('DELETE FROM companies WHERE id = ?', [req.params.id]);
  if (result.affectedRows === 0) {
    return res.status(404).json({ error: 'Bedrijf niet gevonden' });
  }
  res.status(204).end();
});

// --- Clients ---

app.get('/clients', authenticate, authorize(ROLES.SUPERADMIN, ROLES.NOC_ADMIN), async (req, res) => {
  const [rows] = await db.query('SELECT * FROM clients');
  res.json(rows);
});

app.post('/clients', authenticate, authorize(ROLES.SUPERADMIN, ROLES.NOC_ADMIN), async (req, res) => {
  const { name, email, company_id, user_id } = req.body ?? {};
  if (!name || !email || !company_id || !user_id) {
    return res.status(400).json({ error: 'name, email, company_id en user_id zijn verplicht' });
  }
  const [result] = await db.query(
    'INSERT INTO clients (name, email, company_id, user_id) VALUES (?, ?, ?, ?)',
    [name, email, company_id, user_id]
  );
  res.status(201).json({ id: result.insertId, name, email, company_id, user_id });
});

app.put('/clients/:id', authenticate, authorize(ROLES.SUPERADMIN, ROLES.NOC_ADMIN), async (req, res) => {
  const { name, email, company_id, user_id } = req.body ?? {};
  const [result] = await db.query(
    'UPDATE clients SET name = ?, email = ?, company_id = ?, user_id = ? WHERE id = ?',
    [name, email, company_id, user_id, req.params.id]
  );
  if (result.affectedRows === 0) {
    return res.status(404).json({ error: 'Client niet gevonden' });
  }
  res.json({ message: 'Client bijgewerkt' });
});

app.delete('/clients/:id', authenticate, authorize(ROLES.SUPERADMIN, ROLES.NOC_ADMIN), async (req, res) => {
  const [result] = await db.query('DELETE FROM clients WHERE id = ?', [req.params.id]);
  if (result.affectedRows === 0) {
    return res.status(404).json({ error: 'Client niet gevonden' });
  }
  res.status(204).end();
});

// --- Datacenters ---

app.get('/datacenters', authenticate, async (req, res) => {
  const [rows] = await db.query('SELECT * FROM datacenters');
  res.json(rows);
});

app.post('/datacenters', authenticate, authorize(ROLES.SUPERADMIN), async (req, res) => {
  const { name, address, city, zip } = req.body ?? {};
  if (!name || !address || !city || !zip) {
    return res.status(400).json({ error: 'name, address, city en zip zijn verplicht' });
  }
  const [result] = await db.query(
    'INSERT INTO datacenters (name, address, city, zip) VALUES (?, ?, ?, ?)',
    [name, address, city, zip]
  );
  res.status(201).json({ id: result.insertId, name, address, city, zip });
});

app.put('/datacenters/:id', authenticate, authorize(ROLES.SUPERADMIN), async (req, res) => {
  const { name, address, city, zip } = req.body ?? {};
  const [result] = await db.query(
    'UPDATE datacenters SET name = ?, address = ?, city = ?, zip = ? WHERE id = ?',
    [name, address, city, zip, req.params.id]
  );
  if (result.affectedRows === 0) {
    return res.status(404).json({ error: 'Datacenter niet gevonden' });
  }
  res.json({ message: 'Datacenter bijgewerkt' });
});

app.delete('/datacenters/:id', authenticate, authorize(ROLES.SUPERADMIN), async (req, res) => {
  const [result] = await db.query('DELETE FROM datacenters WHERE id = ?', [req.params.id]);
  if (result.affectedRows === 0) {
    return res.status(404).json({ error: 'Datacenter niet gevonden' });
  }
  res.status(204).end();
});

// --- Halls ---

app.get('/halls', authenticate, async (req, res) => {
  const { datacenter_id } = req.query;
  if (datacenter_id) {
    const [rows] = await db.query('SELECT * FROM halls WHERE datacenter_id = ?', [datacenter_id]);
    return res.json(rows);
  }
  const [rows] = await db.query('SELECT * FROM halls');
  res.json(rows);
});

app.post('/halls', authenticate, authorize(ROLES.SUPERADMIN), async (req, res) => {
  const { datacenter_id, label } = req.body ?? {};
  if (!datacenter_id || !label) {
    return res.status(400).json({ error: 'datacenter_id en label zijn verplicht' });
  }
  const [result] = await db.query(
    'INSERT INTO halls (datacenter_id, label) VALUES (?, ?)',
    [datacenter_id, label]
  );
  res.status(201).json({ id: result.insertId, datacenter_id, label });
});

app.put('/halls/:id', authenticate, authorize(ROLES.SUPERADMIN), async (req, res) => {
  const { datacenter_id, label } = req.body ?? {};
  const [result] = await db.query(
    'UPDATE halls SET datacenter_id = ?, label = ? WHERE id = ?',
    [datacenter_id, label, req.params.id]
  );
  if (result.affectedRows === 0) {
    return res.status(404).json({ error: 'Hall niet gevonden' });
  }
  res.json({ message: 'Hall bijgewerkt' });
});

app.delete('/halls/:id', authenticate, authorize(ROLES.SUPERADMIN), async (req, res) => {
  const [result] = await db.query('DELETE FROM halls WHERE id = ?', [req.params.id]);
  if (result.affectedRows === 0) {
    return res.status(404).json({ error: 'Hall niet gevonden' });
  }
  res.status(204).end();
});

// --- Serverrooms ---

app.get('/serverrooms', authenticate, authorize(ROLES.SUPERADMIN, ROLES.NOC_ADMIN, ROLES.SECURITY), async (req, res) => {
  const [rows] = await db.query('SELECT * FROM serverrooms');
  res.json(rows);
});

app.get('/serverrooms/:company_id', authenticate, authorize(ROLES.SUPERADMIN, ROLES.CLIENT), async (req, res) => {
  const companyId = Number(req.params.company_id);
  if (req.user.role === ROLES.CLIENT) {
    const client = await getClientByUserId(req.user.id);
    if (!client || client.company_id !== companyId) {
      return res.status(403).json({ error: 'Geen toegang tot serverrooms van dit bedrijf' });
    }
  }
  const [rows] = await db.query('SELECT * FROM serverrooms WHERE company_id = ?', [companyId]);
  res.json(rows);
});

app.post('/serverrooms', authenticate, authorize(ROLES.SUPERADMIN), async (req, res) => {
  const { label, hall_id, company_id } = req.body ?? {};
  if (label === undefined || !hall_id || !company_id) {
    return res.status(400).json({ error: 'label, hall_id en company_id zijn verplicht' });
  }
  const [result] = await db.query(
    'INSERT INTO serverrooms (label, hall_id, company_id) VALUES (?, ?, ?)',
    [label, hall_id, company_id]
  );
  res.status(201).json({ id: result.insertId, label, hall_id, company_id });
});

app.put('/serverrooms/:id', authenticate, authorize(ROLES.SUPERADMIN), async (req, res) => {
  const { label, hall_id, company_id } = req.body ?? {};
  const [result] = await db.query(
    'UPDATE serverrooms SET label = ?, hall_id = ?, company_id = ? WHERE id = ?',
    [label, hall_id, company_id, req.params.id]
  );
  if (result.affectedRows === 0) {
    return res.status(404).json({ error: 'Serverroom niet gevonden' });
  }
  res.json({ message: 'Serverroom bijgewerkt' });
});

app.delete('/serverrooms/:id', authenticate, authorize(ROLES.SUPERADMIN), async (req, res) => {
  const [result] = await db.query('DELETE FROM serverrooms WHERE id = ?', [req.params.id]);
  if (result.affectedRows === 0) {
    return res.status(404).json({ error: 'Serverroom niet gevonden' });
  }
  res.status(204).end();
});

// --- Badgeholders ---

app.get('/badgeholders/:client_id', authenticate, authorize(ROLES.SUPERADMIN, ROLES.NOC_ADMIN, ROLES.SECURITY, ROLES.CLIENT), async (req, res) => {
  const clientId = Number(req.params.client_id);
  if (req.user.role === ROLES.CLIENT) {
    const client = await getClientByUserId(req.user.id);
    if (!client || client.id !== clientId) {
      return res.status(403).json({ error: 'Geen toegang tot badgeholders van deze client' });
    }
  }
  const [rows] = await db.query(
    `SELECT bh.*, u.email
     FROM badgeholders bh
     JOIN users u ON u.id = bh.user_id
     WHERE bh.client_id = ?`,
    [clientId]
  );
  res.json(rows);
});

app.get('/badgeholder/:badgeholder_id', authenticate, async (req, res) => {
  const badgeholderId = Number(req.params.badgeholder_id);
  const [rows] = await db.query(
    `SELECT bh.*, u.email
     FROM badgeholders bh
     JOIN users u ON u.id = bh.user_id
     WHERE bh.id = ?`,
    [badgeholderId]
  );
  const badgeholder = rows[0];
  if (!badgeholder) {
    return res.status(404).json({ error: 'Badgeholder niet gevonden' });
  }

  if (req.user.role === ROLES.CLIENT) {
    const client = await getClientByUserId(req.user.id);
    if (!client || client.id !== badgeholder.client_id) {
      return res.status(403).json({ error: 'Geen toegang tot deze badgeholder' });
    }
  } else if (req.user.role === ROLES.BADGEHOLDER) {
    if (badgeholder.user_id !== req.user.id) {
      return res.status(403).json({ error: 'Je mag enkel je eigen badgegegevens bekijken' });
    }
  }

  res.json(badgeholder);
});

app.post('/badgeholders', authenticate, authorize(ROLES.SUPERADMIN, ROLES.NOC_ADMIN, ROLES.CLIENT), async (req, res) => {
  const { firstName, lastName, validUntil, client_id, user_id, email, password } = req.body ?? {};
  let targetClientId = client_id;

  if (req.user.role === ROLES.CLIENT) {
    const client = await getClientByUserId(req.user.id);
    if (!client) {
      return res.status(403).json({ error: 'Client-profiel niet gevonden' });
    }
    targetClientId = client.id;
  }

  if (!firstName || !lastName || !targetClientId) {
    return res.status(400).json({ error: 'firstName, lastName en client_id zijn verplicht' });
  }

  if (!user_id && !email) {
    return res.status(400).json({ error: 'user_id of email is verplicht' });
  }

  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();

    let resolvedUserId = user_id;
    let resolvedEmail = email ?? null;

    if (!resolvedUserId) {
      const [existingUsers] = await conn.query(
        'SELECT id, email, role FROM users WHERE email = ?',
        [email]
      );
      if (existingUsers[0]) {
        if (existingUsers[0].role !== ROLES.BADGEHOLDER) {
          await conn.rollback();
          return res.status(400).json({ error: 'Bestaande gebruiker heeft geen Badgeholders-rol' });
        }
        resolvedUserId = existingUsers[0].id;
        resolvedEmail = existingUsers[0].email;
      } else {
        if (!password) {
          await conn.rollback();
          return res.status(400).json({ error: 'Wachtwoord is verplicht voor een nieuwe gebruiker' });
        }
        const hashedPassword = await bcrypt.hash(password, 10);
        const fullName = `${firstName} ${lastName}`.trim();
        const [userResult] = await conn.query(
          'INSERT INTO users (name, email, password, role) VALUES (?, ?, ?, ?)',
          [fullName, email, hashedPassword, ROLES.BADGEHOLDER]
        );
        resolvedUserId = userResult.insertId;
        resolvedEmail = email;
      }
    } else {
      const [userRows] = await conn.query('SELECT email FROM users WHERE id = ?', [resolvedUserId]);
      resolvedEmail = userRows[0]?.email ?? null;
    }

    const [result] = await conn.query(
      'INSERT INTO badgeholders (firstName, lastName, validUntil, client_id, user_id) VALUES (?, ?, ?, ?, ?)',
      [firstName, lastName, validUntil ?? null, targetClientId, resolvedUserId]
    );

    await conn.commit();
    res.status(201).json({
      id: result.insertId,
      firstName,
      lastName,
      validUntil: validUntil ?? null,
      client_id: targetClientId,
      user_id: resolvedUserId,
      email: resolvedEmail,
    });
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
});

app.put('/badgeholders/:id', authenticate, authorize(ROLES.SUPERADMIN, ROLES.NOC_ADMIN, ROLES.CLIENT), async (req, res) => {
  const [rows] = await db.query('SELECT * FROM badgeholders WHERE id = ?', [req.params.id]);
  const existing = rows[0];
  if (!existing) {
    return res.status(404).json({ error: 'Badgeholder niet gevonden' });
  }

  if (req.user.role === ROLES.CLIENT) {
    const client = await getClientByUserId(req.user.id);
    if (!client || client.id !== existing.client_id) {
      return res.status(403).json({ error: 'Je mag enkel eigen badgeholders aanpassen' });
    }
  }

  const { firstName, lastName, validUntil, client_id, user_id } = req.body ?? {};
  await db.query(
    'UPDATE badgeholders SET firstName = ?, lastName = ?, validUntil = ?, client_id = ?, user_id = ? WHERE id = ?',
    [
      firstName ?? existing.firstName,
      lastName ?? existing.lastName,
      validUntil !== undefined ? validUntil : existing.validUntil,
      req.user.role === ROLES.CLIENT ? existing.client_id : (client_id ?? existing.client_id),
      user_id ?? existing.user_id,
      req.params.id,
    ]
  );
  res.json({ message: 'Badgeholder bijgewerkt' });
});

app.delete('/badgeholders/:id', authenticate, authorize(ROLES.SUPERADMIN, ROLES.NOC_ADMIN, ROLES.CLIENT), async (req, res) => {
  const [rows] = await db.query('SELECT * FROM badgeholders WHERE id = ?', [req.params.id]);
  const existing = rows[0];
  if (!existing) {
    return res.status(404).json({ error: 'Badgeholder niet gevonden' });
  }

  if (req.user.role === ROLES.CLIENT) {
    const client = await getClientByUserId(req.user.id);
    if (!client || client.id !== existing.client_id) {
      return res.status(403).json({ error: 'Je mag enkel eigen badgeholders verwijderen' });
    }
  }

  await db.query('DELETE FROM badgeholders WHERE id = ?', [req.params.id]);
  res.status(204).end();
});

app.patch('/badgeholders/:id/status', authenticate, authorize(ROLES.SUPERADMIN, ROLES.NOC_ADMIN, ROLES.SECURITY, ROLES.CLIENT), async (req, res) => {
  const [rows] = await db.query('SELECT * FROM badgeholders WHERE id = ?', [req.params.id]);
  const existing = rows[0];
  if (!existing) {
    return res.status(404).json({ error: 'Badgeholder niet gevonden' });
  }

  if (req.user.role === ROLES.CLIENT) {
    const client = await getClientByUserId(req.user.id);
    if (!client || client.id !== existing.client_id) {
      return res.status(403).json({ error: 'Je mag enkel eigen badgeholders blokkeren/deblokkeren' });
    }
  }

  const { active, validUntil } = req.body ?? {};
  if (active === false) {
    await db.query(
      'UPDATE badgeholders SET validUntil = DATE_SUB(NOW(), INTERVAL 1 SECOND) WHERE id = ?',
      [req.params.id]
    );
    return res.json({ message: 'Badge ingetrokken' });
  }

  await db.query('UPDATE badgeholders SET validUntil = ? WHERE id = ?', [validUntil ?? null, req.params.id]);
  res.json({ message: 'Badge geactiveerd', validUntil: validUntil ?? null });
});

// --- Access & Access Logs ---

app.get('/badgeholder_access/:badgeholder_id', authenticate, authorize(ROLES.SUPERADMIN, ROLES.SECURITY, ROLES.CLIENT), async (req, res) => {
  if (req.user.role === ROLES.CLIENT) {
    const client = await getClientByUserId(req.user.id);
    const [bhRows] = await db.query('SELECT client_id FROM badgeholders WHERE id = ?', [req.params.badgeholder_id]);
    if (!client || !bhRows[0] || bhRows[0].client_id !== client.id) {
      return res.status(403).json({ error: 'Geen toegang tot deze badgeholder' });
    }
  }

  const [rows] = await db.query(
    `SELECT sr.*
     FROM badgeholder_serverroom bsa
     JOIN serverrooms sr ON sr.id = bsa.serverroom_id
     WHERE bsa.badgeholder_id = ?`,
    [req.params.badgeholder_id]
  );
  res.json(rows);
});

app.post('/badge-access', authenticate, authorize(ROLES.SUPERADMIN, ROLES.NOC_ADMIN, ROLES.CLIENT), async (req, res) => {
  const { badgeholder_id, serverroom_id } = req.body ?? {};
  if (!badgeholder_id || !serverroom_id) {
    return res.status(400).json({ error: 'badgeholder_id en serverroom_id zijn verplicht' });
  }

  if (req.user.role === ROLES.CLIENT) {
    const client = await getClientByUserId(req.user.id);
    const [bhRows] = await db.query('SELECT client_id FROM badgeholders WHERE id = ?', [badgeholder_id]);
    if (!client || !bhRows[0] || bhRows[0].client_id !== client.id) {
      return res.status(403).json({ error: 'Geen rechten voor deze badgeholder' });
    }
  }

  await db.query(
    'INSERT IGNORE INTO badgeholder_serverroom (badgeholder_id, serverroom_id) VALUES (?, ?)',
    [badgeholder_id, serverroom_id]
  );
  res.status(201).json({ message: 'Toegang toegekend' });
});

app.delete('/badge-access', authenticate, authorize(ROLES.SUPERADMIN, ROLES.NOC_ADMIN, ROLES.CLIENT), async (req, res) => {
  const { badgeholder_id, serverroom_id } = req.body ?? {};
  if (!badgeholder_id || !serverroom_id) {
    return res.status(400).json({ error: 'badgeholder_id en serverroom_id zijn verplicht' });
  }

  if (req.user.role === ROLES.CLIENT) {
    const client = await getClientByUserId(req.user.id);
    const [bhRows] = await db.query('SELECT client_id FROM badgeholders WHERE id = ?', [badgeholder_id]);
    if (!client || !bhRows[0] || bhRows[0].client_id !== client.id) {
      return res.status(403).json({ error: 'Geen rechten voor deze badgeholder' });
    }
  }

  await db.query(
    'DELETE FROM badgeholder_serverroom WHERE badgeholder_id = ? AND serverroom_id = ?',
    [badgeholder_id, serverroom_id]
  );
  res.status(204).end();
});

app.post('/access', async (req, res) => {
  const { badgeholder_id, serverroom_id } = req.body ?? {};
  if (!badgeholder_id || !serverroom_id) {
    return res.status(400).json({ error: 'badgeholder_id en serverroom_id zijn verplicht' });
  }

  const [bhRows] = await db.query('SELECT * FROM badgeholders WHERE id = ?', [badgeholder_id]);
  const badgeholder = bhRows[0];

  let granted = false;
  let reason = 'valid';

  if (!badgeholder) {
    reason = 'badgeholder_not_found';
    return res.status(404).json({ granted: false, reason });
  }

  if (badgeholder.validUntil && new Date(badgeholder.validUntil) <= new Date()) {
    reason = 'badge_expired_or_revoked';
  } else {
    const [accessRows] = await db.query(
      'SELECT id FROM badgeholder_serverroom WHERE badgeholder_id = ? AND serverroom_id = ?',
      [badgeholder_id, serverroom_id]
    );
    if (accessRows.length > 0) {
      granted = true;
    } else {
      reason = 'no_serverroom_access';
    }
  }

  await db.query(
    'INSERT INTO access_logs (badgeholder_id, serverroom_id, granted, reason) VALUES (?, ?, ?, ?)',
    [badgeholder_id, serverroom_id, granted ? 1 : 0, reason]
  );

  res.json({ granted, reason });
});

app.get('/access-logs', authenticate, authorize(ROLES.SUPERADMIN, ROLES.NOC_ADMIN, ROLES.SECURITY), async (req, res) => {
  const [rows] = await db.query(
    `SELECT al.*, bh.firstName, bh.lastName, sr.label AS serverroom_label
     FROM access_logs al
     JOIN badgeholders bh ON bh.id = al.badgeholder_id
     JOIN serverrooms sr ON sr.id = al.serverroom_id
     ORDER BY al.scanned_at DESC
     LIMIT 100`
  );
  res.json(rows);
});

app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: 'Interne serverfout' });
});

const port = process.env.PORT || 3000;
app.listen(port, () => {
  console.log(`API draait op http://localhost:${port}`);
});
