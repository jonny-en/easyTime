const express = require('express');
const fs = require('fs');
const path = require('path');
const { v4: uuidv4 } = require('uuid');

const app = express();
const PORT = process.env.PORT || 3000;
const DATA_DIR = path.join(__dirname, 'data');

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR);

// ── File helpers ──

function projectsFile()     { return path.join(DATA_DIR, 'projects.json'); }
function activeFile()       { return path.join(DATA_DIR, 'active.json'); }
function sessionsFile(date) { return path.join(DATA_DIR, `sessions-${date}.json`); }

function readJson(filePath, fallback) {
  try { return JSON.parse(fs.readFileSync(filePath, 'utf8')); }
  catch { return fallback; }
}

function writeJson(filePath, data) {
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf8');
}

function localDateStr(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function sessionFiles() {
  return fs.readdirSync(DATA_DIR).filter(f => /^sessions-\d{4}-\d{2}-\d{2}\.json$/.test(f));
}

// ── Projects ──

app.get('/api/projects', (req, res) => {
  res.json(readJson(projectsFile(), []));
});

app.post('/api/projects', (req, res) => {
  const { name } = req.body;
  if (!name?.trim()) return res.status(400).json({ error: 'Name required' });
  const projects = readJson(projectsFile(), []);
  const project = { id: uuidv4(), name: name.trim(), createdAt: new Date().toISOString() };
  projects.push(project);
  writeJson(projectsFile(), projects);
  res.status(201).json(project);
});

// Specific routes before parameterised ones to avoid route shadowing
app.delete('/api/projects/all', (req, res) => {
  writeJson(projectsFile(), []);
  res.json({ ok: true });
});

app.put('/api/projects/reorder', (req, res) => {
  const { ids } = req.body;
  if (!Array.isArray(ids)) return res.status(400).json({ error: 'ids required' });
  const projects = readJson(projectsFile(), []);
  const reordered = ids.map(id => projects.find(p => p.id === id)).filter(Boolean);
  projects.forEach(p => { if (!ids.includes(p.id)) reordered.push(p); });
  writeJson(projectsFile(), reordered);
  res.json(reordered);
});

app.patch('/api/projects/:id/activate', (req, res) => {
  const projects = readJson(projectsFile(), []);
  const idx = projects.findIndex(p => p.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'Project not found' });
  projects[idx].active = true;
  writeJson(projectsFile(), projects);
  res.json(projects[idx]);
});

app.patch('/api/projects/:id', (req, res) => {
  const { name, color } = req.body;
  if (name !== undefined && !name?.trim()) return res.status(400).json({ error: 'Name required' });
  const projects = readJson(projectsFile(), []);
  const idx = projects.findIndex(p => p.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'Project not found' });
  if (name  !== undefined) projects[idx].name  = name.trim();
  if (color !== undefined) projects[idx].color = color;
  writeJson(projectsFile(), projects);
  res.json(projects[idx]);
});

app.delete('/api/projects/:id', (req, res) => {
  const projects = readJson(projectsFile(), []);
  const idx = projects.findIndex(p => p.id === req.params.id);
  if (idx !== -1) {
    if (req.query.permanent === 'true') projects.splice(idx, 1);
    else projects[idx].active = false;
    writeJson(projectsFile(), projects);
  }
  res.json({ ok: true });
});

// ── Active timer ──

app.get('/api/active', (req, res) => {
  res.json(readJson(activeFile(), null));
});

app.post('/api/start', (req, res) => {
  const { projectId } = req.body;
  const projects = readJson(projectsFile(), []);
  const project = projects.find(p => p.id === projectId);
  if (!project) return res.status(404).json({ error: 'Project not found' });

  const existing = readJson(activeFile(), null);
  if (existing) _stopTimer(existing);

  const active = { projectId: project.id, projectName: project.name, startedAt: new Date().toISOString() };
  writeJson(activeFile(), active);
  res.json(active);
});

