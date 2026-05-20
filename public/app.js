// ── State ──
const PROJECT_COLORS = ['#22c55e','#3b82f6','#f59e0b','#ec4899','#8b5cf6','#14b8a6','#f97316','#06b6d4','#a78bfa','#fb7185'];

function projectColor(projectId) {
  const idx = projects.findIndex(p => p.id === projectId);
  if (idx < 0) return '#5a5a6a';
  return projects[idx].color || PROJECT_COLORS[idx % PROJECT_COLORS.length];
}

let decimalMode = false;
let sortCol = 'start';
let sortDir = 'asc';

let projects = [];
let active = null;       // { projectId, projectName, startedAt }
let sessions = [];
let tickInterval = null;
let summaryDate = todayStr();
let recordedDates = []; // sorted list of dates that have session files

// ── Boot ──
(async () => {
  await loadProjects();
  await loadActive();
  await loadDates();
  setDatePicker(summaryDate);
  await loadSessions(summaryDate);
  renderButtons();
  initSortHeaders();
  renderSummary();
  startTick();
})();

// ── Helpers ──
function todayStr() {
  const d = new Date();
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, '0'),
    String(d.getDate()).padStart(2, '0')
  ].join('-');
}

function fmtTime(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
}

function fmtTimeInput(iso) {
  if (!iso) return '';
  return new Date(iso).toTimeString().slice(0, 8);
}

function fmtDuration(ms, forSummary = false) {
  if (ms < 0) ms = 0;
  if (forSummary && decimalMode) return (ms / 3600000).toFixed(2) + 'h';
  const h = Math.floor(ms / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  if (h > 0) return `${h}h ${String(m).padStart(2,'0')}m`;
  if (m > 0) return `${m}m ${String(s).padStart(2,'0')}s`;
  return `${s}s`;
}

function elapsed(startedAt) {
  return Date.now() - new Date(startedAt).getTime();
}

function escHtml(str) {
  return str.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

async function api(method, path, body) {
  const opts = { method, headers: { 'Content-Type': 'application/json' } };
  if (body !== undefined) opts.body = JSON.stringify(body);
  const res = await fetch(path, opts);
  if (!res.ok) throw new Error(await res.text());
  return res.json();
}

// ── Data loading ──
async function loadProjects() {
  projects = await api('GET', '/api/projects');
}

async function loadActive() {
  active = await api('GET', '/api/active');
}

async function loadSessions(date) {
  sessions = await api('GET', `/api/sessions?date=${date}`);
}

async function loadDates() {
  recordedDates = await api('GET', '/api/dates');
}

// ── Manage modal ──
document.getElementById('manageBtn').addEventListener('click', openManageModal);
document.getElementById('manageClose').addEventListener('click', closeManageModal);
document.getElementById('manageOverlay').addEventListener('click', (e) => {
  if (e.target === document.getElementById('manageOverlay')) closeManageModal();
});

document.getElementById('manageAddForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const input = document.getElementById('manageProjectName');
  const name = input.value.trim();
  if (!name) return;
  const matches = projects.filter(p => p.name.toLowerCase() === name.toLowerCase());
  if (matches.length > 0) {
    showDupModal(name, matches, input);
  } else {
    await createProject(name, input);
  }
});

async function createProject(name, input) {
  const p = await api('POST', '/api/projects', { name });
  projects.push(p);
  if (input) input.value = '';
  renderButtons();
  renderManageList();
}

let _manageStats = {};

async function openManageModal() {
  document.getElementById('manageOverlay').classList.add('open');
  document.getElementById('manageProjectName').focus();
  _manageStats = await api('GET', '/api/stats');
  renderManageList();
}

function closeManageModal() {
  document.getElementById('manageOverlay').classList.remove('open');
}

async function refreshManageList() {
  _manageStats = await api('GET', '/api/stats');
  renderManageList();
}

function renderManageList() {
  const list = document.getElementById('manageList');
  list.innerHTML = '';

  [...projects].forEach(p => {
    const color = projectColor(p.id);
    const isActive = p.active !== false;
    const created = p.createdAt
      ? new Date(p.createdAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
      : 'unknown date';
    const totalMs = _manageStats[p.id] || 0;
    const totalStr = totalMs > 0 ? fmtDuration(totalMs, true) : '—';

    const row = document.createElement('div');
    row.className = 'manage-row';
    row.innerHTML = `
      <div class="manage-dot-wrap" title="Change color" style="cursor:pointer">
        <div class="manage-dot" style="background:${color}"></div>
      </div>
      <div class="manage-info">
        <div class="manage-name" style="color:${color}">${escHtml(p.name)}</div>
        <div class="manage-meta">Created ${created}</div>
      </div>
      <span class="manage-total">${totalStr}</span>
      <label class="toggle" title="${isActive ? 'Active — click to archive' : 'Archived — click to activate'}">
        <input type="checkbox" class="toggle-cb" ${isActive ? 'checked' : ''} />
        <div class="toggle-track"></div>
        <div class="toggle-thumb"></div>
      </label>
      <button class="manage-del" title="Delete permanently">✕</button>
    `;

    // Color picker
    row.querySelector('.manage-dot-wrap').addEventListener('click', (e) => {
      e.stopPropagation();
      openColorPicker(
        row.querySelector('.manage-dot-wrap'),
        color,
        (hex) => {
          row.querySelector('.manage-dot').style.background = hex;
          row.querySelector('.manage-name').style.color = hex;
        },
        async (hex) => {
          await api('PATCH', `/api/projects/${p.id}`, { color: hex });
          p.color = hex;
          renderButtons();
          renderSummary();
        }
      );
    });

    // Inline rename on name click
    row.querySelector('.manage-name').addEventListener('click', () => {
      const nameEl = row.querySelector('.manage-name');
      if (nameEl.querySelector('input')) return;

      const current = p.name;
      const input = document.createElement('input');
      input.className = 'manage-name-input';
      input.value = current;
      nameEl.textContent = '';
      nameEl.appendChild(input);
      input.focus();
      input.select();

      async function commitRename() {
        const newName = input.value.trim();
        if (!newName || newName === current) {
          nameEl.textContent = current;
          nameEl.style.color = color;
          return;
        }
        try {
          const updated = await api('PATCH', `/api/projects/${p.id}`, { name: newName });
          p.name = updated.name;
          renderButtons();
          renderManageList();
        } catch {
          nameEl.textContent = current;
          nameEl.style.color = color;
        }
      }

      input.addEventListener('blur', commitRename);
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') input.blur();
        if (e.key === 'Escape') {
          input.removeEventListener('blur', commitRename);
          nameEl.textContent = current;
          nameEl.style.color = color;
        }
      });
    });

    row.querySelector('.toggle-cb').addEventListener('change', async (e) => {
      if (e.target.checked) {
        await api('PATCH', `/api/projects/${p.id}/activate`);
        p.active = true;
      } else {
        await api('DELETE', `/api/projects/${p.id}`);
        p.active = false;
      }
      if (!e.target.checked && active && active.projectId === p.id) {
        await api('POST', '/api/stop');
        active = null;
        clearTick();
        startTick();
      }
      renderButtons();
      renderSummary();
      renderManageList();
    });

    row.querySelector('.manage-del').addEventListener('click', () => {
      showConfirm('Delete project?', `"${p.name}" will be permanently removed. All its sessions will remain in history but the project cannot be recovered.`, async () => {
        await api('DELETE', `/api/projects/${p.id}?permanent=true`);
        projects = projects.filter(x => x.id !== p.id);
        if (active && active.projectId === p.id) {
          await api('POST', '/api/stop');
          active = null;
          clearTick();
          startTick();
        }
        renderButtons();
        renderSummary();
        await refreshManageList();
      });
    });

    list.appendChild(row);
  });
}

