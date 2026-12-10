-- Amin-Lab Genie — PostgreSQL schema (Phase 4)
-- Run: psql "$DATABASE_URL" -f server/src/schema.postgres.sql
-- RLS: application sets `SET app.tenant_id = '<uuid>'` per request (or uses a connection proxy).

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE IF NOT EXISTS institutions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  plan TEXT NOT NULL DEFAULT 'trial',
  disabled_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO institutions (id, name, slug, plan)
VALUES ('00000000-0000-0000-0000-000000000001', 'المؤسسة الافتراضية', 'default', 'trial')
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  tenant_id UUID NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001' REFERENCES institutions(id),
  username TEXT NOT NULL,
  full_name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('super_admin','lab_manager','teacher','administration')),
  phone TEXT,
  password_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  specialty TEXT,
  UNIQUE (tenant_id, username)
);
CREATE INDEX IF NOT EXISTS idx_users_tenant_role ON users (tenant_id, role);

CREATE TABLE IF NOT EXISTS lab_rooms (
  id SERIAL PRIMARY KEY,
  tenant_id UUID NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001' REFERENCES institutions(id),
  name TEXT NOT NULL,
  capacity INTEGER NOT NULL DEFAULT 24,
  location TEXT,
  UNIQUE (tenant_id, name)
);

CREATE TABLE IF NOT EXISTS inventory (
  id SERIAL PRIMARY KEY,
  tenant_id UUID NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001' REFERENCES institutions(id),
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('apparatus','glassware','chemical')),
  quantity INTEGER NOT NULL DEFAULT 0,
  available_quantity INTEGER NOT NULL DEFAULT 0,
  unit TEXT NOT NULL DEFAULT 'قطعة',
  location TEXT,
  min_quantity INTEGER NOT NULL DEFAULT 1,
  expiry_date DATE,
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  formula TEXT,
  danger_level TEXT,
  supplier TEXT,
  invoice_no TEXT,
  owner_no TEXT,
  purchase_date DATE,
  cost NUMERIC,
  name_ar TEXT,
  UNIQUE (tenant_id, code)
);
CREATE INDEX IF NOT EXISTS idx_inventory_tenant_category ON inventory (tenant_id, category, deleted_at);
CREATE INDEX IF NOT EXISTS idx_inventory_code ON inventory (tenant_id, code);
CREATE INDEX IF NOT EXISTS idx_inventory_name ON inventory (tenant_id, name);

