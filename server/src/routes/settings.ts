import { Router } from 'express';
import { networkInterfaces } from 'node:os';
import { requireAuth, requirePermission } from '../middleware/auth.ts';
import { validateBody } from '../middleware/validation.ts';
import { PORT } from '../config.ts';
import {
  activate,
  activity,
  backups,
  clearLog,
  deactivate,
  downloadBackup,
  makeBackup,
  resetDemo,
  wipeData,
  generateLicenseKey,
  info,
  institution,
  summary,
  license,
  listLicenseKeys,
  revokeLicenseKey,
  importLicenseKey,
  exportLicenseKey,
  updateInstitutionInfo,
} from '../controllers/settingsController.ts';

const router = Router();

/**
 * روابط تطبيق الأساتذة: عنوان الشبكة المحلية وعنوان Tailscale
 * (نطاق 100.64.0.0/10) الذي يصل إلى الخادم من أي شبكة Wi-Fi أو بيانات الهاتف.
 */
router.get('/teacher-link', requireAuth, requirePermission('settings.write'), (_req, res) => {
  const addresses: { url: string; kind: 'tailscale' | 'lan'; iface: string }[] = [];
  for (const [name, entries] of Object.entries(networkInterfaces())) {
    for (const entry of entries ?? []) {
      if (String(entry.family) !== 'IPv4' || entry.internal) continue;
      const [a, b] = entry.address.split('.').map(Number);
      const isTailscale = a === 100 && b >= 64 && b <= 127;
      addresses.push({
        url: `http://${entry.address}:${PORT}/mobile/index.html`,
        kind: isTailscale ? 'tailscale' : 'lan',
        iface: name,
      });
    }
  }
  addresses.sort((left, right) => (left.kind === right.kind ? 0 : left.kind === 'tailscale' ? -1 : 1));
  res.json({ port: PORT, addresses, recommended: addresses[0]?.url ?? null });
});

router.get('/', requireAuth, info);
router.get('/summary', requireAuth, summary);

router.get('/license', requireAuth, license);
router.put(
  '/license',
  requireAuth,
  requirePermission('settings.write'),
  validateBody({
    key: { type: 'string', required: true, minLength: 4, maxLength: 40 },
    duration_days: { type: 'number', min: 0, max: 36500 },
  }),
  activate,
);
router.delete('/license', requireAuth, requirePermission('settings.write'), deactivate);

router.get('/activity', requireAuth, requirePermission('audit.read'), activity);
router.delete('/activity', requireAuth, requirePermission('settings.write'), clearLog);
router.post('/reset-demo', requireAuth, requirePermission('settings.write'), resetDemo);
router.post('/wipe', requireAuth, requirePermission('settings.write'), wipeData);

router.get('/backups', requireAuth, requirePermission('settings.write'), backups);
router.post('/backups', requireAuth, requirePermission('settings.write'), makeBackup);
router.get('/backups/:file', requireAuth, requirePermission('settings.write'), downloadBackup);

router.get('/licenses', requireAuth, requirePermission('settings.write'), listLicenseKeys);
router.post(
  '/licenses',
  requireAuth,
  requirePermission('settings.write'),
  validateBody({ type: { type: 'string', required: true, minLength: 3, maxLength: 20 } }),
  generateLicenseKey,
);
router.post(
  '/licenses/revoke',
  requireAuth,
  requirePermission('settings.write'),
  validateBody({ key: { type: 'string', required: true, minLength: 4, maxLength: 40 } }),
  revokeLicenseKey,
);
router.post('/licenses/import', requireAuth, requirePermission('settings.write'), importLicenseKey);
router.get('/licenses/:key/export', requireAuth, requirePermission('settings.write'), exportLicenseKey);

// متاح قبل تسجيل الدخول: تحتاجه صفحة الدخول لعرض شعار المؤسسة
router.get('/institution', institution);

router.put(
  '/institution',
  requireAuth,
  requirePermission('settings.write'),
  validateBody({
    name: { type: 'string', maxLength: 160, allowEmpty: true },
    name_fr: { type: 'string', maxLength: 160, allowEmpty: true },
    logo: { type: 'string', maxLength: 400_000, allowEmpty: true },
    logo_in_print: { type: 'boolean' },
    signature_lab: { type: 'string', maxLength: 120, allowEmpty: true },
    signature_lab_fr: { type: 'string', maxLength: 120, allowEmpty: true },
    signature_counselor: { type: 'string', maxLength: 120, allowEmpty: true },
    signature_counselor_fr: { type: 'string', maxLength: 120, allowEmpty: true },
    signature_director: { type: 'string', maxLength: 120, allowEmpty: true },
    signature_director_fr: { type: 'string', maxLength: 120, allowEmpty: true },
    app_name: { type: 'string', maxLength: 60, allowEmpty: true },
    language: { type: 'string', maxLength: 5 },
    primary_color: { type: 'string', maxLength: 9 },
  }),
  updateInstitutionInfo,
);

export default router;