// ── Records modal ──
document.getElementById('recordsBtn').addEventListener('click', openRecordsModal);
document.getElementById('recordsClose').addEventListener('click', closeRecordsModal);
document.getElementById('recordsOverlay').addEventListener('click', (e) => {
  if (e.target === document.getElementById('recordsOverlay')) closeRecordsModal();
});

let _dayTotals = {};

async function openRecordsModal() {
  document.getElementById('recordsOverlay').classList.add('open');
  _dayTotals = await api('GET', '/api/day-totals');
  renderRecordsList();
}

function closeRecordsModal() {
  document.getElementById('recordsOverlay').classList.remove('open');
}

function renderRecordsList() {
  const list = document.getElementById('recordsList');
  list.innerHTML = '';

  const dates = Object.keys(_dayTotals).sort().reverse(); // newest first

  if (dates.length === 0) {
    list.innerHTML = '<p style="color:var(--muted);font-size:0.88rem;padding:8px 0">No recorded days yet.</p>';
    return;
  }

  dates.forEach(date => {
    const [y, m, d] = date.split('-').map(Number);
    const label = new Date(y, m - 1, d).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
    const totalMs = _dayTotals[date];
    const totalStr = totalMs > 0 ? fmtDuration(totalMs, true) : '—';

    const row = document.createElement('div');
    row.className = 'record-row';
    row.innerHTML = `
      <span class="record-date">${label}</span>
      <span class="record-total">${totalStr}</span>
      <button class="manage-del" title="Delete this day's records">✕</button>
    `;

    row.querySelector('.manage-del').addEventListener('click', () => {
      showConfirm('Delete day records?', `All sessions recorded on ${label} will be permanently deleted. This cannot be undone.`, async () => {
        await api('DELETE', `/api/sessions?date=${date}`);
        delete _dayTotals[date];
        await loadDates();
        if (summaryDate === date) {
          sessions = [];
          renderSummary();
        }
        setDatePicker(summaryDate);
        renderRecordsList();
      });
    });

    list.appendChild(row);
  });
}

document.getElementById('deleteAllRecordsBtn').addEventListener('click', () => {
  showConfirm(
    'Delete all records?',
    'Every recorded session across all days will be permanently deleted. Projects are not affected. This cannot be undone.',
    async () => {
      await api('DELETE', '/api/sessions/all');
      _dayTotals = {};
      await loadDates();
      sessions = [];
      renderSummary();
      setDatePicker(summaryDate);
      renderRecordsList();
    }
  );
});

