import { z } from 'zod';

export const VALID_USER_ROLES = ['candidate', 'admin'];
export const VALID_ACCOUNT_STATUSES = ['active', 'suspended'];
export const VALID_AUDIT_ACTIONS = [
  'PROVISION_ADMIN',
  'ACTIVATE_USER',
  'SUSPEND_USER',
  'PROMOTE_USER',
  'DEMOTE_USER',
  'DELETE_USER',
];

const emptyToUndefined = (val) => (val === '' || val === null ? undefined : val);
const nullOrUndefinedToEmptyString = (val) => (val === null || val === undefined ? '' : val);

function parsePositiveIntInput(val) {
  if (typeof val === 'number') {
    return val;
  }
  if (typeof val === 'string' && /^\d+$/.test(val.trim())) {
    return Number(val.trim());
  }
  return NaN;
}

export const adminUserIdParamSchema = z.object({
  id: z.preprocess(
    parsePositiveIntInput,
    z
      .number({ invalid_type_error: 'User ID must be a positive integer' })
      .int('User ID must be a positive integer')
      .positive('User ID must be a positive integer')
  ),
});

export const listAdminUsersQuerySchema = z.object({
  search: z.preprocess(
    emptyToUndefined,
    z.string().trim().max(200, 'Search query must be 200 characters or fewer').optional()
  ),
  role: z.preprocess(emptyToUndefined, z.enum(VALID_USER_ROLES).optional()),
  account_status: z.preprocess(emptyToUndefined, z.enum(VALID_ACCOUNT_STATUSES).optional()),
  page: z.preprocess(
    emptyToUndefined,
    z.coerce
      .number({ invalid_type_error: 'Page must be a positive integer' })
      .int('Page must be a positive integer')
      .min(1, 'Page must be at least 1')
      .default(1)
  ),
  limit: z.preprocess(
    emptyToUndefined,
    z.coerce
      .number({ invalid_type_error: 'Limit must be an integer between 1 and 100' })
      .int('Limit must be an integer between 1 and 100')
      .min(1, 'Limit must be at least 1')
      .max(100, 'Limit must be 100 or fewer')
      .default(20)
  ),
});

export const updateUserStatusSchema = z.object({
  account_status: z.enum(VALID_ACCOUNT_STATUSES, {
    required_error: 'account_status is required',
    invalid_type_error: 'account_status must be active or suspended',
  }),
  reason: z
    .preprocess(
      nullOrUndefinedToEmptyString,
      z.string().trim().max(300, 'Reason must be 300 characters or fewer')
    )
    .default(''),
});

export const updateUserRoleSchema = z.object({
  role: z.enum(VALID_USER_ROLES, {
    required_error: 'role is required',
    invalid_type_error: 'role must be candidate or admin',
  }),
  reason: z
    .preprocess(
      nullOrUndefinedToEmptyString,
      z.string().trim().max(300, 'Reason must be 300 characters or fewer')
    )
    .default(''),
});

export const listAuditLogsQuerySchema = z.object({
  action: z.preprocess(emptyToUndefined, z.enum(VALID_AUDIT_ACTIONS).optional()),
  page: z.preprocess(
    emptyToUndefined,
    z.coerce
      .number({ invalid_type_error: 'Page must be a positive integer' })
      .int('Page must be a positive integer')
      .min(1, 'Page must be at least 1')
      .default(1)
  ),
  limit: z.preprocess(
    emptyToUndefined,
    z.coerce
      .number({ invalid_type_error: 'Limit must be an integer between 1 and 100' })
      .int('Limit must be an integer between 1 and 100')
      .min(1, 'Limit must be at least 1')
      .max(100, 'Limit must be 100 or fewer')
      .default(25)
  ),
});
