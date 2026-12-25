import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import { env } from './config/env.js';
import { getDb } from './db/connection.js';
import { AppError, notFoundHandler, errorHandler } from './middleware/errorHandler.js';
import authRoutes from './routes/authRoutes.js';
import applicationRoutes from './routes/applicationRoutes.js';
import analyticsRoutes from './routes/analyticsRoutes.js';
import interviewRoutes from './routes/interviewRoutes.js';
import reminderRoutes from './routes/reminderRoutes.js';
import notificationRoutes from './routes/notificationRoutes.js';
import documentRoutes from './routes/documentRoutes.js';
import contactRoutes from './routes/contactRoutes.js';
import adminRoutes from './routes/adminRoutes.js';
import exportRoutes from './routes/exportRoutes.js';
import { createCopilotRoutes } from './routes/copilotRoutes.js';
import { createInterviewTrainerRoutes } from './routes/interviewTrainerRoutes.js';
import { createResumeMatcherRoutes } from './routes/resumeMatcherRoutes.js';

export function createApp({
  db,
  uploadDir,
  corsOrigin = env.corsOrigin,
  copilotOptions = {},
  interviewTrainerOptions = {},
  resumeMatcherOptions = {},
  emailTransport = null,
} = {}) {
  const app = express();
  const database = db || getDb(env.dbPath);

  app.locals.db = database;
  app.locals.uploadDir = uploadDir || env.uploadDir;
  app.locals.copilotProviderOptions = copilotOptions.providerOptions || {};
  app.locals.copilotExtractionOptions = copilotOptions.extractionOptions || {};
  app.locals.copilotSttOptions = copilotOptions.sttOptions || {};
  app.locals.interviewTrainerProviderOptions = interviewTrainerOptions.providerOptions || {};
  app.locals.interviewTrainerExtractionOptions = interviewTrainerOptions.extractionOptions || {};
  app.locals.interviewTrainerSttOptions = interviewTrainerOptions.sttOptions || {};
  app.locals.resumeMatcherProviderOptions = resumeMatcherOptions.providerOptions || {};
  app.locals.resumeMatcherExtractionOptions = resumeMatcherOptions.extractionOptions || {};
  app.locals.emailTransport = emailTransport;

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          ...helmet.contentSecurityPolicy.getDefaultDirectives(),
          'upgrade-insecure-requests': null,
        },
      },
    })
  );

  // Strip trailing slashes and disallow wildcard '*' because credentials: true is enabled.
  const allowedOrigins = String(corsOrigin || '')
    .split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter((origin) => Boolean(origin) && origin !== '*');

  app.use(
    cors({
      origin: allowedOrigins.length === 0 ? false : allowedOrigins.length === 1 ? allowedOrigins[0] : allowedOrigins,
      credentials: true,
      exposedHeaders: ['Content-Disposition'],
    })
  );

  app.use(express.json({ limit: '1mb' }));

  if (env.nodeEnv !== 'test') {
    app.use(morgan('dev'));
  }

  app.get('/api/health', (req, res, next) => {
    try {
      req.app.locals.db.prepare('SELECT 1 AS ok').get();
      res.status(200).json({
        status: 'ok',
        database: 'connected',
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      next(new AppError(500, 'INTERNAL_ERROR', 'Database health check failed'));
    }
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/applications', applicationRoutes);
  app.use('/api/analytics', analyticsRoutes);
  app.use('/api/interviews', interviewRoutes);
  app.use('/api/reminders', reminderRoutes);
  app.use('/api/notifications', notificationRoutes);
  app.use('/api/documents', documentRoutes);
  app.use('/api/contacts', contactRoutes);
  app.use('/api/admin', adminRoutes);
  app.use('/api/exports', exportRoutes);
  app.use('/api/copilot', createCopilotRoutes(copilotOptions));
  app.use('/api/interview-trainer', createInterviewTrainerRoutes(interviewTrainerOptions));
  app.use('/api/resume-matcher', createResumeMatcherRoutes(resumeMatcherOptions));

  const indexHtmlPath = path.join(env.frontendDistDir, 'index.html');
  if (env.serveFrontend && fs.existsSync(indexHtmlPath)) {
    app.use(express.static(env.frontendDistDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api')) {
        return next();
      }
      return res.sendFile(indexHtmlPath);
    });
  }

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