document.getElementById('deleteAllProjectsBtn').addEventListener('click', () => {
  showConfirm(
    'Delete all projects?',
    'Every project will be permanently removed. Recorded sessions are not affected. This cannot be undone.',
    async () => {
      await api('DELETE', '/api/projects/all');
      projects = [];
      if (active) {
        try { await api('POST', '/api/stop'); } catch {}
        active = null;
        clearTick();
        startTick();
      }
      renderButtons();
      renderSummary();
      renderManageList();
    }
  );
});

// ── Confirm delete modal ──
let _confirmCallback = null;

function showConfirm(title, desc, onConfirm) {
  _confirmCallback = onConfirm;
  document.getElementById('confirmTitle').textContent = title;
  document.getElementById('confirmDesc').textContent = desc;
  document.getElementById('confirmOverlay').classList.add('open');
}

function closeConfirm() {
  document.getElementById('confirmOverlay').classList.remove('open');
  _confirmCallback = null;
}

document.getElementById('confirmOk').addEventListener('click', async () => {
  const cb = _confirmCallback;
  closeConfirm();
  if (cb) await cb();
});

document.getElementById('confirmCancel').addEventListener('click', closeConfirm);
document.getElementById('confirmOverlay').addEventListener('click', (e) => {
  if (e.target === document.getElementById('confirmOverlay')) closeConfirm();
});

// ── Duplicate project modal ──
let _dupPendingName = null;
let _dupPendingInput = null;