CREATE TABLE IF NOT EXISTS borrowing_sessions (
  id SERIAL PRIMARY KEY,
  tenant_id UUID NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001' REFERENCES institutions(id),
  teacher_id INTEGER NOT NULL REFERENCES users(id),
  room_id INTEGER REFERENCES lab_rooms(id),
  level TEXT,
  class_name TEXT NOT NULL,
  subject TEXT NOT NULL,
  session_date DATE NOT NULL,
  start_time TEXT NOT NULL,
  end_time TEXT NOT NULL,
  due_date DATE,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','partial','returned')),
  notes TEXT,
  report_no TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_sessions_date ON borrowing_sessions (tenant_id, session_date);
CREATE INDEX IF NOT EXISTS idx_borrowing_sessions_tenant ON borrowing_sessions (tenant_id);

CREATE TABLE IF NOT EXISTS borrowing_items (
  id SERIAL PRIMARY KEY,
  tenant_id UUID NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001' REFERENCES institutions(id),
  session_id INTEGER NOT NULL REFERENCES borrowing_sessions(id) ON DELETE CASCADE,
  inventory_id INTEGER NOT NULL REFERENCES inventory(id),
  quantity_out INTEGER NOT NULL,
  quantity_returned INTEGER NOT NULL DEFAULT 0,
  condition_out TEXT NOT NULL DEFAULT 'good',
  condition_in TEXT,
  damaged INTEGER NOT NULL DEFAULT 0,
  notes TEXT
);
CREATE INDEX IF NOT EXISTS idx_items_session ON borrowing_items (tenant_id, session_id);
CREATE INDEX IF NOT EXISTS idx_borrowing_items_inventory ON borrowing_items (tenant_id, inventory_id);
CREATE INDEX IF NOT EXISTS idx_borrowing_items_tenant ON borrowing_items (tenant_id);

CREATE TABLE IF NOT EXISTS material_requests (
  id SERIAL PRIMARY KEY,
  tenant_id UUID NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001' REFERENCES institutions(id),
  teacher_id INTEGER NOT NULL REFERENCES users(id),
  session_date DATE NOT NULL,
  start_time TEXT NOT NULL,
  end_time TEXT NOT NULL,
  class_name TEXT NOT NULL,
  subject TEXT NOT NULL,
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','cancelled')),
  admin_note TEXT,
  session_id INTEGER REFERENCES borrowing_sessions(id) ON DELETE SET NULL,
  decided_by INTEGER REFERENCES users(id),
  decided_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_material_requests_teacher ON material_requests (tenant_id, teacher_id, status);
CREATE INDEX IF NOT EXISTS idx_material_requests_status ON material_requests (tenant_id, status);
CREATE INDEX IF NOT EXISTS idx_material_requests_tenant ON material_requests (tenant_id);

CREATE TABLE IF NOT EXISTS material_request_items (
  id SERIAL PRIMARY KEY,
  tenant_id UUID NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001' REFERENCES institutions(id),
  request_id INTEGER NOT NULL REFERENCES material_requests(id) ON DELETE CASCADE,
  inventory_id INTEGER NOT NULL REFERENCES inventory(id),
  quantity INTEGER NOT NULL CHECK (quantity > 0)
);
CREATE INDEX IF NOT EXISTS idx_material_request_items_request ON material_request_items (tenant_id, request_id);

CREATE TABLE IF NOT EXISTS schedules (
  id SERIAL PRIMARY KEY,
  tenant_id UUID NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001' REFERENCES institutions(id),
  teacher_id INTEGER NOT NULL REFERENCES users(id),
  room_id INTEGER REFERENCES lab_rooms(id),
  class_name TEXT NOT NULL,
  subject TEXT NOT NULL,
  day_of_week INTEGER NOT NULL CHECK (day_of_week BETWEEN 0 AND 6),
  start_time TEXT NOT NULL,
  end_time TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled','done','cancelled')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_schedules_slot ON schedules (tenant_id, day_of_week, start_time);
CREATE INDEX IF NOT EXISTS idx_schedules_tenant ON schedules (tenant_id);

CREATE TABLE IF NOT EXISTS qc_checks (
  id SERIAL PRIMARY KEY,
  tenant_id UUID NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001' REFERENCES institutions(id),
  inventory_id INTEGER NOT NULL REFERENCES inventory(id) ON DELETE CASCADE,
  check_date DATE NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('ok','low','expired','damaged')),
  quantity_found INTEGER NOT NULL,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_qc_date ON qc_checks (tenant_id, check_date);
CREATE INDEX IF NOT EXISTS idx_qc_tenant ON qc_checks (tenant_id);

CREATE TABLE IF NOT EXISTS experiments (
  id SERIAL PRIMARY KEY,
  tenant_id UUID NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001' REFERENCES institutions(id),
  stage TEXT NOT NULL CHECK (stage IN ('middle','secondary')),
  level TEXT NOT NULL,
  subject TEXT,
  title TEXT NOT NULL,
  objective TEXT,
  materials TEXT,
  duration_minutes INTEGER,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_experiments_stage ON experiments (tenant_id, stage);
CREATE INDEX IF NOT EXISTS idx_experiments_tenant ON experiments (tenant_id);

CREATE TABLE IF NOT EXISTS stock_movements (
  id SERIAL PRIMARY KEY,
  tenant_id UUID NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001' REFERENCES institutions(id),
  item_id INTEGER NOT NULL REFERENCES inventory(id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK (type IN ('in','consume','damage','adjust')),
  quantity INTEGER NOT NULL,
  balance_after INTEGER NOT NULL,
  reason TEXT,
  movement_date DATE NOT NULL DEFAULT (CURRENT_DATE),
  user_id INTEGER,
  username TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_movements_date ON stock_movements (tenant_id, movement_date);
CREATE INDEX IF NOT EXISTS idx_movements_item ON stock_movements (tenant_id, item_id);
CREATE INDEX IF NOT EXISTS idx_stock_movements_tenant ON stock_movements (tenant_id);

CREATE TABLE IF NOT EXISTS activity_log (
  id SERIAL PRIMARY KEY,
  tenant_id UUID NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001' REFERENCES institutions(id),
  user_id INTEGER,
  username TEXT,
  action TEXT NOT NULL,
  details TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_activity_created ON activity_log (tenant_id, created_at);
CREATE INDEX IF NOT EXISTS idx_activity_tenant ON activity_log (tenant_id);

CREATE TABLE IF NOT EXISTS item_aliases (
  id SERIAL PRIMARY KEY,
  tenant_id UUID NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001' REFERENCES institutions(id),
  inventory_id INTEGER NOT NULL REFERENCES inventory(id) ON DELETE CASCADE,
  alias TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, inventory_id, alias)
);
CREATE INDEX IF NOT EXISTS idx_aliases_item ON item_aliases (tenant_id, inventory_id);

CREATE TABLE IF NOT EXISTS app_settings (
  tenant_id UUID NOT NULL REFERENCES institutions(id),
  key TEXT NOT NULL,
  value TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, key)
);

-- Row-Level Security (defense in depth; app also filters by tenant_id)
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE lab_rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE inventory ENABLE ROW LEVEL SECURITY;
ALTER TABLE borrowing_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE borrowing_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE material_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE material_request_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE schedules ENABLE ROW LEVEL SECURITY;
ALTER TABLE qc_checks ENABLE ROW LEVEL SECURITY;
ALTER TABLE experiments ENABLE ROW LEVEL SECURITY;
ALTER TABLE stock_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE activity_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE item_aliases ENABLE ROW LEVEL SECURITY;
ALTER TABLE app_settings ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE t TEXT;
BEGIN
  FOR t IN SELECT unnest(ARRAY['users','lab_rooms','inventory','borrowing_sessions','borrowing_items','material_requests','material_request_items','schedules','qc_checks','experiments','stock_movements','activity_log','item_aliases','app_settings']) LOOP
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON %I', t);
    EXECUTE format('CREATE POLICY tenant_isolation ON %I USING (tenant_id = current_setting(''app.tenant_id'', true)::uuid) WITH CHECK (tenant_id = current_setting(''app.tenant_id'', true)::uuid)', t);
  END LOOP;
END$$;
