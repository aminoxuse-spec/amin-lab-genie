import { Router } from 'express';
import { requireAuth, requireRole } from '../middleware/auth.ts';
import { validateBody } from '../middleware/validation.ts';
import * as controller from '../controllers/adminController.ts';

/** إشراف المنصة: كل المسارات هنا للمدير العام فقط، وكل عملية تُسجَّل في activity_log. */
const router = Router();

router.use(requireAuth, requireRole('super_admin'));

router.get('/stats', controller.stats);

router.get('/institutions', controller.list);

router.post(
  '/institutions',
  validateBody({
    name: { type: 'string', required: true, minLength: 2, maxLength: 120 },
    slug: { type: 'string', required: true, minLength: 2, maxLength: 40 },
    plan: { type: 'enum', enum: ['trial', 'basic', 'pro'] },
    admin_username: { type: 'string', minLength: 3, maxLength: 40 },
    admin_password: { type: 'string', minLength: 12, maxLength: 120 },
  }),
  controller.create,
);

router.post('/institutions/:id/disable', controller.disable);
router.post('/institutions/:id/enable', controller.enable);

export default router;