function showDupModal(name, matches, input) {
  _dupPendingName = name;
  _dupPendingInput = input;

  document.getElementById('dupIntro').textContent =
    `You already have ${matches.length === 1 ? 'a project' : 'projects'} named "${name}". Use an existing one or create a new separate project?`;

  const list = document.getElementById('dupList');
  list.innerHTML = '';
  matches.forEach(p => {
    const created = p.createdAt
      ? new Date(p.createdAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
      : 'unknown date';
    const isInactive = p.active === false;
    const row = document.createElement('div');
    row.className = 'dup-option';
    row.innerHTML = `
      <div>
        <div class="dup-option-name">${escHtml(p.name)}${isInactive ? ' <span style="font-size:0.7rem;color:var(--muted);font-weight:400">(archived)</span>' : ''}</div>
        <div class="dup-option-date">Created ${created}</div>
      </div>
      <span class="dup-option-use">${isInactive ? 'Reactivate →' : 'Use this →'}</span>
    `;
    row.addEventListener('click', async () => {
      closeDupModal();
      if (_dupPendingInput) _dupPendingInput.value = '';
      if (isInactive) {
        try {
          await api('PATCH', `/api/projects/${p.id}/activate`);
        } catch (err) {
          console.error('Reactivate failed', err);
        }
        await loadProjects();
        renderManageList();
        renderButtons();
      }
    });
    list.appendChild(row);
  });

  document.getElementById('dupOverlay').classList.add('open');
}

function closeDupModal() {
  document.getElementById('dupOverlay').classList.remove('open');
  _dupPendingName = null;
}

document.getElementById('dupClose').addEventListener('click', closeDupModal);
document.getElementById('dupOverlay').addEventListener('click', (e) => {
  if (e.target === document.getElementById('dupOverlay')) closeDupModal();
});
document.getElementById('dupCreateNew').addEventListener('click', async () => {
  const name = _dupPendingName;
  const input = _dupPendingInput;
  closeDupModal();
  await createProject(name, input);
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { closeConfirm(); closeDupModal(); closeManageModal(); closeRecordsModal(); closeAddEntryModal(); closeModal(); }
});

function activeProjects() {
  return projects.filter(p => p.active !== false);
}

// ── Button grid fitting ──
const MIN_BTN_H = 80;

function fitButtons() {
  const container = document.getElementById('buttons');
  const mainEl = document.querySelector('main');
  const N = container.children.length;
  if (!N) return;

  const GAP = 16;
  const st = getComputedStyle(mainEl);
  const W = mainEl.clientWidth  - parseFloat(st.paddingLeft) - parseFloat(st.paddingRight);
  const H = mainEl.clientHeight - parseFloat(st.paddingTop)  - parseFloat(st.paddingBottom);
  if (W <= 0 || H <= 0) return;

  const TARGET_RATIO = 2.2;
  let bestCols = 2, bestDiff = Infinity;

  for (let cols = 2; cols <= N; cols++) {
    const rows = Math.ceil(N / cols);
    const btnW = (W - GAP * (cols - 1)) / cols;
    const btnH = (H - GAP * (rows - 1)) / rows;
    if (btnW < 100) continue;
    const diff = Math.abs(btnW / btnH - TARGET_RATIO);
    if (diff < bestDiff) { bestDiff = diff; bestCols = cols; }
  }

  const bestRows = Math.ceil(N / bestCols);
  const resultH  = (H - GAP * (bestRows - 1)) / bestRows;

  container.style.gridTemplateColumns = `repeat(${bestCols}, 1fr)`;

  if (resultH >= MIN_BTN_H) {
    container.style.height           = `${H}px`;
    container.style.gridTemplateRows = `repeat(${bestRows}, 1fr)`;
  } else {
    container.style.height           = 'auto';
    container.style.gridTemplateRows = `repeat(${bestRows}, ${MIN_BTN_H}px)`;
  }
}

// ── Buttons ──
let _btnDragSrc = null;
let _btnDragMoved = false;

function renderButtons() {
  const container = document.getElementById('buttons');
  const noP = document.getElementById('noProjects');
  container.innerHTML = '';

  const visible = activeProjects();
  if (visible.length === 0) {
    noP.style.display = 'block';
    return;
  }
  noP.style.display = 'none';

  visible.forEach(p => {
    const color = projectColor(p.id);
    const isActive = active && active.projectId === p.id;
    const btn = document.createElement('button');
    btn.className = 'proj-btn' + (isActive ? ' active' : '');
    btn.dataset.id = p.id;
    btn.draggable = true;
    btn.style.setProperty('--proj-color', color);
    btn.innerHTML = `
      <div class="btn-dot"></div>
      <span class="btn-name">${escHtml(p.name)}</span>
      <span class="btn-timer">${isActive ? fmtDuration(elapsed(active.startedAt)) : ''}</span>
    `;

    btn.addEventListener('click', () => {
      if (_btnDragMoved) { _btnDragMoved = false; return; }
      toggleProject(p);
    });

    btn.addEventListener('dragstart', (e) => {
      _btnDragSrc = btn;
      _btnDragMoved = false;
      btn.classList.add('btn-dragging');
      e.dataTransfer.effectAllowed = 'move';
    });

    btn.addEventListener('dragend', () => {
      btn.classList.remove('btn-dragging');
      container.querySelectorAll('.proj-btn').forEach(b => b.classList.remove('btn-drag-over'));
    });

    btn.addEventListener('dragover', (e) => {
      e.preventDefault();
      _btnDragMoved = true;
      e.dataTransfer.dropEffect = 'move';
      container.querySelectorAll('.proj-btn').forEach(b => b.classList.remove('btn-drag-over'));
      if (btn !== _btnDragSrc) btn.classList.add('btn-drag-over');
    });

    btn.addEventListener('drop', async (e) => {
      e.preventDefault();
      if (!_btnDragSrc || _btnDragSrc === btn) return;
      btn.classList.remove('btn-drag-over');

      const activeIds = activeProjects().map(x => x.id);
      const fromIdx = activeIds.indexOf(_btnDragSrc.dataset.id);
      const toIdx   = activeIds.indexOf(btn.dataset.id);
      activeIds.splice(fromIdx, 1);
      activeIds.splice(toIdx, 0, _btnDragSrc.dataset.id);

      const inactive = projects.filter(x => x.active === false);
      const reordered = activeIds.map(id => projects.find(x => x.id === id)).filter(Boolean);
      projects = [...reordered, ...inactive];

      await api('PUT', '/api/projects/reorder', { ids: projects.map(x => x.id) });
      renderButtons();
    });

    container.appendChild(btn);
  });

  fitButtons();
}

async function toggleProject(p) {
  if (active && active.projectId === p.id) {
    await api('POST', '/api/stop');
    active = null;
    document.title = 'easyTime';
  } else {
    active = await api('POST', '/api/start', { projectId: p.id });
  }
  await loadDates();
  setDatePicker(summaryDate);
  await loadSessions(summaryDate);
  renderButtons();
  renderSummary();
}

// ── Tick ──
function startTick() {
  if (tickInterval) return;
  tickInterval = setInterval(tickTimers, 1000);
}

function clearTick() {
  clearInterval(tickInterval);
  tickInterval = null;
}

function tickTimers() {
  if (!active) return;
  const ms = elapsed(active.startedAt);

  const btn = document.querySelector(`.proj-btn[data-id="${active.projectId}"] .btn-timer`);
  if (btn) btn.textContent = fmtDuration(ms);

  const liveDur = document.getElementById('live-duration');
  if (liveDur) liveDur.textContent = fmtDuration(ms, true);

  const row = document.querySelector(`.bar-row[data-project="${active.projectId}"]`);
  if (row) {
    const completedMs = sessions
      .filter(s => s.projectId === active.projectId)
      .reduce((sum, s) => sum + (s.end ? new Date(s.end) - new Date(s.start) : 0), 0);
    const activeMs = completedMs + ms;

    const allRows = [...document.querySelectorAll('.bar-row')];
    const allMs = allRows.map(r => {
      if (r.dataset.project === active.projectId) return activeMs;
      const t = r.querySelector('.bar-time').textContent;
      let total = 0;
      const hm = t.match(/(\d+)h/); if (hm) total += parseInt(hm[1]) * 3600000;
      const mm = t.match(/(\d+)m/); if (mm) total += parseInt(mm[1]) * 60000;
      const sm = t.match(/(\d+)s/); if (sm) total += parseInt(sm[1]) * 1000;
      return total;
    });
    const maxMs = Math.max(...allMs, 1);

    row.querySelector('.bar-fill').style.width = (activeMs / maxMs * 100).toFixed(1) + '%';
    row.querySelector('.bar-time').textContent  = fmtDuration(activeMs, true);

    allRows.forEach((r, i) => {
      if (r.dataset.project !== active.projectId) {
        r.querySelector('.bar-fill').style.width = (allMs[i] / maxMs * 100).toFixed(1) + '%';
      }
    });
  }

  if (summaryDate === todayStr()) {
    const allCompleted = sessions.reduce((sum, s) => sum + (s.end ? new Date(s.end) - new Date(s.start) : 0), 0);
    const ht = document.getElementById('headerTotal');
    if (ht) ht.textContent = fmtDuration(allCompleted + ms, true);
  }

  document.title = `[${fmtDuration(ms)}] easyTime`;
}

// ── Date navigation ──
function nextDest(from) {
  // Next recorded date, or today if we're before it and today isn't recorded
  return recordedDates.find(d => d > from) || (from < todayStr() ? todayStr() : null);
}

function setDatePicker(date) {
  const prev = recordedDates.filter(d => d < date).at(-1);
  const next = nextDest(date);
  document.getElementById('datePrev').disabled = !prev;
  document.getElementById('dateNext').disabled = !next;
  const [y, m, d] = date.split('-').map(Number);
  const label = new Date(y, m - 1, d).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  document.getElementById('dateLabel').textContent = label;
}

document.getElementById('datePrev').addEventListener('click', () => {
  const prev = recordedDates.filter(d => d < summaryDate).at(-1);
  if (prev) changeDate(prev);
});

document.getElementById('dateNext').addEventListener('click', () => {
  const next = nextDest(summaryDate);
  if (next) changeDate(next);
});

async function changeDate(date) {
  summaryDate = date;
  setDatePicker(date);
  closeCal();
  await loadSessions(summaryDate);
  renderSummary();
  fitButtons();
}

// ── Calendar popup ──
let calYear, calMonth;

function openCal() {
  const [y, m] = summaryDate.split('-').map(Number);
  calYear = y;
  calMonth = m;
  renderCal();
  document.getElementById('calPopup').classList.add('open');
}

function closeCal() {
  document.getElementById('calPopup').classList.remove('open');
}

function renderCal() {
  const today = todayStr();
  const label = new Date(calYear, calMonth - 1, 1)
    .toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  document.getElementById('calMonthLabel').textContent = label;

  // Disable prev month if before earliest recorded date
  const earliest = recordedDates[0];
  const prevMonthStr = calMonth === 1
    ? `${calYear - 1}-12` : `${calYear}-${String(calMonth - 1).padStart(2,'0')}`;
  document.getElementById('calPrevMonth').disabled =
    earliest ? prevMonthStr + '-31' < earliest.slice(0, 7) + '-01' : true;

  // Disable next month if beyond today
  const todayParts = today.split('-').map(Number);
  document.getElementById('calNextMonth').disabled =
    calYear > todayParts[0] || (calYear === todayParts[0] && calMonth >= todayParts[1]);

  const grid = document.getElementById('calGrid');
  grid.innerHTML = '';

  // Monday-first: day of week for the 1st (0=Mon … 6=Sun)
  const firstDow = (new Date(calYear, calMonth - 1, 1).getDay() + 6) % 7;
  const daysInMonth = new Date(calYear, calMonth, 0).getDate();

  // Leading blanks
  for (let i = 0; i < firstDow; i++) {
    const blank = document.createElement('div');
    blank.className = 'cal-day other-month';
    grid.appendChild(blank);
  }

  for (let day = 1; day <= daysInMonth; day++) {
    const dateStr = `${calYear}-${String(calMonth).padStart(2,'0')}-${String(day).padStart(2,'0')}`;
    const isFuture = dateStr > today;
    const hasData = recordedDates.includes(dateStr);
    const isToday = dateStr === today;
    const isSelected = dateStr === summaryDate;

    const el = document.createElement('div');
    el.className = 'cal-day';
    el.textContent = day;

    if (isSelected) el.classList.add('is-selected');
    else if (hasData) el.classList.add('has-data', 'recorded');
    if (isToday && !isSelected) el.classList.add('is-today');
    if (isFuture) el.classList.add('other-month');

    if (hasData && !isFuture) {
      el.addEventListener('click', () => changeDate(dateStr));
    }

    grid.appendChild(el);
  }
}

document.getElementById('dateLabel').addEventListener('click', (e) => {
  e.stopPropagation();
  const popup = document.getElementById('calPopup');
  if (popup.classList.contains('open')) closeCal();
  else openCal();
});

document.getElementById('calPrevMonth').addEventListener('click', (e) => {
  e.stopPropagation();
  if (calMonth === 1) { calMonth = 12; calYear--; } else calMonth--;
  renderCal();
});

document.getElementById('calNextMonth').addEventListener('click', (e) => {
  e.stopPropagation();
  if (calMonth === 12) { calMonth = 1; calYear++; } else calMonth++;
  renderCal();
});

document.addEventListener('click', (e) => {
  if (!document.getElementById('dateNav').contains(e.target)) closeCal();
});

// ── Time format toggle ──
document.getElementById('timeFormatToggle').addEventListener('click', (e) => {
  const opt = e.target.closest('.fmt-opt');
  if (!opt) return;
  decimalMode = opt.dataset.fmt === 'dec';
  document.querySelectorAll('.fmt-opt').forEach(o => o.classList.toggle('active', o.dataset.fmt === (decimalMode ? 'dec' : 'hm')));
  renderSummary();
});

// ── Add entry modal ──
function openAddEntryModal() {
  // Populate project dropdown
  const sel = document.getElementById('aeProject');
  sel.innerHTML = '';
  activeProjects().forEach(p => {
    const opt = document.createElement('option');
    opt.value = p.id;
    opt.textContent = p.name;
    sel.appendChild(opt);
  });

  // Default date to current summary date
  document.getElementById('aeDate').value = summaryDate;
  document.getElementById('aeStart').value = '';
  document.getElementById('aeEnd').value = '';

  document.getElementById('addEntryOverlay').classList.add('open');
  document.getElementById('aeStart').focus();
}

function closeAddEntryModal() {
  document.getElementById('addEntryOverlay').classList.remove('open');
}

document.getElementById('addEntryBtn').addEventListener('click', openAddEntryModal);
document.getElementById('addEntryClose').addEventListener('click', closeAddEntryModal);
document.getElementById('addEntryOverlay').addEventListener('click', (e) => {
  if (e.target === document.getElementById('addEntryOverlay')) closeAddEntryModal();
});

document.getElementById('addEntryForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const projectId = document.getElementById('aeProject').value;
  const project = projects.find(p => p.id === projectId);
  const date = document.getElementById('aeDate').value;
  const startTime = document.getElementById('aeStart').value;
  const endTime = document.getElementById('aeEnd').value;

  if (!project || !date || !startTime || !endTime) return;

  const [sy, sm, sd] = date.split('-').map(Number);
  const [sh, smin, ssec = 0] = startTime.split(':').map(Number);
  const [eh, emin, esec = 0] = endTime.split(':').map(Number);
  const start = new Date(sy, sm - 1, sd, sh, smin, ssec).toISOString();
  const end   = new Date(sy, sm - 1, sd, eh, emin, esec).toISOString();

  if (new Date(end) <= new Date(start)) {
    document.getElementById('aeEnd').setCustomValidity('End must be after start');
    document.getElementById('aeEnd').reportValidity();
    return;
  }
  document.getElementById('aeEnd').setCustomValidity('');

  await api('POST', '/api/sessions', { date, projectId: project.id, projectName: project.name, start, end });

  await loadDates();
  if (summaryDate === date) {
    await loadSessions(date);
    renderSummary();
  }
  setDatePicker(summaryDate);
  closeAddEntryModal();
});

