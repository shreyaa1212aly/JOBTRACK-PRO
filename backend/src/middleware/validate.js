import { AppError } from './errorHandler.js';

function formatZodIssues(error) {
  return error.issues.map((issue) => ({
    field: issue.path.join('.') || 'root',
    message: issue.message,
  }));
}

export function validateBody(schema) {
  return (req, res, next) => {
    const result = schema.safeParse(req.body ?? {});
    if (!result.success) {
      return next(
        new AppError(400, 'VALIDATION_ERROR', 'Request validation failed', formatZodIssues(result.error))
      );
    }
    req.body = result.data;
    return next();
  };
}

export function validateQuery(schema) {
  return (req, res, next) => {
    const result = schema.safeParse(req.query ?? {});
    if (!result.success) {
      return next(
        new AppError(400, 'VALIDATION_ERROR', 'Query validation failed', formatZodIssues(result.error))
      );
    }
    req.validatedQuery = result.data;
    return next();
  };
}

export function validateParams(schema) {
  return (req, res, next) => {
    const result = schema.safeParse(req.params ?? {});
    if (!result.success) {
      return next(
        new AppError(400, 'VALIDATION_ERROR', 'Path parameter validation failed', formatZodIssues(result.error))
      );
    }
    req.validatedParams = result.data;
    return next();
  };
}
