import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { validateBody, validateParams, validateQuery } from '../middleware/validate.js';
import {
  uploadSingleDocument,
  validateUploadedFileContent,
} from '../middleware/upload.js';
import {
  documentIdParamSchema,
  listDocumentsQuerySchema,
  updateDocumentSchema,
  downloadDocumentQuerySchema,
} from '../validators/documentSchemas.js';
import {
  listDocumentsHandler,
  createDocumentHandler,
  getDocumentHandler,
  updateDocumentHandler,
  setDefaultResumeHandler,
  addVersionHandler,
  downloadDocumentHandler,
  deleteDocumentHandler,
} from '../controllers/documentController.js';

const router = Router();

router.use(requireAuth);

router.get('/', validateQuery(listDocumentsQuerySchema), listDocumentsHandler);
router.post(
  '/',
  uploadSingleDocument,
  validateUploadedFileContent,
  createDocumentHandler
);
router.get('/:id', validateParams(documentIdParamSchema), getDocumentHandler);
router.patch(
  '/:id',
  validateParams(documentIdParamSchema),
  validateBody(updateDocumentSchema),
  updateDocumentHandler
);
router.post(
  '/:id/default',
  validateParams(documentIdParamSchema),
  setDefaultResumeHandler
);
router.post(
  '/:id/versions',
  validateParams(documentIdParamSchema),
  uploadSingleDocument,
  validateUploadedFileContent,
  addVersionHandler
);
router.get(
  '/:id/download',
  validateParams(documentIdParamSchema),
  validateQuery(downloadDocumentQuerySchema),
  downloadDocumentHandler
);
router.delete('/:id', validateParams(documentIdParamSchema), deleteDocumentHandler);

export default router;