// ── Entries modal ──
function openModal() { document.getElementById('modalOverlay').classList.add('open'); }
function closeModal() { document.getElementById('modalOverlay').classList.remove('open'); }

document.getElementById('entriesToggle').addEventListener('click', openModal);
document.getElementById('modalClose').addEventListener('click', closeModal);
document.getElementById('modalOverlay').addEventListener('click', (e) => {
  if (e.target === document.getElementById('modalOverlay')) closeModal();
});

// ── Summary ──
function renderSummary() {
  const tbody = document.getElementById('sessionBody');
  const empty = document.getElementById('summaryEmpty');
  const totals = document.getElementById('totalsSection');

  tbody.innerHTML = '';
  totals.innerHTML = '';

  const isToday = summaryDate === todayStr();
  const showLive = isToday && active !== null;
  const hasRows = sessions.length > 0 || showLive;
  const entriesBtn = document.getElementById('entriesToggle');

  if (!hasRows) {
    empty.style.display = 'block';
    entriesBtn.style.display = 'none';
    document.getElementById('headerTotal').textContent = '';
    return;
  }

  empty.style.display = 'none';
  entriesBtn.style.display = 'inline-block';
  updateSortHeaders();

  const projectTotals = {};

  sortedSessions(sessions).forEach(s => {
    const dur = s.end ? new Date(s.end) - new Date(s.start) : 0;
    if (!projectTotals[s.projectId]) projectTotals[s.projectId] = { name: s.projectName, ms: 0 };
    projectTotals[s.projectId].ms += dur;

    const tr = document.createElement('tr');
    tr.dataset.id = s.id;
    tr.innerHTML = `
      <td class="td-project" title="Click to change project" style="color:${projectColor(s.projectId)}">${escHtml(s.projectName)}</td>
      <td class="td-time" data-field="start" data-iso="${s.start}">${fmtTime(s.start)}</td>
      <td class="td-time" data-field="end" data-iso="${s.end}">${fmtTime(s.end)}</td>
      <td class="td-duration">${s.end ? fmtDuration(dur, true) : '—'}</td>
      <td><button class="delete-btn" title="Delete session">✕</button></td>
    `;

    tr.querySelector('.td-project').addEventListener('click', () => startProjectEdit(tr.querySelector('.td-project'), s));
    tr.querySelectorAll('.td-time').forEach(cell => cell.addEventListener('click', () => startTimeEdit(cell, s)));
    tr.querySelector('.delete-btn').addEventListener('click', async () => {
      await api('DELETE', `/api/sessions/${s.id}?date=${summaryDate}`);
      sessions = sessions.filter(x => x.id !== s.id);
      renderSummary();
    });

    tbody.appendChild(tr);
  });

  if (showLive) {
    const liveMs = elapsed(active.startedAt);
    if (!projectTotals[active.projectId]) projectTotals[active.projectId] = { name: active.projectName, ms: 0 };

    const tr = document.createElement('tr');
    tr.id = 'live-row';
    tr.style.color = 'var(--green)';
    tr.innerHTML = `
      <td class="td-project" style="color:${projectColor(active.projectId)}">${escHtml(active.projectName)}</td>
      <td class="td-time" style="cursor:default">${fmtTime(active.startedAt)}</td>
      <td class="td-time" style="cursor:default;opacity:0.5">now</td>
      <td class="td-duration" id="live-duration">${fmtDuration(liveMs, true)}</td>
      <td></td>
    `;
    tbody.appendChild(tr);
  }

  const liveMs = showLive ? elapsed(active.startedAt) : 0;
  const entries = Object.entries(projectTotals).map(([id, { name, ms }]) => ({
    id, name, ms: ms + ((showLive && id === active.projectId) ? liveMs : 0)
  }));
  const maxMs = Math.max(...entries.map(e => e.ms), 1);

  entries.forEach(({ id, name, ms }) => {
    const color = projectColor(id);
    const pct   = (ms / maxMs * 100).toFixed(1);
    const row   = document.createElement('div');
    row.className = 'bar-row';
    row.dataset.project = id;
    row.innerHTML = `
      <span class="bar-label" title="${escHtml(name)}" style="color:${color}">${escHtml(name)}</span>
      <div class="bar-track"><div class="bar-fill" style="width:${pct}%;background:${color}"></div></div>
      <span class="bar-time">${fmtDuration(ms, true)}</span>
    `;
    totals.appendChild(row);
  });

  const allCompletedMs = sessions.reduce((sum, s) => sum + (s.end ? new Date(s.end) - new Date(s.start) : 0), 0);
  const grandMs = allCompletedMs + liveMs;
  document.getElementById('headerTotal').textContent = grandMs > 0 ? fmtDuration(grandMs, true) : '';
}

