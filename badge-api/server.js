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
app.use(cors({ origin: process.env.CORS_ORIGIN, credentials: true }));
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

async function getBadgeByUserId(userId) {
  const [rows] = await db.query('SELECT * FROM badges WHERE user_id = ?', [userId]);
  return rows[0] || null;
}

async function getBadgeWithCompany(badgeId) {
  const [rows] = await db.query(
    `SELECT b.*, u.email, u.company_id
     FROM badges b
     JOIN users u ON u.id = b.user_id
     WHERE b.id = ?`,
    [badgeId]
  );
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
      'SELECT id, name, email, role, company_id FROM users WHERE id = ?',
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
  if (req.user.role === ROLES.BADGEHOLDER) {
    profile.badge = await getBadgeByUserId(req.user.id);
  }
  res.json(profile);
});

app.get('/my-badges', authenticate, async (req, res) => {
  const [rows] = await db.query(
    `SELECT b.*, u.email, u.company_id
     FROM badges b
     JOIN users u ON u.id = b.user_id
     WHERE b.user_id = ?`,
    [req.user.id]
  );
  res.json(rows);
});

async function getUserById(userId) {
  const [rows] = await db.query(
    'SELECT id, name, email, role, company_id FROM users WHERE id = ?',
    [userId]
  );
  return rows[0] || null;
}

const CLIENT_MANAGEABLE_ROLES = [ROLES.CLIENT, ROLES.BADGEHOLDER];
const VALID_ROLES = Object.values(ROLES);

function checkUserManagePermission(actor, targetUser) {
  if (actor.role === ROLES.NOC_ADMIN && targetUser.role === ROLES.SUPERADMIN) {
    return 'Geen rechten om een Superadmin te beheren';
  }
  if (actor.role === ROLES.CLIENT) {
    if (
      !actor.company_id ||
      targetUser.company_id !== actor.company_id ||
      !CLIENT_MANAGEABLE_ROLES.includes(targetUser.role)
    ) {
      return 'Je mag enkel Clients of Badgeholders van je eigen bedrijf beheren';
    }
  }
  return null;
}

function checkRoleAssignPermission(actor, role) {
  if (actor.role === ROLES.NOC_ADMIN && role === ROLES.SUPERADMIN) {
    return 'Geen rechten om de rol Superadmin toe te kennen';
  }
  if (actor.role === ROLES.CLIENT && !CLIENT_MANAGEABLE_ROLES.includes(role)) {
    return 'Je mag enkel de rol Clients of Badgeholders toekennen';
  }
  return null;
}

// --- Users (Superadmin, NOC admins, Clients) ---

app.get('/users', authenticate, authorize(ROLES.SUPERADMIN, ROLES.NOC_ADMIN, ROLES.CLIENT), async (req, res) => {
  if (req.user.role === ROLES.CLIENT) {
    if (!req.user.company_id) {
      return res.json([]);
    }
    const [rows] = await db.query(
      'SELECT id, name, email, role, company_id FROM users WHERE company_id = ?',
      [req.user.company_id]
    );
    return res.json(rows);
  }

  const [rows] = await db.query('SELECT id, name, email, role, company_id FROM users');
  res.json(rows);
});

app.post('/users', authenticate, authorize(ROLES.SUPERADMIN, ROLES.NOC_ADMIN, ROLES.CLIENT), async (req, res) => {
  const { name, email, password, role, company_id } = req.body ?? {};
  if (!name || !email || !password || !role) {
    return res.status(400).json({ error: 'name, email, password en role zijn verplicht' });
  }
  if (!VALID_ROLES.includes(role)) {
    return res.status(400).json({ error: 'Ongeldige rol' });
  }

  const roleError = checkRoleAssignPermission(req.user, role);
  if (roleError) {
    return res.status(403).json({ error: roleError });
  }

  let targetCompanyId = company_id ?? null;
  if (req.user.role === ROLES.CLIENT) {
    if (!req.user.company_id) {
      return res.status(403).json({ error: 'Geen bedrijf gekoppeld aan je account' });
    }
    if (company_id !== undefined && company_id !== null && Number(company_id) !== req.user.company_id) {
      return res.status(403).json({ error: 'Je mag enkel gebruikers voor je eigen bedrijf aanmaken' });
    }
    targetCompanyId = req.user.company_id;
  }

  const hashedPassword = await bcrypt.hash(password, 10);
  const [result] = await db.query(
    'INSERT INTO users (name, email, password, role, company_id) VALUES (?, ?, ?, ?, ?)',
    [name, email, hashedPassword, role, targetCompanyId]
  );
  res.status(201).json({ id: result.insertId, name, email, role, company_id: targetCompanyId });
});

