import { Router } from 'express';
import { requireAuth, requirePermission, requireRole } from '../middleware/auth.ts';
import { validateBody } from '../middleware/validation.ts';
import * as controller from '../controllers/scheduleController.ts';

const router = Router();

router.get('/', requireAuth, controller.list);
router.get('/summary', requireAuth, controller.summary);
router.post(
  '/',
  requireAuth,
  requireRole('super_admin', 'lab_manager', 'teacher'),
  validateBody({
    teacher_id: { type: 'int', min: 1 },
    room_id: { type: 'int', min: 1 },
    class_name: { type: 'string', required: true, minLength: 2, maxLength: 80 },
    subject: { type: 'string', required: true, minLength: 2, maxLength: 80 },
    day_of_week: { type: 'int', required: true, min: 0, max: 6 },
    start_time: { type: 'time', required: true },
    end_time: { type: 'time', required: true },
  }),
  controller.create,
);
router.put(
  '/:id',
  requireAuth,
  requireRole('super_admin', 'lab_manager', 'teacher'),
  validateBody({
    teacher_id: { type: 'int', min: 1 },
    room_id: { type: 'int', min: 1 },
    class_name: { type: 'string', required: true, minLength: 2, maxLength: 80 },
    subject: { type: 'string', required: true, minLength: 2, maxLength: 80 },
    day_of_week: { type: 'int', required: true, min: 0, max: 6 },
    start_time: { type: 'time', required: true },
    end_time: { type: 'time', required: true },
  }),
  controller.update,
);
router.delete('/:id', requireAuth, requireRole('super_admin', 'lab_manager', 'teacher'), controller.remove);
router.post('/clear', requireAuth, requirePermission('settings.write'), controller.clearAll);

export const roomsRouter = Router();
roomsRouter.get('/', requireAuth, controller.rooms);
roomsRouter.post(
  '/',
  requireAuth,
  requirePermission('settings.write'),
  validateBody({
    name: { type: 'string', required: true, minLength: 2, maxLength: 80 },
    capacity: { type: 'int', min: 1, max: 500 },
    location: { type: 'string', maxLength: 80 },
  }),
  controller.addRoom,
);
roomsRouter.put(
  '/:id',
  requireAuth,
  requirePermission('settings.write'),
  validateBody({
    name: { type: 'string', required: true, minLength: 2, maxLength: 80 },
    capacity: { type: 'int', min: 1, max: 500 },
    location: { type: 'string', maxLength: 80 },
  }),
  controller.editRoom,
);
roomsRouter.delete('/:id', requireAuth, requirePermission('settings.write'), controller.removeRoom);

export default router;