// ── Session editing ──
function startTimeEdit(cell, session) {
  if (cell.querySelector('input')) return;
  const field = cell.dataset.field;
  const iso = cell.dataset.iso;

  const input = document.createElement('input');
  input.type = 'time';
  input.step = '1';
  input.value = fmtTimeInput(iso);
  cell.textContent = '';
  cell.appendChild(input);
  input.focus();

  async function commit() {
    const [h, m, sec] = input.value.split(':').map(Number);
    if (isNaN(h)) { cancelEdit(); return; }
    const baseDate = new Date(iso || session.start);
    baseDate.setHours(h, m, sec || 0, 0);
    const body = {};
    body[field] = baseDate.toISOString();
    const updated = await api('PATCH', `/api/sessions/${session.id}?date=${summaryDate}`, body);
    const idx = sessions.findIndex(x => x.id === session.id);
    if (idx !== -1) sessions[idx] = updated;
    renderSummary();
  }

  function cancelEdit() { cell.textContent = fmtTime(iso); }

  input.addEventListener('blur', commit);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') input.blur();
    if (e.key === 'Escape') { input.removeEventListener('blur', commit); cancelEdit(); }
  });
}

function startProjectEdit(cell, session) {
  if (cell.querySelector('select')) return;

  const select = document.createElement('select');
  projects.forEach(p => {
    const opt = document.createElement('option');
    opt.value = p.id;
    opt.textContent = p.name;
    opt.selected = p.id === session.projectId;
    select.appendChild(opt);
  });

  cell.textContent = '';
  cell.appendChild(select);
  select.focus();

  async function commit() {
    const chosen = projects.find(p => p.id === select.value);
    if (!chosen || chosen.id === session.projectId) {
      cell.textContent = session.projectName;
      return;
    }
    const updated = await api('PATCH', `/api/sessions/${session.id}?date=${summaryDate}`, {
      projectId: chosen.id,
      projectName: chosen.name
    });
    const idx = sessions.findIndex(x => x.id === session.id);
    if (idx !== -1) sessions[idx] = updated;
    renderSummary();
  }

  select.addEventListener('blur', commit);
  select.addEventListener('change', () => select.blur());
  select.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      select.removeEventListener('blur', commit);
      cell.textContent = session.projectName;
    }
  });
}

