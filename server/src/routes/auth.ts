import { Router } from 'express';
import { requireAuth, requirePermission } from '../middleware/auth.ts';
import { validateBody } from '../middleware/validation.ts';
import { loginRateLimit } from '../middleware/rateLimit.ts';
import * as controller from '../controllers/authController.ts';

const router = Router();

router.post(
  '/login',
  validateBody({
    username: { type: 'string', required: true, minLength: 3, maxLength: 40 },
    password: { type: 'string', required: true, minLength: 6, maxLength: 120 },
    // اختياري: slug المؤسسة. غيابه يعني المؤسسة الافتراضية.
    institution: { type: 'string', maxLength: 60, allowEmpty: true },
  }),
  loginRateLimit(),
  controller.login,
);

router.get('/me', requireAuth, controller.me);

router.post('/logout-all', requireAuth, controller.logoutAll);

router.post(
  '/users/:id/revoke',
  requireAuth,
  requirePermission('users.manage'),
  controller.revokeSessions,
);

router.get('/users', requireAuth, requirePermission('users.manage'), controller.index);

router.put(
  '/password',
  requireAuth,
  validateBody({
    current_password: { type: 'string', required: true, minLength: 6, maxLength: 120 },
    new_password: { type: 'string', required: true, minLength: 6, maxLength: 120 },
  }),
  controller.changePassword,
);

router.put(
  '/users/:id',
  requireAuth,
  requirePermission('users.manage'),
  validateBody({
    full_name: { type: 'string', required: true, minLength: 3, maxLength: 80 },
    role: { type: 'enum', required: true, enum: ['super_admin', 'lab_manager', 'teacher', 'administration'] },
    phone: { type: 'string', maxLength: 30, allowEmpty: true },
    specialty: { type: 'enum', enum: ['physics', 'natural'] },
    password: { type: 'string', minLength: 6, maxLength: 120 },
  }),
  controller.update,
);

router.delete('/users/:id', requireAuth, requirePermission('users.manage'), controller.remove);

router.post(
  '/users',
  requireAuth,
  requirePermission('users.manage'),
  validateBody({
    username: { type: 'string', required: true, minLength: 3, maxLength: 40 },
    full_name: { type: 'string', required: true, minLength: 3, maxLength: 80 },
    role: { type: 'enum', required: true, enum: ['super_admin', 'lab_manager', 'teacher', 'administration'] },
    phone: { type: 'string', maxLength: 30, allowEmpty: true },
    specialty: { type: 'enum', enum: ['physics', 'natural'] },
    password: { type: 'string', required: true, minLength: 6, maxLength: 120 },
  }),
  controller.create,
);

export default router;
