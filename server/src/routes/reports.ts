import { Router } from 'express';
import { requireAuth, requirePermission } from '../middleware/auth.ts';
import {
  TABLE_REPORTS,
  coverage,
  daily,
  dailyCsv,
  dailyXls,
  tableReport,
  tableReportCsv,
  tableReportXls,
  weekly,
  weeklyCsv,
  weeklyXls,
} from '../controllers/report-controller.ts';

const router = Router();

// تغطية التقارير الأسبوعية والأسابيع الناقصة
router.get('/coverage', requireAuth, requirePermission('reports.export'), coverage);

// تقارير اليوم والأسبوع
router.get('/daily', requireAuth, requirePermission('reports.export'), daily);
router.get('/daily.csv', requireAuth, requirePermission('reports.export'), dailyCsv);
router.get('/daily.xls', requireAuth, requirePermission('reports.export'), dailyXls);
router.get('/weekly', requireAuth, requirePermission('reports.export'), weekly);
router.get('/weekly.csv', requireAuth, requirePermission('reports.export'), weeklyCsv);
router.get('/weekly.xls', requireAuth, requirePermission('reports.export'), weeklyXls);

// تقارير جدولية: teachers | equipment | chemicals | late
// مسارات صريحة (لا استخدام `:type` بسبب معالجة النقطة في Express 5)
for (const type of TABLE_REPORTS) {
  router.get(`/${type}`, requireAuth, requirePermission('reports.export'), tableReport(type));
  router.get(`/${type}.csv`, requireAuth, requirePermission('reports.export'), tableReportCsv(type));
  router.get(`/${type}.xls`, requireAuth, requirePermission('reports.export'), tableReportXls(type));
}

export default router;
