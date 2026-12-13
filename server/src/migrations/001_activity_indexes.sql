-- فهارس سجل النشاط: البحث عن محاولات الدخول الفاشلة وتسلسل الأحداث.
CREATE INDEX IF NOT EXISTS idx_activity_action_created ON activity_log (action, created_at);
CREATE INDEX IF NOT EXISTS idx_activity_tenant_created ON activity_log (tenant_id, created_at);
