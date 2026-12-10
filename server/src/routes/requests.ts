import { Router } from 'express';
import { requireAuth, requirePermission } from '../middleware/auth.ts';
import * as controller from '../controllers/requestController.ts';

const router = Router();

router.get('/', requireAuth, controller.list);
router.get('/pending-count', requireAuth, controller.pending);
router.post('/', requireAuth, requirePermission('requests.create'), controller.create);
router.get('/:id', requireAuth, controller.getOne);
router.post('/:id/approve', requireAuth, requirePermission('requests.decide'), controller.approve);
router.post('/:id/reject', requireAuth, requirePermission('requests.decide'), controller.reject);
router.post('/:id/cancel', requireAuth, controller.cancel);

export default router;
