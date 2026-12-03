import express from 'express';
import { migrate } from './db/sqlite.js';
import { fail } from './lib/http.js';
import { config } from './config.js';

import authRoutes from './routes/auth.js';
import dictRoutes from './routes/dicts.js';
import patientRoutes from './routes/patients.js';
import assessmentRoutes from './routes/assessments.js';
import recordRoutes from './routes/records.js';
import pacuRoutes from './routes/pacu.js';
import followUpRoutes from './routes/follow-ups.js';
import devRoutes from './routes/dev.js';

migrate();

const app = express();
app.use(express.json({ limit: '1mb' }));

// 简单请求日志
app.use((req, _res, next) => {
  console.log(`${new Date().toISOString()} ${req.method} ${req.url}`);
  next();
});

app.get('/api/health', (_req, res) => res.json({ code: 0, message: 'ok', data: { status: 'up', ts: Date.now() } }));

app.use('/api/auth', authRoutes);
app.use('/api/dicts', dictRoutes);
app.use('/api/dev', devRoutes);
app.use('/api/patients', patientRoutes);
app.use('/api/assessments', assessmentRoutes);
app.use('/api/records', recordRoutes);
app.use('/api/pacu', pacuRoutes);
app.use('/api/follow-ups', followUpRoutes);

app.use((_req, res) => res.status(404).json({ code: 404, message: '接口不存在', data: null }));
// eslint-disable-next-line no-unused-vars
app.use((err, _req, res, _next) => fail(res, err));

app.listen(config.port, () => {
  console.log(`[anesthesia-server] http://localhost:${config.port}/api  (access TTL=${config.accessTtl}s)`);
});
