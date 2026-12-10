import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DB_PATH } from './config.ts';
import { DEFAULT_TENANT_ID, DEFAULT_TENANT_SLUG } from './tenant.ts';
import { logger } from './utils/logger.ts';

mkdirSync(dirname(DB_PATH), { recursive: true });

export const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tenant_id TEXT NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001',
  username TEXT NOT NULL,
  full_name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('super_admin','lab_manager','teacher','administration')),
  phone TEXT,
  password_hash TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  specialty TEXT,
  UNIQUE (tenant_id, username)
);

CREATE TABLE IF NOT EXISTS lab_rooms (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tenant_id TEXT NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001',
  name TEXT NOT NULL,
  capacity INTEGER NOT NULL DEFAULT 24,
  location TEXT,
  UNIQUE (tenant_id, name)
);

CREATE TABLE IF NOT EXISTS inventory (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tenant_id TEXT NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001',
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('apparatus','glassware','chemical')),
  quantity INTEGER NOT NULL DEFAULT 0,
  available_quantity INTEGER NOT NULL DEFAULT 0,
  unit TEXT NOT NULL DEFAULT 'قطعة',
  location TEXT,
  min_quantity INTEGER NOT NULL DEFAULT 1,
  expiry_date TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (tenant_id, code)
);

CREATE TABLE IF NOT EXISTS borrowing_sessions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  teacher_id INTEGER NOT NULL REFERENCES users(id),
  room_id INTEGER REFERENCES lab_rooms(id),
  level TEXT,
  class_name TEXT NOT NULL,
  subject TEXT NOT NULL,
  session_date TEXT NOT NULL,
  start_time TEXT NOT NULL,
  end_time TEXT NOT NULL,
  due_date TEXT,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','partial','returned')),
  notes TEXT,
  report_no TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS borrowing_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id INTEGER NOT NULL REFERENCES borrowing_sessions(id) ON DELETE CASCADE,
  inventory_id INTEGER NOT NULL REFERENCES inventory(id),
  quantity_out INTEGER NOT NULL,
  quantity_returned INTEGER NOT NULL DEFAULT 0,
  condition_out TEXT NOT NULL DEFAULT 'good',
  condition_in TEXT,
  damaged INTEGER NOT NULL DEFAULT 0,
  notes TEXT
);

CREATE TABLE IF NOT EXISTS material_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  teacher_id INTEGER NOT NULL REFERENCES users(id),
  session_date TEXT NOT NULL,
  start_time TEXT NOT NULL,
  end_time TEXT NOT NULL,
  class_name TEXT NOT NULL,
  subject TEXT NOT NULL,
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','cancelled')),
  admin_note TEXT,
  session_id INTEGER REFERENCES borrowing_sessions(id) ON DELETE SET NULL,
  decided_by INTEGER REFERENCES users(id),
  decided_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS material_request_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  request_id INTEGER NOT NULL REFERENCES material_requests(id) ON DELETE CASCADE,
  inventory_id INTEGER NOT NULL REFERENCES inventory(id),
  quantity INTEGER NOT NULL CHECK (quantity > 0)
);