app.patch('/users/:id', authenticate, authorize(ROLES.SUPERADMIN, ROLES.NOC_ADMIN, ROLES.CLIENT), async (req, res) => {
  const existing = await getUserById(req.params.id);
  if (!existing) {
    return res.status(404).json({ error: 'Gebruiker niet gevonden' });
  }

  const manageError = checkUserManagePermission(req.user, existing);
  if (manageError) {
    return res.status(403).json({ error: manageError });
  }

  const { name, email, password, role, company_id } = req.body ?? {};
  if (role !== undefined) {
    if (!VALID_ROLES.includes(role)) {
      return res.status(400).json({ error: 'Ongeldige rol' });
    }
    const roleError = checkRoleAssignPermission(req.user, role);
    if (roleError) {
      return res.status(403).json({ error: roleError });
    }
  }
  if (
    req.user.role === ROLES.CLIENT &&
    company_id !== undefined &&
    Number(company_id) !== req.user.company_id
  ) {
    return res.status(403).json({ error: 'Je mag het bedrijf van een gebruiker niet wijzigen' });
  }

  const updates = [];
  const params = [];

  if (name !== undefined) { updates.push('name = ?'); params.push(name); }
  if (email !== undefined) { updates.push('email = ?'); params.push(email); }
  if (password !== undefined) {
    updates.push('password = ?');
    params.push(await bcrypt.hash(password, 10));
  }
  if (role !== undefined) { updates.push('role = ?'); params.push(role); }
  if (company_id !== undefined) { updates.push('company_id = ?'); params.push(company_id); }

  if (updates.length === 0) {
    return res.status(400).json({ error: 'Geen velden om te updaten' });
  }

  params.push(req.params.id);
  await db.query(`UPDATE users SET ${updates.join(', ')} WHERE id = ?`, params);
  res.json({ message: 'Gebruiker bijgewerkt' });
});

app.delete('/users/:id', authenticate, authorize(ROLES.SUPERADMIN, ROLES.NOC_ADMIN, ROLES.CLIENT), async (req, res) => {
  const existing = await getUserById(req.params.id);
  if (!existing) {
    return res.status(404).json({ error: 'Gebruiker niet gevonden' });
  }

  const manageError = checkUserManagePermission(req.user, existing);
  if (manageError) {
    return res.status(403).json({ error: manageError });
  }

  await db.query('DELETE FROM users WHERE id = ?', [req.params.id]);
  res.status(204).end();
});

// --- Companies ---

app.get('/companies', authenticate, async (req, res) => {
  const [rows] = await db.query('SELECT * FROM companies');
  res.json(rows);
});