// ── Sortable table headers ──
function initSortHeaders() {
  document.querySelectorAll('#sessionTable th[data-col]').forEach(th => {
    th.innerHTML += '<span class="sort-arrow"></span>';
    th.addEventListener('click', () => {
      const col = th.dataset.col;
      sortDir = sortCol === col ? (sortDir === 'asc' ? 'desc' : 'asc') : 'asc';
      sortCol = col;
      renderSummary();
    });
  });
  updateSortHeaders();
}

function updateSortHeaders() {
  document.querySelectorAll('#sessionTable th[data-col]').forEach(th => {
    const isActive = th.dataset.col === sortCol;
    th.classList.toggle('sort-active', isActive);
    const arrow = th.querySelector('.sort-arrow');
    if (arrow) arrow.textContent = isActive ? (sortDir === 'asc' ? '↑' : '↓') : '';
  });
}

function sortedSessions(list) {
  return [...list].sort((a, b) => {
    let av, bv;
    switch (sortCol) {
      case 'project': av = a.projectName.toLowerCase(); bv = b.projectName.toLowerCase(); break;
      case 'start':   av = a.start; bv = b.start; break;
      case 'end':     av = a.end || ''; bv = b.end || ''; break;
      case 'duration':
        av = a.end ? new Date(a.end) - new Date(a.start) : 0;
        bv = b.end ? new Date(b.end) - new Date(b.start) : 0;
        break;
      default: return 0;
    }
    if (av < bv) return sortDir === 'asc' ? -1 : 1;
    if (av > bv) return sortDir === 'asc' ? 1 : -1;
    return 0;
  });
}