app.post('/api/stop', (req, res) => {
  const active = readJson(activeFile(), null);
  if (!active) return res.status(400).json({ error: 'No active timer' });
  res.json(_stopTimer(active));
});

function _stopTimer(active) {
  const date = localDateStr(new Date(active.startedAt));
  const sessions = readJson(sessionsFile(date), []);
  const session = {
    id: uuidv4(),
    projectId: active.projectId,
    projectName: active.projectName,
    start: active.startedAt,
    end: new Date().toISOString()
  };
  sessions.push(session);
  writeJson(sessionsFile(date), sessions);
  try { fs.unlinkSync(activeFile()); } catch {}
  return session;
}

// ── Sessions ──

app.get('/api/sessions', (req, res) => {
  const date = req.query.date || localDateStr();
  res.json(readJson(sessionsFile(date), []));
});

app.post('/api/sessions', (req, res) => {
  const { date, projectId, projectName, start, end } = req.body;
  if (!date || !projectId || !start || !end) return res.status(400).json({ error: 'Missing fields' });
  const sessions = readJson(sessionsFile(date), []);
  const session = { id: uuidv4(), projectId, projectName, start, end };
  sessions.push(session);
  writeJson(sessionsFile(date), sessions);
  res.status(201).json(session);
});

app.patch('/api/sessions/:id', (req, res) => {
  const date = req.query.date || localDateStr();
  const sessions = readJson(sessionsFile(date), []);
  const idx = sessions.findIndex(s => s.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'Session not found' });
  const { start, end, projectId, projectName } = req.body;
  if (start)       sessions[idx].start       = start;
  if (end)         sessions[idx].end         = end;
  if (projectId)   sessions[idx].projectId   = projectId;
  if (projectName) sessions[idx].projectName = projectName;
  writeJson(sessionsFile(date), sessions);
  res.json(sessions[idx]);
});

app.delete('/api/sessions/all', (req, res) => {
  sessionFiles().forEach(f => { try { fs.unlinkSync(path.join(DATA_DIR, f)); } catch {} });
  res.json({ ok: true });
});

app.delete('/api/sessions', (req, res) => {
  const { date } = req.query;
  if (!date) return res.status(400).json({ error: 'date required' });
  try { fs.unlinkSync(sessionsFile(date)); } catch {}
  res.json({ ok: true });
});

app.delete('/api/sessions/:id', (req, res) => {
  const date = req.query.date || localDateStr();
  const sessions = readJson(sessionsFile(date), []);
  writeJson(sessionsFile(date), sessions.filter(s => s.id !== req.params.id));
  res.json({ ok: true });
});

// ── Stats & dates ──

app.get('/api/dates', (req, res) => {
  try {
    res.json(sessionFiles().map(f => f.slice(9, 19)).sort());
  } catch {
    res.json([]);
  }
});

app.get('/api/day-totals', (req, res) => {
  const totals = {};
  sessionFiles().forEach(file => {
    const date = file.slice(9, 19);
    const sessions = readJson(path.join(DATA_DIR, file), []);
    totals[date] = sessions.reduce((sum, s) => {
      if (!s.start || !s.end) return sum;
      const ms = new Date(s.end) - new Date(s.start);
      return sum + (ms > 0 ? ms : 0);
    }, 0);
  });
  res.json(totals);
});

app.get('/api/stats', (req, res) => {
  const totals = {};
  sessionFiles().forEach(file => {
    readJson(path.join(DATA_DIR, file), []).forEach(s => {
      if (!s.start || !s.end) return;
      const ms = new Date(s.end) - new Date(s.start);
      if (ms > 0) totals[s.projectId] = (totals[s.projectId] || 0) + ms;
    });
  });
  res.json(totals);
});

app.listen(PORT, () => {
  console.log(`easyTime running at http://localhost:${PORT}`);
});