app.post('/companies', authenticate, authorize(ROLES.SUPERADMIN, ROLES.NOC_ADMIN), async (req, res) => {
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
  if (req.user.role === ROLES.CLIENT && req.user.company_id !== companyId) {
    return res.status(403).json({ error: 'Geen toegang tot serverrooms van dit bedrijf' });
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

// --- Badges ---

app.get('/badges/:company_id', authenticate, authorize(ROLES.SUPERADMIN, ROLES.NOC_ADMIN, ROLES.SECURITY, ROLES.CLIENT), async (req, res) => {
  const companyId = Number(req.params.company_id);
  if (req.user.role === ROLES.CLIENT && req.user.company_id !== companyId) {
    return res.status(403).json({ error: 'Geen toegang tot badges van dit bedrijf' });
  }
  const [rows] = await db.query(
    `SELECT b.*, u.email, u.company_id
     FROM badges b
     JOIN users u ON u.id = b.user_id
     WHERE u.company_id = ?`,
    [companyId]
  );
  res.json(rows);
});

app.get('/badge/:badge_id', authenticate, async (req, res) => {
  const badgeId = Number(req.params.badge_id);
  const badge = await getBadgeWithCompany(badgeId);
  if (!badge) {
    return res.status(404).json({ error: 'Badge niet gevonden' });
  }

  if (req.user.role === ROLES.CLIENT) {
    if (badge.company_id !== req.user.company_id) {
      return res.status(403).json({ error: 'Geen toegang tot deze badge' });
    }
  } else if (req.user.role === ROLES.BADGEHOLDER) {
    if (badge.user_id !== req.user.id) {
      return res.status(403).json({ error: 'Je mag enkel je eigen badgegegevens bekijken' });
    }
  }

  res.json(badge);
});

app.post('/badges', authenticate, authorize(ROLES.SUPERADMIN, ROLES.NOC_ADMIN, ROLES.CLIENT), async (req, res) => {
  const { firstName, lastname, lastName, validUntil, company_id, user_id, email, password } = req.body ?? {};
  const resolvedLastname = lastname ?? lastName;
  const targetCompanyId = req.user.role === ROLES.CLIENT ? req.user.company_id : company_id;

  if (!firstName || !resolvedLastname || !targetCompanyId) {
    return res.status(400).json({ error: 'firstName, lastname en company_id zijn verplicht' });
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
        const fullName = `${firstName} ${resolvedLastname}`.trim();
        const [userResult] = await conn.query(
          'INSERT INTO users (name, email, password, role, company_id) VALUES (?, ?, ?, ?, ?)',
          [fullName, email, hashedPassword, ROLES.BADGEHOLDER, targetCompanyId]
        );
        resolvedUserId = userResult.insertId;
        resolvedEmail = email;
      }
    } else {
      const [userRows] = await conn.query('SELECT email FROM users WHERE id = ?', [resolvedUserId]);
      resolvedEmail = userRows[0]?.email ?? null;
    }

    const [result] = await conn.query(
      'INSERT INTO badges (firstName, lastname, validUntil, user_id) VALUES (?, ?, ?, ?)',
      [firstName, resolvedLastname, validUntil ?? null, resolvedUserId]
    );

    await conn.commit();
    res.status(201).json({
      id: result.insertId,
      firstName,
      lastname: resolvedLastname,
      validUntil: validUntil ?? null,
      company_id: targetCompanyId,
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

app.put('/badges/:id', authenticate, authorize(ROLES.SUPERADMIN, ROLES.NOC_ADMIN, ROLES.CLIENT), async (req, res) => {
  const existing = await getBadgeWithCompany(req.params.id);
  if (!existing) {
    return res.status(404).json({ error: 'Badge niet gevonden' });
  }

  if (req.user.role === ROLES.CLIENT && existing.company_id !== req.user.company_id) {
    return res.status(403).json({ error: 'Je mag enkel eigen badges aanpassen' });
  }

  const { firstName, lastname, lastName, validUntil, user_id } = req.body ?? {};
  const resolvedLastname = lastname ?? lastName ?? existing.lastname;
  await db.query(
    'UPDATE badges SET firstName = ?, lastname = ?, validUntil = ?, user_id = ? WHERE id = ?',
    [
      firstName ?? existing.firstName,
      resolvedLastname,
      validUntil !== undefined ? validUntil : existing.validUntil,
      user_id ?? existing.user_id,
      req.params.id,
    ]
  );
  res.json({ message: 'Badge bijgewerkt' });
});

app.delete('/badges/:id', authenticate, authorize(ROLES.SUPERADMIN, ROLES.NOC_ADMIN, ROLES.CLIENT), async (req, res) => {
  const existing = await getBadgeWithCompany(req.params.id);
  if (!existing) {
    return res.status(404).json({ error: 'Badge niet gevonden' });
  }

  if (req.user.role === ROLES.CLIENT && existing.company_id !== req.user.company_id) {
    return res.status(403).json({ error: 'Je mag enkel eigen badges verwijderen' });
  }

  await db.query('DELETE FROM badges WHERE id = ?', [req.params.id]);
  res.status(204).end();
});

app.patch('/badges/:id/status', authenticate, authorize(ROLES.SUPERADMIN, ROLES.NOC_ADMIN, ROLES.SECURITY, ROLES.CLIENT), async (req, res) => {
  const existing = await getBadgeWithCompany(req.params.id);
  if (!existing) {
    return res.status(404).json({ error: 'Badge niet gevonden' });
  }

  if (req.user.role === ROLES.CLIENT && existing.company_id !== req.user.company_id) {
    return res.status(403).json({ error: 'Je mag enkel eigen badges blokkeren/deblokkeren' });
  }

  const { active, validUntil } = req.body ?? {};
  if (active === false) {
    await db.query(
      'UPDATE badges SET validUntil = DATE_SUB(NOW(), INTERVAL 1 SECOND) WHERE id = ?',
      [req.params.id]
    );
    return res.json({ message: 'Badge ingetrokken' });
  }

  await db.query('UPDATE badges SET validUntil = ? WHERE id = ?', [validUntil ?? null, req.params.id]);
  res.json({ message: 'Badge geactiveerd', validUntil: validUntil ?? null });
});

// --- Access ---

app.get('/badge_access/:badge_id', authenticate, authorize(ROLES.SUPERADMIN, ROLES.SECURITY, ROLES.CLIENT, ROLES.BADGEHOLDER), async (req, res) => {
  if (req.user.role === ROLES.CLIENT) {
    const badge = await getBadgeWithCompany(req.params.badge_id);
    if (!badge || badge.company_id !== req.user.company_id) {
      return res.status(403).json({ error: 'Geen toegang tot deze badge' });
    }
  } else if (req.user.role === ROLES.BADGEHOLDER) {
    const badge = await getBadgeWithCompany(req.params.badge_id);
    if (!badge || badge.user_id !== req.user.id) {
      return res.status(403).json({ error: 'Geen toegang tot deze badge' });
    }
  }

  const [rows] = await db.query(
    `SELECT sr.*
     FROM badge_serverroom_access bsa
     JOIN serverrooms sr ON sr.id = bsa.serverroom_id
     WHERE bsa.badge_id = ?`,
    [req.params.badge_id]
  );
  res.json(rows);
});

app.post('/badge-access', authenticate, authorize(ROLES.SUPERADMIN, ROLES.NOC_ADMIN, ROLES.CLIENT), async (req, res) => {
  const { badge_id, serverroom_id } = req.body ?? {};
  if (!badge_id || !serverroom_id) {
    return res.status(400).json({ error: 'badge_id en serverroom_id zijn verplicht' });
  }

  if (req.user.role === ROLES.CLIENT) {
    const badge = await getBadgeWithCompany(badge_id);
    if (!badge || badge.company_id !== req.user.company_id) {
      return res.status(403).json({ error: 'Geen rechten voor deze badge' });
    }
  }

  await db.query(
    'INSERT IGNORE INTO badge_serverroom_access (badge_id, serverroom_id) VALUES (?, ?)',
    [badge_id, serverroom_id]
  );
  res.status(201).json({ message: 'Toegang toegekend' });
});

app.delete('/badge-access', authenticate, authorize(ROLES.SUPERADMIN, ROLES.NOC_ADMIN, ROLES.CLIENT), async (req, res) => {
  const { badge_id, serverroom_id } = req.body ?? {};
  if (!badge_id || !serverroom_id) {
    return res.status(400).json({ error: 'badge_id en serverroom_id zijn verplicht' });
  }

  if (req.user.role === ROLES.CLIENT) {
    const badge = await getBadgeWithCompany(badge_id);
    if (!badge || badge.company_id !== req.user.company_id) {
      return res.status(403).json({ error: 'Geen rechten voor deze badge' });
    }
  }

  await db.query(
    'DELETE FROM badge_serverroom_access WHERE badge_id = ? AND serverroom_id = ?',
    [badge_id, serverroom_id]
  );
  res.status(204).end();
});

app.post('/access', async (req, res) => {
  const { badge_id, serverroom_id } = req.body ?? {};
  if (!badge_id || !serverroom_id) {
    return res.status(400).json({ error: 'badge_id en serverroom_id zijn verplicht' });
  }

  const [badgeRows] = await db.query('SELECT * FROM badges WHERE id = ?', [badge_id]);
  const badge = badgeRows[0];

  let granted = false;
  let reason = 'valid';

  if (!badge) {
    reason = 'badge_not_found';
    return res.status(404).json({ granted: false, reason });
  }

  if (badge.validUntil && new Date(badge.validUntil) <= new Date()) {
    reason = 'badge_expired_or_revoked';
  } else {
    const [accessRows] = await db.query(
      'SELECT id FROM badge_serverroom_access WHERE badge_id = ? AND serverroom_id = ?',
      [badge_id, serverroom_id]
    );
    if (accessRows.length > 0) {
      granted = true;
    } else {
      reason = 'no_serverroom_access';
    }
  }

  res.json({ granted, reason });
});

app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: 'Interne serverfout' });
});

async function ensureSuperuser() {
  const [rows] = await db.query(
    'SELECT id FROM users WHERE role = ? LIMIT 1',
    [ROLES.SUPERADMIN]
  );
  if (rows.length > 0) {
    return;
  }

  const hashedPassword = await bcrypt.hash('super', 10);
  await db.query(
    'INSERT INTO users (name, email, password, role, company_id) VALUES (?, ?, ?, ?, ?)',
    ['Superadmin', 'super@local.be', hashedPassword, ROLES.SUPERADMIN, null]
  );
  console.log('Standaard superuser aangemaakt (super@local.be)');
}

const port = process.env.PORT || 3000;
ensureSuperuser()
  .then(() => {
    app.listen(port, () => {
      console.log(`API draait op http://localhost:${port}`);
    });
  })
  .catch((err) => {
    console.error('Fout bij initialiseren van superuser:', err);
    process.exit(1);
  });
