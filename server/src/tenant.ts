import { AsyncLocalStorage } from 'node:async_hooks';

/**
 * سياق المؤسسة (tenant) — المرحلة 2.
 *
 * المؤسسة الافتراضية تأخذ معرّفاً ثابتاً حتى تُنسب كل الصفوف الموجودة مسبقاً
 * إليها في الترقية. كل طلب مصادَق يحمل مؤسسته في الرمز، والميدلوير يفتح
 * السياق قبل تنفيذ أي استعلام، والطبقات النموذجية تقرأ المعرّف منه فقط —
 * لا يُقبل معرّف مؤسسة من جسم الطلب أو من الرابط.
 *
 * عند غياب سياق (تعبئة أولية، نسخ احتياطي، اختبارات مباشرة) يُستعمل المعرّف
 * الافتراضي صراحةً؛ وهذا لا يفتح باباً لتسريب بين مؤسستين لأنه لا يوجد طلب
 * مستخدم بلا سياق.
 */

export const DEFAULT_TENANT_ID = '00000000-0000-0000-0000-000000000001';
export const DEFAULT_TENANT_SLUG = 'default';

export type Tenant = {
  id: string;
  name: string;
  slug: string;
  plan: string;
  disabled_at: string | null;
};

const storage = new AsyncLocalStorage<Tenant>();

export function runWithTenant<T>(tenant: Tenant, fn: () => T): T {
  return storage.run(tenant, fn);
}

export function currentTenant(): Tenant | null {
  return storage.getStore() ?? null;
}

/** معرّف المؤسسة الحالية، أو الافتراضية خارج سياق الطلب. */
export function currentTenantId(): string {
  return storage.getStore()?.id ?? DEFAULT_TENANT_ID;
}
