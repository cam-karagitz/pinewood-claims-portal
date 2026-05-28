/**
 * Seed the demo database with synthetic policyholders and claims.
 * All names, SSNs, VINs, and policy numbers are fabricated.
 */
const { db } = require('../src/db');
const { hashPassword } = require('../src/utils/crypto');

async function main() {
  db.exec(`
    DROP TABLE IF EXISTS users;
    DROP TABLE IF EXISTS claims;
    DROP TABLE IF EXISTS claim_notes;
    DROP TABLE IF EXISTS webhooks;

    CREATE TABLE users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT UNIQUE,
      password_hash TEXT,
      role TEXT DEFAULT 'member',
      status TEXT DEFAULT 'active',
      member_id TEXT,
      first_name TEXT,
      last_name TEXT,
      full_name TEXT,
      email TEXT,
      phone TEXT,
      ssn TEXT,
      dob TEXT,
      address TEXT,
      reset_token_hash TEXT,
      reset_token_expires_at TEXT,
      preferences TEXT
    );

    CREATE TABLE claims (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      claim_number TEXT,
      member_id TEXT,
      adjuster_id INTEGER,
      claimant_name TEXT,
      line_of_business TEXT,
      status TEXT,
      loss_date TEXT,
      filed_at TEXT,
      description TEXT,
      vin TEXT,
      paid_amount REAL DEFAULT 0,
      reserve_amount REAL DEFAULT 0,
      close_reason TEXT
    );

    CREATE TABLE claim_notes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      claim_id INTEGER,
      author_id INTEGER,
      body TEXT,
      created_at TEXT
    );

    CREATE TABLE webhooks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      url TEXT,
      events TEXT,
      created_by INTEGER
    );
  `);

  const insertUser = db.prepare(`
    INSERT INTO users (username, password_hash, role, member_id, first_name, last_name, full_name, email, phone, ssn, dob, address)
    VALUES (@username, @password_hash, @role, @member_id, @first_name, @last_name, @full_name, @email, @phone, @ssn, @dob, @address)
  `);

  const users = [
    { username: 'mlopez', password: 'winter2021', role: 'member', member_id: 'PWM-100482', first_name: 'Maria', last_name: 'Lopez', email: 'maria.lopez@example.com', phone: '+1-608-555-0142', ssn: '512-44-9821', dob: '1986-03-12', address: '4821 Willow Bend Rd, Madison, WI 53711' },
    { username: 'tchen', password: 'tigers99', role: 'member', member_id: 'PWM-100913', first_name: 'Tom', last_name: 'Chen', email: 'tom.chen@example.com', phone: '+1-414-555-0177', ssn: '389-21-7745', dob: '1979-11-02', address: '92 Lakeview Ct, Milwaukee, WI 53202' },
    { username: 'kpatel', password: 'sunshine7', role: 'member', member_id: 'PWM-101204', first_name: 'Kavya', last_name: 'Patel', email: 'kavya.patel@example.com', phone: '+1-262-555-0119', ssn: '476-83-1102', dob: '1992-07-21', address: '1180 Birchwood Ave, Waukesha, WI 53186' },
    { username: 'jadmin', password: 'Pinewood1', role: 'admin', member_id: null, first_name: 'Jordan', last_name: 'Adler', email: 'jadler@pinewoodmutual.com', phone: '+1-608-555-0001', ssn: null, dob: null, address: null },
    { username: 'sadjuster', password: 'Adjust3r!', role: 'adjuster', member_id: null, first_name: 'Sam', last_name: 'Reyes', email: 'sreyes@pinewoodmutual.com', phone: '+1-608-555-0002', ssn: null, dob: null, address: null },
  ];

  for (const u of users) {
    const password_hash = await hashPassword(u.password);
    insertUser.run({
      ...u,
      full_name: `${u.first_name} ${u.last_name}`,
      password_hash,
    });
  }

  const insertClaim = db.prepare(`
    INSERT INTO claims (claim_number, member_id, adjuster_id, claimant_name, line_of_business, status, loss_date, filed_at, description, vin, paid_amount, reserve_amount)
    VALUES (@claim_number, @member_id, @adjuster_id, @claimant_name, @line_of_business, @status, @loss_date, @filed_at, @description, @vin, @paid_amount, @reserve_amount)
  `);

  const claims = [
    { claim_number: 'PW-2024-004471', member_id: 'PWM-100482', adjuster_id: 5, claimant_name: 'Maria Lopez', line_of_business: 'auto', status: 'open', loss_date: '2024-09-14', filed_at: '2024-09-15', description: 'Rear-ended at Park & Regent. Bumper and trunk damage.', vin: '1HGCM82633A042815', paid_amount: 0, reserve_amount: 4200 },
    { claim_number: 'PW-2024-005102', member_id: 'PWM-100913', adjuster_id: 5, claimant_name: 'Tom Chen', line_of_business: 'home', status: 'under_review', loss_date: '2024-10-02', filed_at: '2024-10-03', description: 'Hail damage to roof and gutters during the Oct 2 storm.', vin: null, paid_amount: 0, reserve_amount: 11800 },
    { claim_number: 'PW-2023-009934', member_id: 'PWM-100482', adjuster_id: 5, claimant_name: 'Maria Lopez', line_of_business: 'auto', status: 'closed', loss_date: '2023-12-21', filed_at: '2023-12-22', description: 'Cracked windshield from gravel truck on I-94.', vin: '1HGCM82633A042815', paid_amount: 480, reserve_amount: 0 },
    { claim_number: 'PW-2024-006215', member_id: 'PWM-101204', adjuster_id: 5, claimant_name: 'Kavya Patel', line_of_business: 'auto', status: 'open', loss_date: '2024-11-08', filed_at: '2024-11-08', description: 'Single-car spin on icy on-ramp. Front quarter panel damage.', vin: '5XYKT3A69CG283910', paid_amount: 0, reserve_amount: 6700 },
  ];

  claims.forEach((c) => insertClaim.run(c));

  const insertNote = db.prepare(`
    INSERT INTO claim_notes (claim_id, author_id, body, created_at)
    VALUES (@claim_id, @author_id, @body, datetime('now'))
  `);

  insertNote.run({ claim_id: 1, author_id: 5, body: 'Spoke with claimant — body shop estimate pending from Capitol Collision.' });
  insertNote.run({ claim_id: 1, author_id: 5, body: 'Estimate received: $3,940. Approving reserve at $4,200.' });
  insertNote.run({ claim_id: 2, author_id: 5, body: 'Roofer scheduled for inspection 10/12. Tarps in place.' });

  console.log('Seeded', users.length, 'users and', claims.length, 'claims.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