// ── Custom HSV color picker ──
let _pickerH = 0, _pickerS = 1, _pickerV = 1;
let _pickerOnChange = null;
let _pickerOnCommit = null;

function hexToHsv(hex) {
  hex = hex.replace('#', '');
  if (hex.length === 3) hex = hex.split('').map(c => c + c).join('');
  const r = parseInt(hex.slice(0, 2), 16) / 255;
  const g = parseInt(hex.slice(2, 4), 16) / 255;
  const b = parseInt(hex.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  let h = 0;
  if (d) {
    if (max === r) h = ((g - b) / d + 6) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
  }
  return [h, max ? d / max : 0, max];
}

function hsvToHex(h, s, v) {
  const f = n => {
    const k = (n + h / 60) % 6;
    return Math.round((v - v * s * Math.max(0, Math.min(k, 4 - k, 1))) * 255)
      .toString(16).padStart(2, '0');
  };
  return '#' + f(5) + f(3) + f(1);
}

function updatePickerUI() {
  document.getElementById('pickerSV').style.setProperty('--ph', _pickerH);
  document.getElementById('pickerCross').style.left = (_pickerS * 100) + '%';
  document.getElementById('pickerCross').style.top  = ((1 - _pickerV) * 100) + '%';
  document.getElementById('pickerHueThumb').style.left = (_pickerH / 360 * 100) + '%';
  document.getElementById('pickerHueThumb').style.background = `hsl(${_pickerH}, 100%, 50%)`;

  const hex = hsvToHex(_pickerH, _pickerS, _pickerV);
  document.getElementById('pickerPreview').style.background = hex;

  if (_pickerOnChange) _pickerOnChange(hex);
}

function makeDraggable(el, onDrag) {
  el.addEventListener('mousedown', e => {
    e.preventDefault();
    const move = ev => onDrag(ev);
    const up   = () => { document.removeEventListener('mousemove', move); document.removeEventListener('mouseup', up); };
    document.addEventListener('mousemove', move);
    document.addEventListener('mouseup', up);
    onDrag(e);
  });
}

function openColorPicker(anchor, initialHex, onChange, onCommit) {
  _pickerOnChange = onChange;
  _pickerOnCommit = onCommit;
  [_pickerH, _pickerS, _pickerV] = hexToHsv(initialHex || '#22c55e');

  const picker = document.getElementById('colorPicker');
  picker.style.display = 'block';

  // Position: prefer below anchor, flip up if off-screen
  const r = anchor.getBoundingClientRect();
  const pw = picker.offsetWidth || 204;
  const ph = picker.offsetHeight || 230;
  let top  = r.bottom + 8;
  let left = r.left + r.width / 2 - pw / 2;
  if (top + ph > window.innerHeight - 8) top = r.top - ph - 8;
  left = Math.max(8, Math.min(left, window.innerWidth - pw - 8));
  picker.style.top  = top + 'px';
  picker.style.left = left + 'px';

  updatePickerUI();
}

function closeColorPicker() {
  const picker = document.getElementById('colorPicker');
  picker.style.display = 'none';
  if (_pickerOnCommit) {
    _pickerOnCommit(hsvToHex(_pickerH, _pickerS, _pickerV));
    _pickerOnCommit = null;
  }
  _pickerOnChange = null;
}

// SV square drag
makeDraggable(document.getElementById('pickerSV'), ev => {
  const r = document.getElementById('pickerSV').getBoundingClientRect();
  _pickerS = Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width));
  _pickerV = Math.max(0, Math.min(1, 1 - (ev.clientY - r.top) / r.height));
  updatePickerUI();
});

// Hue slider drag
makeDraggable(document.getElementById('pickerHue'), ev => {
  const r = document.getElementById('pickerHue').getBoundingClientRect();
  _pickerH = Math.max(0, Math.min(360, (ev.clientX - r.left) / r.width * 360));
  updatePickerUI();
});

// Close on outside click
document.addEventListener('mousedown', e => {
  const picker = document.getElementById('colorPicker');
  if (picker.style.display !== 'none' && !picker.contains(e.target)) {
    const dotWraps = document.querySelectorAll('.manage-dot-wrap');
    const clickedDot = [...dotWraps].some(d => d.contains(e.target));
    if (!clickedDot) closeColorPicker();
  }
});

window.addEventListener('resize', fitButtons);
