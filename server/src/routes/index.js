import { Router } from 'express';
import healthRoutes from './health.routes.js';
import authRoutes from './auth.routes.js';
import adminRoutes from './admin.routes.js';
import courseRoutes from './courses.routes.js';
import pluginRoutes from './plugins.routes.js';
import moduleRoutes from './modules.routes.js';
import integrationRoutes from './integration.routes.js';
import ltiRoutes from './lti.routes.js';
import ltiAdminRoutes from './ltiAdmin.routes.js';

// Single API mount point. Each phase registers its feature router here, keeping
// app.js free of feature detail.
const api = Router();

api.use('/health', healthRoutes);
api.use('/auth', authRoutes);
api.use('/admin', adminRoutes);
api.use('/admin/lti', ltiAdminRoutes);
api.use('/courses', courseRoutes);
api.use('/plugins', pluginRoutes);
api.use('/modules', moduleRoutes);
api.use('/integration', integrationRoutes);
api.use('/lti', ltiRoutes);

export default api;