CREATE TABLE IF NOT EXISTS schedules (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  teacher_id INTEGER NOT NULL REFERENCES users(id),
  room_id INTEGER REFERENCES lab_rooms(id),
  class_name TEXT NOT NULL,
  subject TEXT NOT NULL,
  day_of_week INTEGER NOT NULL CHECK (day_of_week BETWEEN 0 AND 6),
  start_time TEXT NOT NULL,
  end_time TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled','done','cancelled')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS qc_checks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  inventory_id INTEGER NOT NULL REFERENCES inventory(id) ON DELETE CASCADE,
  check_date TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('ok','low','expired','damaged')),
  quantity_found INTEGER NOT NULL,
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS experiments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  stage TEXT NOT NULL CHECK (stage IN ('middle','secondary')),
  level TEXT NOT NULL,
  subject TEXT,
  title TEXT NOT NULL,
  objective TEXT,
  materials TEXT,
  duration_minutes INTEGER,
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS stock_movements (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  item_id INTEGER NOT NULL REFERENCES inventory(id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK (type IN ('in','consume','damage','adjust')),
  quantity INTEGER NOT NULL,
  balance_after INTEGER NOT NULL,
  reason TEXT,
  movement_date TEXT NOT NULL DEFAULT (date('now')),
  user_id INTEGER,
  username TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS activity_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER,
  username TEXT,
  action TEXT NOT NULL,
  details TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
`;

db.exec(SCHEMA);

// ترقية: الدور القديم 'admin' أُزيل من الكود، فنحوّل صفوفه إلى lab_manager قبل أي إعادة بناء.
const legacyAdmins = db.prepare("UPDATE users SET role = 'lab_manager' WHERE role = 'admin'").run();
if (Number(legacyAdmins.changes) > 0) {
  logger.info('ترقية المخطط: تحويل الدور admin إلى lab_manager', { users: Number(legacyAdmins.changes) });
}

// ترقية قاعدة بيانات قائمة: إضافة عمود الحذف الناعم (سلة المحذوفات)
const inventoryColumns = allRows<{ name: string }>('PRAGMA table_info(inventory)');
if (!inventoryColumns.some((column) => column.name === 'deleted_at')) {
  db.exec('ALTER TABLE inventory ADD COLUMN deleted_at TEXT');
  logger.info('ترقية المخطط: إضافة inventory.deleted_at');
}

// ترقية: حقول الإعارة المتعددة العناصر (المستوى، الموعد، ملاحظات السطر)
function ensureColumn(table: string, column: string, definition: string): void {
  const columns = allRows<{ name: string }>(`PRAGMA table_info(${table})`);
  if (!columns.some((row) => row.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
    logger.info(`ترقية المخطط: إضافة ${table}.${column}`);
  }
}

// بنك مرادفات الوسائل: أسماء كما ترد في تقارير الإعارة → صنف الجرد
db.exec(`
  CREATE TABLE IF NOT EXISTS item_aliases (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    inventory_id INTEGER NOT NULL REFERENCES inventory(id) ON DELETE CASCADE,
    alias TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE (inventory_id, alias)
  );
`);

// إعدادات التطبيق (مؤسسة، شعار، توقيعات) — مفتاح مركّب مع المؤسسة
 db.exec(`
  CREATE TABLE IF NOT EXISTS app_settings (
    tenant_id TEXT NOT NULL,
    key TEXT NOT NULL,
    value TEXT,
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (tenant_id, key)
  );
`);

// --- تعدد المؤسسات (المرحلة 2) ---
// جدول المؤسسات، والمؤسسة الافتراضية التي تُنسب إليها كل البيانات الحالية.
db.exec(`
  CREATE TABLE IF NOT EXISTS institutions (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL,
    slug TEXT NOT NULL UNIQUE,
    plan TEXT NOT NULL DEFAULT 'trial',
    disabled_at TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
`);
db.prepare(
  "INSERT INTO institutions (id, name, slug, plan) VALUES (?, ?, ?, 'trial') ON CONFLICT(id) DO NOTHING",
).run(DEFAULT_TENANT_ID, 'المؤسسة الافتراضية', DEFAULT_TENANT_SLUG);

// ترقية قاعدة قديمة: app_settings بمفتاح واحد → مفتاح (مؤسسة، مفتاح).
const settingColumns = allRows<{ name: string }>('PRAGMA table_info(app_settings)');
if (!settingColumns.some((column) => column.name === 'tenant_id')) {
  db.exec('BEGIN');
  try {
    db.exec(`
      CREATE TABLE app_settings_tenant (
        tenant_id TEXT NOT NULL,
        key TEXT NOT NULL,
        value TEXT,
        updated_at TEXT NOT NULL DEFAULT (datetime('now')),
        PRIMARY KEY (tenant_id, key)
      )
    `);
    db.exec(`
      INSERT INTO app_settings_tenant (tenant_id, key, value, updated_at)
      SELECT '${DEFAULT_TENANT_ID}', key, value, updated_at FROM app_settings
    `);
    db.exec('DROP TABLE app_settings');
    db.exec('ALTER TABLE app_settings_tenant RENAME TO app_settings');
    db.exec('COMMIT');
    logger.info('ترقية المخطط: تعدد المؤسسات في app_settings');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

// كل جدول بيانات يحمل مؤسسته؛ الصفوف القائمة تُنسب للمؤسسة الافتراضية.
const TENANT_TABLES = [
  'users',
  'lab_rooms',
  'inventory',
  'borrowing_sessions',
  'borrowing_items',
  'material_requests',
  'material_request_items',
  'schedules',
  'qc_checks',
  'experiments',
  'stock_movements',
  'activity_log',
  'item_aliases',
];
for (const table of TENANT_TABLES) {
  ensureColumn(table, 'tenant_id', `TEXT NOT NULL DEFAULT '${DEFAULT_TENANT_ID}'`);
  ensureIndex(`CREATE INDEX IF NOT EXISTS idx_${table}_tenant ON ${table}(tenant_id)`);
}
// ترقية: إزالة القيد UNIQUE العالمي على username/code/name وجعله مركّباً (tenant_id, ...)
// (SQLite لا يدعم DROP CONSTRAINT، لذا نعيد بناء الجداول عند الحاجة).
function hasUniqueIndex(table: string, columns: string[]): boolean {
  const indexes = allRows<{ name: string; unique: number }>(`PRAGMA index_list(${table})`);
  for (const idx of indexes) {
    if (!idx.unique) continue;
    const info = allRows<{ name: string }>(`PRAGMA index_info(${idx.name})`);
    if (info.map((row) => row.name).join(',') === columns.join(',')) return true;
  }
  return false;
}

if (!hasUniqueIndex('users', ['tenant_id', 'username'])) {
  db.exec('PRAGMA foreign_keys = OFF');
  db.exec('BEGIN');
  try {
    db.exec(`
      CREATE TABLE users_tenant (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        tenant_id TEXT NOT NULL DEFAULT '${DEFAULT_TENANT_ID}',
        username TEXT NOT NULL,
        full_name TEXT NOT NULL,
        role TEXT NOT NULL CHECK (role IN ('super_admin','lab_manager','teacher','administration')),
        phone TEXT,
        password_hash TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        specialty TEXT,
        UNIQUE (tenant_id, username)
      )
    `);
    db.exec(`
      INSERT INTO users_tenant (id, tenant_id, username, full_name, role, phone, password_hash, created_at, specialty)
      SELECT id, tenant_id, username, full_name, role, phone, password_hash, created_at, specialty FROM users
    `);
    db.exec('DROP TABLE users');
    db.exec('ALTER TABLE users_tenant RENAME TO users');
    db.exec('CREATE INDEX IF NOT EXISTS idx_users_tenant_role ON users(tenant_id, role)');
    db.exec('COMMIT');
    logger.info('ترقية المخطط: إعادة بناء users (مفاتيح tenant + أدوار)');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
  db.exec('PRAGMA foreign_keys = ON');
}

if (!hasUniqueIndex('lab_rooms', ['tenant_id', 'name'])) {
  db.exec('PRAGMA foreign_keys = OFF');
  db.exec('BEGIN');
  try {
    db.exec(`
      CREATE TABLE lab_rooms_tenant (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        tenant_id TEXT NOT NULL DEFAULT '${DEFAULT_TENANT_ID}',
        name TEXT NOT NULL,
        capacity INTEGER NOT NULL DEFAULT 24,
        location TEXT,
        UNIQUE (tenant_id, name)
      )
    `);
    db.exec(`
      INSERT INTO lab_rooms_tenant (id, tenant_id, name, capacity, location)
      SELECT id, tenant_id, name, capacity, location FROM lab_rooms
    `);
    db.exec('DROP TABLE lab_rooms');
    db.exec('ALTER TABLE lab_rooms_tenant RENAME TO lab_rooms');
    db.exec('COMMIT');
    logger.info('ترقية المخطط: إعادة بناء lab_rooms (مفاتيح tenant)');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
  db.exec('PRAGMA foreign_keys = ON');
}

if (!hasUniqueIndex('inventory', ['tenant_id', 'code'])) {
  db.exec('PRAGMA foreign_keys = OFF');
  db.exec('BEGIN');
  try {
    db.exec(`
      CREATE TABLE inventory_tenant (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        tenant_id TEXT NOT NULL DEFAULT '${DEFAULT_TENANT_ID}',
        code TEXT NOT NULL,
        name TEXT NOT NULL,
        category TEXT NOT NULL CHECK (category IN ('apparatus','glassware','chemical')),
        quantity INTEGER NOT NULL DEFAULT 0,
        available_quantity INTEGER NOT NULL DEFAULT 0,
        unit TEXT NOT NULL DEFAULT 'قطعة',
        location TEXT,
        min_quantity INTEGER NOT NULL DEFAULT 1,
        expiry_date TEXT,
        deleted_at TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        formula TEXT,
        danger_level TEXT,
        supplier TEXT,
        invoice_no TEXT,
        owner_no TEXT,
        purchase_date TEXT,
        cost REAL,
        name_ar TEXT,
        UNIQUE (tenant_id, code)
      )
    `);
    db.exec(`
      INSERT INTO inventory_tenant (id, tenant_id, code, name, category, quantity, available_quantity, unit, location, min_quantity, expiry_date, deleted_at, created_at, formula, danger_level, supplier, invoice_no, owner_no, purchase_date, cost, name_ar)
      SELECT id, tenant_id, code, name, category, quantity, available_quantity, unit, location, min_quantity, expiry_date, deleted_at, created_at, formula, danger_level, supplier, invoice_no, owner_no, purchase_date, cost, name_ar FROM inventory
    `);
    db.exec('DROP TABLE inventory');
    db.exec('ALTER TABLE inventory_tenant RENAME TO inventory');
    db.exec('COMMIT');
    logger.info('ترقية المخطط: إعادة بناء inventory (مفاتيح tenant)');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
  db.exec('PRAGMA foreign_keys = ON');
}

// مفتاح المرادفات مركّب مع المؤسسة حتى لا يتعارض اسم الصنف بين مؤسستين.
if (!hasUniqueIndex('item_aliases', ['tenant_id', 'inventory_id', 'alias'])) {
  db.exec('PRAGMA foreign_keys = OFF');
  db.exec('BEGIN');
  try {
    db.exec(`
      CREATE TABLE item_aliases_tenant (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        tenant_id TEXT NOT NULL DEFAULT '${DEFAULT_TENANT_ID}',
        inventory_id INTEGER NOT NULL REFERENCES inventory(id) ON DELETE CASCADE,
        alias TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        UNIQUE (tenant_id, inventory_id, alias)
      )
    `);
    db.exec(`
      INSERT INTO item_aliases_tenant (id, tenant_id, inventory_id, alias, created_at)
      SELECT id, tenant_id, inventory_id, alias, created_at FROM item_aliases
    `);
    db.exec('DROP TABLE item_aliases');
    db.exec('ALTER TABLE item_aliases_tenant RENAME TO item_aliases');
    db.exec('COMMIT');
    logger.info('ترقية المخطط: مفتاح فريد مركّب لـitem_aliases');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
  db.exec('PRAGMA foreign_keys = ON');
}

ensureIndex('CREATE INDEX IF NOT EXISTS idx_inventory_tenant_category ON inventory(tenant_id, category, deleted_at)');
ensureIndex('CREATE INDEX IF NOT EXISTS idx_users_tenant_role ON users(tenant_id, role)');
ensureIndex('CREATE INDEX IF NOT EXISTS idx_stock_movements_tenant_date ON stock_movements(tenant_id, movement_date)');

ensureColumn('borrowing_sessions', 'level', 'TEXT');
ensureColumn('borrowing_sessions', 'due_date', 'TEXT');
ensureColumn('borrowing_sessions', 'report_no', 'TEXT');
ensureColumn('borrowing_items', 'notes', 'TEXT');

// ترقية: الحقول الكيميائية وبيانات الشراء داخل بطاقة الصنف
ensureColumn('inventory', 'formula', 'TEXT');
ensureColumn('inventory', 'danger_level', 'TEXT');
ensureColumn('inventory', 'supplier', 'TEXT');
ensureColumn('inventory', 'invoice_no', 'TEXT');
ensureColumn('inventory', 'owner_no', 'TEXT');
ensureColumn('inventory', 'purchase_date', 'TEXT');
ensureColumn('inventory', 'cost', 'REAL');
ensureColumn('inventory', 'name_ar', 'TEXT');

// ترقية: هاتف الأستاذ/المستخدم
ensureColumn('users', 'phone', 'TEXT');

// ترقية: تخصص الأستاذ (علوم فيزيائية / علوم الطبيعة والحياة)
ensureColumn('users', 'specialty', 'TEXT');

// رصيد افتتاحي لسجل الحركات: يُسجّل مرة واحدة للأصناف الموجودة قبل إنشاء السجل.
try {
  db.exec(`
    INSERT INTO stock_movements (item_id, type, quantity, balance_after, reason, movement_date, username)
    SELECT id, 'in', quantity, quantity, 'رصيد افتتاحي', date(created_at), 'النظام'
    FROM inventory
    WHERE deleted_at IS NULL AND quantity > 0
      AND NOT EXISTS (SELECT 1 FROM stock_movements)
  `);
} catch {
  // لا تُفشل بدء التشغيل إن كانت قاعدة البيانات قديمة أو مقفلة
}

// ترقية: حالة الحصة (مبرمجة / منجزة / ملغاة)
ensureColumn('schedules', 'status', "TEXT NOT NULL DEFAULT 'scheduled'");

// فهارس الاستعلامات الساخنة: البحث بالرمز/الاسم، تصفية الفئة، الحصص، والإعارات
function ensureIndex(sql: string): void {
  try {
    db.exec(sql);
  } catch {
    // لا تُفشل بدء التشغيل إن كانت قاعدة البيانات قديمة أو مقفلة
  }
}

/** كل فهرس يبدأ بـtenant_id: يُعاد بناؤه مرة واحدة إن كان قديماً بلا مؤسسة. */
function ensureTenantIndex(name: string, table: string, columns: string, unique = false): void {
  const info = allRows<{ name: string }>(`PRAGMA index_info(${name})`);
  if (info.length > 0 && info[0].name !== 'tenant_id') {
    db.exec(`DROP INDEX IF EXISTS ${name}`);
    logger.info(`ترقية المخطط: إعادة بناء الفهرس ${name} بـtenant_id`);
  }
  ensureIndex(`CREATE ${unique ? 'UNIQUE ' : ''}INDEX IF NOT EXISTS ${name} ON ${table}(${columns})`);
}

ensureTenantIndex('idx_inventory_code', 'inventory', 'tenant_id, code');
ensureTenantIndex('idx_inventory_category', 'inventory', 'tenant_id, category, deleted_at');
ensureTenantIndex('idx_inventory_name', 'inventory', 'tenant_id, name');
ensureTenantIndex('idx_schedules_slot', 'schedules', 'tenant_id, day_of_week, start_time');
ensureTenantIndex('idx_borrowing_items_inventory', 'borrowing_items', 'tenant_id, inventory_id');
ensureTenantIndex('idx_material_requests_status', 'material_requests', 'tenant_id, status');
ensureTenantIndex('idx_material_requests_teacher', 'material_requests', 'tenant_id, teacher_id, status');
ensureTenantIndex('idx_material_request_items_request', 'material_request_items', 'tenant_id, request_id');
ensureTenantIndex('idx_sessions_date', 'borrowing_sessions', 'tenant_id, session_date');
ensureTenantIndex('idx_items_session', 'borrowing_items', 'tenant_id, session_id');
ensureTenantIndex('idx_qc_date', 'qc_checks', 'tenant_id, check_date');
ensureTenantIndex('idx_experiments_stage', 'experiments', 'tenant_id, stage');
ensureTenantIndex('idx_movements_date', 'stock_movements', 'tenant_id, movement_date');
ensureTenantIndex('idx_movements_item', 'stock_movements', 'tenant_id, item_id');
ensureTenantIndex('idx_activity_created', 'activity_log', 'tenant_id, created_at');
ensureTenantIndex('idx_aliases_item', 'item_aliases', 'tenant_id, inventory_id');

// منع تكرار حصص استعمال الزمن: تنظيف أي تكرار قائم ثم قيد UNIQUE على التطابقة التامة.
try {
  const duplicate = db
    .prepare(
      `SELECT COUNT(*) AS total FROM (
         SELECT 1 FROM schedules
         GROUP BY tenant_id, teacher_id, day_of_week, start_time, end_time, class_name, subject,
                  COALESCE(room_id, -1), status
         HAVING COUNT(*) > 1
       )`,
    )
    .get() as { total: number };
  if (duplicate.total > 0) {
    const removed = db
      .prepare(
        `DELETE FROM schedules
         WHERE id NOT IN (
           SELECT MIN(id) FROM schedules
           GROUP BY tenant_id, teacher_id, day_of_week, start_time, end_time, class_name, subject,
                    COALESCE(room_id, -1), status
         )`,
      )
      .run();
    logger.warn('حُذفت حصص استعمال زمن مكررة', { removed: Number(removed.changes) });
  }
  ensureTenantIndex(
    'idx_schedules_unique',
    'schedules',
    'tenant_id, teacher_id, day_of_week, start_time, end_time, class_name, subject, COALESCE(room_id, -1), status',
    true,
  );
} catch (error) {
  logger.warn('تعذّر إنشاء قيد منع تكرار الحصص', {
    message: error instanceof Error ? error.message : String(error),
  });
}

logger.debug('قاعدة البيانات جاهزة', { path: DB_PATH });

export type SqlParam = string | number | null;

export function allRows<T>(sql: string, ...params: SqlParam[]): T[] {
  return db.prepare(sql).all(...params) as unknown as T[];
}

export function oneRow<T>(sql: string, ...params: SqlParam[]): T | undefined {
  return db.prepare(sql).get(...params) as unknown as T | undefined;
}

export function run(sql: string, ...params: SqlParam[]): { changes: number; lastInsertRowid: number } {
  const result = db.prepare(sql).run(...params);
  return { changes: Number(result.changes), lastInsertRowid: Number(result.lastInsertRowid) };
}

/** تنفيذ عملية داخل معاملة واحدة. */
export function transaction<T>(fn: () => T): T {
  db.exec('BEGIN');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}
