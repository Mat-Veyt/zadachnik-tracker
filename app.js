// Задачник: доска, календарь, Гант, архив. Данные хранятся в localStorage.
(function () {
  'use strict';

  const KEY = 'zadachnik_v1';
  const SESSION = 'zadachnik_session';

  const STATUSES = [
    { id: 'todo', name: 'К выполнению' },
    { id: 'progress', name: 'В работе' },
    { id: 'review', name: 'На проверке' },
    { id: 'done', name: 'Готово' }
  ];
  const ROLES = { admin: 'Администратор', manager: 'Руководитель', employee: 'Сотрудник' };
  const PRIORITIES = { low: 'Низкий', mid: 'Средний', high: 'Высокий' };
  const MONTHS = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];

  function seed() {
    const users = [
      { id: 1, name: 'Марина Белова', role: 'admin' },
      { id: 2, name: 'Алексей Тихонов', role: 'manager' },
      { id: 3, name: 'Екатерина Жукова', role: 'employee' },
      { id: 4, name: 'Никита Фролов', role: 'employee' },
      { id: 5, name: 'Полина Громова', role: 'employee' },
      { id: 6, name: 'Артём Лебедев', role: 'employee' }
    ];
    const t = (id, title, status, assigneeId, start, due, priority, desc) =>
      ({ id, title, status, assigneeId, start, due, priority, desc: desc || '', archived: false, comments: [] });
    const tasks = [
      t(1, 'Собрать требования к новому разделу', 'todo', 3, '2026-12-15', '2026-12-17', 'high'),
      t(2, 'Макет главной страницы', 'progress', 3, '2026-12-10', '2026-12-18', 'high'),
      t(3, 'Тексты для страниц «О нас» и «Контакты»', 'progress', 5, '2026-12-12', '2026-12-16', 'mid'),
      t(4, 'Настроить почту для домена', 'done', 4, '2026-12-03', '2026-12-05', 'low'),
      t(5, 'Проверить оплату на тестовой карте', 'review', 4, '2026-12-14', '2026-12-15', 'high'),
      t(6, 'Подготовить презентацию для клиента', 'todo', 2, '2026-12-18', '2026-12-22', 'mid'),
      t(7, 'Согласовать логотип с заказчиком', 'review', 2, '2026-12-09', '2026-12-11', 'high'),
      t(8, 'Заменить фотографии в портфолио', 'todo', 5, '', '2026-12-20', 'low'),
      t(9, 'Собрать отчёт за декабрь', 'todo', null, '2026-12-24', '2026-12-28', 'mid'),
      t(10, 'Обновить прайс-лист', 'done', 1, '2026-12-01', '2026-12-04', 'low'),
      t(11, 'Позвонить по пяти новым заявкам', 'progress', 6, '2026-12-14', '2026-12-16', 'high'),
      t(12, 'Задачи на январь: план команды', 'todo', 2, '2026-12-23', '2026-12-26', 'mid'),
      t(13, 'Перенести старые заказы в таблицу', 'done', 1, '2026-11-25', '2026-11-30', 'low'),
      t(14, 'Проверить мобильную версию каталога', 'progress', 4, '2026-12-08', '2026-12-12', 'high')
    ];
    return { users, tasks, seq: 15 };
  }

  let db = load();
  let session = Number(localStorage.getItem(SESSION)) || null;
  let view = localStorage.getItem('zadachnik_view') || 'board';
  let query = '';
  let calMonth = new Date().getMonth();
  let calYear = new Date().getFullYear();

  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      return raw ? JSON.parse(raw) : seed();
    } catch (e) {
      return seed();
    }
  }
  function save() { localStorage.setItem(KEY, JSON.stringify(db)); }

  const $ = (sel) => document.querySelector(sel);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const user = () => db.users.find((u) => u.id === session) || null;
  const byId = (list, id) => list.find((x) => x.id === Number(id));
  const initials = (name) => name.split(/\s+/).map((p) => p[0]).slice(0, 2).join('').toUpperCase();
  const fmtDate = (iso) => {
    if (!iso) return '';
    const d = new Date(iso + 'T00:00:00');
    return `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.${d.getFullYear()}`;
  };
  const today = () => new Date().toISOString().slice(0, 10);
  const isOverdue = (task) => task.due && task.status !== 'done' && task.due < today();
  const dayDiff = (a, b) => Math.round((new Date(b + 'T00:00:00') - new Date(a + 'T00:00:00')) / 86400000);

  // ---------- Права ----------
  function can(action, task) {
    const u = user();
    if (!u) return false;
    const own = task && task.assigneeId === u.id;
    switch (action) {
      case 'editTask': return u.role !== 'employee';
      case 'archive': return u.role !== 'employee';
      case 'manageUsers': return u.role === 'admin';
      case 'moveTask': return u.role !== 'employee' || own;
      default: return false;
    }
  }

  function notice(text) {
    const el = $('#notice');
    el.textContent = text;
    el.classList.remove('hidden');
    clearTimeout(notice.timer);
    notice.timer = setTimeout(() => el.classList.add('hidden'), 3500);
  }

  // ---------- Вход ----------
  function renderLogin() {
    const list = $('#userList');
    list.innerHTML = '';
    db.users.forEach((u) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'user-pick';
      b.innerHTML = `<span class="avatar">${esc(initials(u.name))}</span><span><strong>${esc(u.name)}</strong><br><span class="role-tag">${ROLES[u.role]}</span></span>`;
      b.onclick = () => {
        session = u.id;
        localStorage.setItem(SESSION, String(u.id));
        showApp();
      };
      list.appendChild(b);
    });
  }

  function showApp() {
    $('#login').classList.toggle('hidden', !!user());
    $('#app').classList.toggle('hidden', !user());
    if (!user()) { renderLogin(); return; }
    const u = user();
    $('#userChip').innerHTML = `<span class="avatar">${esc(initials(u.name))}</span> ${esc(u.name)} <span class="role-tag">${ROLES[u.role]}</span>`;
    $('#btnNewTask').classList.toggle('hidden', !can('editTask'));
    $('#btnTeam').classList.toggle('hidden', !can('manageUsers'));
    document.querySelectorAll('.view-btn').forEach((b) => b.classList.toggle('active', b.dataset.view === view));
    render();
  }

  // ---------- Выборка задач ----------
  function activeTasks() {
    return db.tasks.filter((t) => !t.archived);
  }
  function matching(list) {
    const q = query.trim().toLowerCase();
    return q ? list.filter((t) => t.title.toLowerCase().includes(q)) : list;
  }

  // ---------- Представления ----------
  function render() {
    document.querySelectorAll('.view-btn').forEach((b) => b.classList.toggle('active', b.dataset.view === view));
    const main = $('#main');
    if (view === 'board') renderBoard(main);
    else if (view === 'calendar') renderCalendar(main);
    else if (view === 'gantt') renderGantt(main);
    else renderArchive(main);
  }

  function cardHtml(t) {
    const asg = byId(db.users, t.assigneeId);
    return `<div class="card ${can('moveTask', t) ? '' : 'locked'}" draggable="${can('moveTask', t)}" data-id="${t.id}">
      <div class="card-title">${esc(t.title)}</div>
      <div class="card-meta"><span class="tag prio-${t.priority}">${PRIORITIES[t.priority]}</span></div>
      <div class="card-foot">
        <span class="tag ${isOverdue(t) ? 'overdue' : ''}">${t.due ? fmtDate(t.due) : 'без срока'}</span>
        <span class="avatar" title="${asg ? esc(asg.name) : 'Не назначен'}">${asg ? esc(initials(asg.name)) : '—'}</span>
      </div>
    </div>`;
  }

  function bindCards(root, onMove) {
    root.querySelectorAll('.card').forEach((el) => {
      const id = Number(el.dataset.id);
      const t = byId(db.tasks, id);
      el.onclick = () => openTask(t);
      el.ondragstart = (e) => {
        e.dataTransfer.setData('text/plain', String(id));
        el.classList.add('dragging');
      };
      el.ondragend = () => el.classList.remove('dragging');
    });
    root.querySelectorAll('.column').forEach((col) => {
      col.ondragover = (e) => { e.preventDefault(); col.classList.add('over'); };
      col.ondragleave = () => col.classList.remove('over');
      col.ondrop = (e) => {
        e.preventDefault();
        col.classList.remove('over');
        const t = byId(db.tasks, Number(e.dataTransfer.getData('text/plain')));
        if (t && can('moveTask', t)) { onMove(t, col.dataset.status); }
      };
    });
  }

  function renderBoard(main) {
    const tasks = matching(activeTasks());
    $('#boardInfo').textContent = `Показано ${tasks.length} из ${activeTasks().length} задач`;
    main.innerHTML = `<section class="board" id="board">` + STATUSES.map((s) => {
      const list = tasks.filter((t) => t.status === s.id);
      return `<section class="column" data-status="${s.id}">
        <div class="column-head"><h2>${s.name}</h2><span class="count">${list.length}</span></div>
        <div class="column-body">${list.map(cardHtml).join('') || '<div class="empty-col">Нет задач</div>'}</div>
      </section>`;
    }).join('') + '</section>';
    bindCards(main, (t, status) => { t.status = status; save(); renderBoard(main); });
  }

  function renderCalendar(main) {
    const tasks = matching(activeTasks());
    $('#boardInfo').textContent = '';
    const first = new Date(calYear, calMonth, 1);
    const offset = (first.getDay() + 6) % 7;
    const start = new Date(calYear, calMonth, 1 - offset);
    const weeks = Math.ceil((offset + new Date(calYear, calMonth + 1, 0).getDate()) / 7);
    const byDay = {};
    tasks.forEach((t) => {
      if (!t.due) return;
      const from = t.start && t.start < t.due ? t.start : t.due;
      const span = t.start ? Math.min(dayDiff(from, t.due), 14) : 0;
      for (let i = 0; i <= span; i++) {
        const d = new Date(from + 'T00:00:00');
        d.setDate(d.getDate() + i);
        const key = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
        (byDay[key] = byDay[key] || []).push(t);
      }
    });
    let html = '<div class="calendar"><div class="cal-head"><button class="btn btn-ghost" data-cal="prev">‹</button><h2>' +
      `${MONTHS[calMonth]} ${calYear}</h2><button class="btn btn-ghost" data-cal="next">›</button></div><div class="cal-grid">`;
    html += ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'].map((d) => `<div class="cal-dow">${d}</div>`).join('');
    for (let i = 0; i < weeks * 7; i++) {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      const key = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
      const list = byDay[key] || [];
      html += `<div class="cal-cell ${d.getMonth() !== calMonth ? 'other' : ''} ${key === today() ? 'today' : ''}">
        <div class="cal-num">${d.getDate()}</div>
        ${list.slice(0, 4).map((t) => `<div class="cal-task ${isOverdue(t) ? 'overdue' : ''} ${t.status === 'done' ? 'done' : ''}" data-id="${t.id}">${esc(t.title)}</div>`).join('')}
        ${list.length > 4 ? `<div class="muted" style="font-size:12px">ещё ${list.length - 4}</div>` : ''}
      </div>`;
    }
    main.innerHTML = html + '</div></div>';
    main.querySelectorAll('[data-cal]').forEach((b) => {
      b.onclick = () => {
        calMonth += b.dataset.cal === 'prev' ? -1 : 1;
        if (calMonth < 0) { calMonth = 11; calYear--; }
        if (calMonth > 11) { calMonth = 0; calYear++; }
        renderCalendar(main);
      };
    });
    main.querySelectorAll('.cal-task').forEach((el) => { el.onclick = () => openTask(byId(db.tasks, Number(el.dataset.id))); });
  }

  function renderGantt(main) {
    const tasks = matching(activeTasks());
    // Задача без даты начала показывается полосой в день срока; без срока — отдельным списком
    const span = (t) => ({ t, start: t.start && t.due && t.start < t.due ? t.start : t.due, due: t.due });
    const dated = tasks.filter((t) => t.due).map(span).sort((a, b) => a.start.localeCompare(b.start));
    const noDates = tasks.filter((t) => !t.due);
    $('#boardInfo').textContent = dated.length ? `Период: ${fmtDate(dated[0].start)} — ${fmtDate(dated.reduce((m, t) => (t.due > m ? t.due : m), dated[0].due))}` : '';
    const days = [];
    if (dated.length) {
      let cur = dated[0].start;
      const end = dated.reduce((m, t) => (t.due > m ? t.due : m), dated[0].due);
      while (cur <= end && days.length < 120) { days.push(cur); cur = addDays(cur, 1); }
    }
    let html = '<div class="gantt-wrap"><table class="gantt"><tr><th class="g-name">Задача</th><th class="g-owner">Исполнитель</th>';
    html += days.map((d) => `<th class="g-day ${[6, 0].includes(new Date(d + 'T00:00:00').getDay()) ? 'weekend' : ''} ${d === today() ? 'today-col' : ''}">${d.slice(8)}</th>`).join('');
    html += '</tr>';
    dated.forEach(({ t, start, due }) => {
      const asg = byId(db.users, t.assigneeId);
      html += `<tr><td class="g-name" data-id="${t.id}">${esc(t.title)}</td><td class="g-owner">${asg ? esc(asg.name) : '—'}</td>`;
      days.forEach((d) => {
        const on = d >= start && d <= due;
        html += `<td class="g-cell ${[6, 0].includes(new Date(d + 'T00:00:00').getDay()) ? 'weekend' : ''}">${on ? `<span class="g-bar ${t.status === 'done' ? 'done' : ''}" style="width:30px"></span>` : ''}</td>`;
      });
      html += '</tr>';
    });
    html += '</table>';
    html += noDates.length ? `<p class="g-no-dates">Без срока: ${noDates.map((t) => esc(t.title)).join(', ')}</p>` : '';
    main.innerHTML = html + '</div>';
    main.querySelectorAll('.g-name').forEach((el) => { el.onclick = () => openTask(byId(db.tasks, Number(el.dataset.id))); });
  }

  function addDays(iso, n) {
    const d = new Date(iso + 'T00:00:00');
    d.setDate(d.getDate() + n);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function renderArchive(main) {
    const archived = matching(db.tasks.filter((t) => t.archived));
    const done = matching(activeTasks().filter((t) => t.status === 'done'));
    const row = (t, label, action) => `<div class="archive-item">
        <span class="a-title" data-id="${t.id}">${esc(t.title)}</span>
        <span class="tag">${label}</span><span class="muted">${t.due ? fmtDate(t.due) : ''}</span>${action}</div>`;
    const restore = `<button class="btn btn-ghost" data-restore="${'ID'}">Вернуть</button>`;
    $('#boardInfo').textContent = `В архиве ${archived.length}, завершённых на доске ${done.length}`;
    main.innerHTML = '<div class="archive"><h2>Архив</h2>' +
      archived.map((t) => row(t, 'В архиве', restore.replace('ID', t.id))).join('') +
      done.map((t) => row(t, 'Готово', can('archive') ? `<button class="btn btn-ghost" data-archive="${t.id}">В архив</button>` : '')).join('') +
      (!archived.length && !done.length ? '<p class="muted">Архив пуст</p>' : '') + '</div>';
    main.querySelectorAll('.a-title').forEach((el) => { el.onclick = () => openTask(byId(db.tasks, Number(el.dataset.id))); });
    main.querySelectorAll('[data-archive]').forEach((b) => {
      b.onclick = () => { byId(db.tasks, Number(b.dataset.archive)).archived = true; save(); renderArchive(main); };
    });
    main.querySelectorAll('[data-restore]').forEach((b) => {
      b.onclick = () => { byId(db.tasks, Number(b.dataset.restore)).archived = false; save(); renderArchive(main); };
    });
  }

  // ---------- Задача ----------
  let openedId = null;

  function openTask(t) {
    openedId = t.id;
    const editable = can('editTask', t);
    const f = $('#taskForm');
    f.assigneeId.innerHTML = '<option value="">Не назначен</option>' + db.users.map((u) => `<option value="${u.id}">${esc(u.name)}</option>`).join('');
    f.status.innerHTML = STATUSES.map((s) => `<option value="${s.id}">${s.name}</option>`).join('');
    f.id.value = t.id;
    f.title.value = t.title;
    f.desc.value = t.desc;
    f.assigneeId.value = t.assigneeId || '';
    f.start.value = t.start || '';
    f.due.value = t.due || '';
    f.priority.value = t.priority;
    f.status.value = t.status;
    ['title', 'desc', 'assigneeId', 'start', 'due', 'priority', 'status'].forEach((n) => { f[n].disabled = !editable; });
    $('#taskSave').classList.toggle('hidden', !editable);
    $('#btnArchive').classList.toggle('hidden', !can('archive', t) || t.archived);
    renderComments(t);
    $('#taskModal').classList.remove('hidden');
  }

  function closeModal(m) { m.classList.add('hidden'); }

  function upsertTask(data) {
    const id = Number(data.id);
    const fields = {
      title: data.title.trim(),
      desc: data.desc.trim(),
      assigneeId: data.assigneeId ? Number(data.assigneeId) : null,
      start: data.start,
      due: data.due,
      priority: data.priority
    };
    if (id) {
      const t = byId(db.tasks, id);
      if (!t || !can('editTask', t)) return notice('Недостаточно прав');
      Object.assign(t, fields, { status: data.status });
    } else {
      db.tasks.push(Object.assign({ id: db.seq++, status: 'todo', archived: false, comments: [] }, fields));
    }
    save();
    closeModal($('#taskModal'));
    render();
  }

  function renderComments(t) {
    $('#commentList').innerHTML = t.comments.map((c) => {
      const a = byId(db.users, c.authorId);
      return `<div class="comment"><span class="comment-author">${a ? esc(a.name) : '—'}</span><span class="comment-date">${esc(c.date)}</span><p>${esc(c.text)}</p></div>`;
    }).join('') || '<p class="muted">Комментариев пока нет</p>';
  }

  // ---------- Команда ----------
  function renderTeam() {
    $('#teamTable').innerHTML = '<tr><th>Сотрудник</th><th>Роль</th></tr>' +
      db.users.map((u) => `<tr><td>${esc(u.name)}</td><td>${ROLES[u.role]}</td></tr>`).join('');
  }

  // ---------- События ----------
  function bind() {
    document.querySelectorAll('.view-btn').forEach((b) => {
      b.onclick = () => { view = b.dataset.view; localStorage.setItem('zadachnik_view', view); render(); };
    });
    $('#search').oninput = (e) => { query = e.target.value; render(); };
    $('#btnNewTask').onclick = () => openTask({ id: 0, title: '', desc: '', assigneeId: null, start: '', due: '', priority: 'mid', status: 'todo', archived: false, comments: [] });
    $('#btnTeam').onclick = () => { renderTeam(); $('#teamModal').classList.remove('hidden'); };
    $('#btnLogout').onclick = () => { session = null; localStorage.removeItem(SESSION); showApp(); };
    $('#btnSeed').onclick = (e) => {
      e.preventDefault();
      db = seed();
      save();
      showApp();
      notice('Демо-данные восстановлены');
    };
    document.querySelectorAll('[data-close]').forEach((b) => { b.onclick = () => closeModal(b.closest('.modal')); });
    document.querySelectorAll('.modal').forEach((m) => { m.onclick = (e) => { if (e.target === m) closeModal(m); }; });
    $('#taskForm').onsubmit = (e) => { e.preventDefault(); upsertTask(Object.fromEntries(new FormData(e.target))); };
    $('#btnArchive').onclick = () => {
      const t = byId(db.tasks, openedId);
      if (!t || !can('archive', t)) return;
      t.archived = true;
      save();
      closeModal($('#taskModal'));
      render();
      notice('Задача перемещена в архив');
    };
    $('#commentForm').onsubmit = (e) => {
      e.preventDefault();
      const input = e.target.text;
      const t = byId(db.tasks, openedId);
      if (t && input.value.trim()) {
        t.comments.push({ authorId: session, text: input.value.trim(), date: new Date().toLocaleString('ru-RU') });
        save();
        renderComments(t);
        input.value = '';
      }
    };
    $('#userForm').onsubmit = (e) => {
      e.preventDefault();
      const data = Object.fromEntries(new FormData(e.target));
      db.users.push({ id: Math.max(0, ...db.users.map((u) => u.id)) + 1, name: data.name.trim(), role: data.role });
      save();
      renderTeam();
      e.target.reset();
    };
  }

  if (!localStorage.getItem(KEY)) save();
  bind();
  showApp();
})();
