const coursesEl = document.getElementById("courses");
const nextCard = document.getElementById("next-card");
const analyticsEl = document.getElementById("analytics");
const courseForm = document.getElementById("course-form");
const formTitle = document.getElementById("form-title");
const submitBtn = document.getElementById("submit-btn");

let coursesCache = [];

function escapeHtml(text) {
  return String(text ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

function showTab(name) {
  document.getElementById("tab-courses").classList.toggle("hidden", name !== "courses");
  document.getElementById("tab-analytics").classList.toggle("hidden", name !== "analytics");

  if (name === "analytics") {
    loadAnalytics();
  }
}

function statusLabel(status) {
  if (status === "active") return "active";
  if (status === "paused") return "paused";
  if (status === "finished") return "finished";
  return status || "unknown";
}

function metricLine(done, total, label) {
  return `
    <div class="stat">
      <strong>${done}/${total}</strong>
      <span>${label}</span>
    </div>
  `;
}

function courseHtml(c) {
  const lessonsDone = c.lessons_done ?? c.done_steps ?? 0;
  const lessonsTotal = c.lessons_total ?? c.total_steps ?? 0;

  const assignmentsDone = c.assignments_done ?? 0;
  const assignmentsTotal = c.assignments_total ?? 0;

  const pointsDone = c.points_done ?? 0;
  const pointsTotal = c.points_total ?? 0;

  const url = c.url
    ? `<a href="${escapeHtml(c.url)}" target="_blank">Открыть курс</a>`
    : `<span class="muted">Ссылки нет</span>`;

  const status = statusLabel(c.status);

  return `
    <article class="course-card">
      <div class="course-head">
        <div>
          <div class="course-title">${escapeHtml(c.title)}</div>
          <div class="category">${escapeHtml(c.category)} · priority ${escapeHtml(c.priority)}</div>
        </div>
        <div class="status ${escapeHtml(status)}">${escapeHtml(status)}</div>
      </div>

      <div class="progress">
        <div style="width:${Number(c.progress || 0)}%"></div>
      </div>

      <div class="meta">${Number(c.progress || 0)}% общего прогресса</div>

      <div class="stats">
        ${metricLine(lessonsDone, lessonsTotal, "занятий")}
        ${metricLine(assignmentsDone, assignmentsTotal, "заданий")}
        ${metricLine(pointsDone, pointsTotal, "баллов")}
      </div>

      <p class="next-action">${escapeHtml(c.next_action)}</p>

      ${c.notes ? `<p class="meta">${escapeHtml(c.notes)}</p>` : ""}

      <p>${url}</p>

      <div class="actions">
        <button onclick="doneLesson('${c.id}')">✅ +1 занятие</button>
        <button onclick="doneAssignment('${c.id}')">📝 +1 задание</button>
        <button onclick="touchCourse('${c.id}')">👀 Просто трогал</button>
        <button onclick="pauseCourse('${c.id}')">${c.status === "active" ? "⏸ Пауза" : "▶ Вернуть"}</button>
        <button onclick="startEdit('${c.id}')">✏ Редактировать</button>
        <button onclick="deleteCourse('${c.id}')">🗑</button>
      </div>
    </article>
  `;
}

function nextHtml(c) {
  const lessonsDone = c.lessons_done ?? c.done_steps ?? 0;
  const lessonsTotal = c.lessons_total ?? c.total_steps ?? 0;

  const assignmentsDone = c.assignments_done ?? 0;
  const assignmentsTotal = c.assignments_total ?? 0;

  const pointsDone = c.points_done ?? 0;
  const pointsTotal = c.points_total ?? 0;

  const url = c.url
    ? `<p><a href="${escapeHtml(c.url)}" target="_blank">Открыть курс</a></p>`
    : "";

  return `
    <p class="eyebrow">следующий шаг · ${escapeHtml(c.category)} · score ${escapeHtml(c.score ?? "-")}</p>

    <h2>${escapeHtml(c.title)}</h2>

    <p class="next-action">${escapeHtml(c.next_action)}</p>

    ${url}

    <div class="progress">
      <div style="width:${Number(c.progress || 0)}%"></div>
    </div>

    <div class="meta">${Number(c.progress || 0)}% общего прогресса</div>

    <div class="stats">
      ${metricLine(lessonsDone, lessonsTotal, "занятий")}
      ${metricLine(assignmentsDone, assignmentsTotal, "заданий")}
      ${metricLine(pointsDone, pointsTotal, "баллов")}
    </div>

    <div class="actions">
      <button onclick="doneLesson('${c.id}')">✅ +1 занятие</button>
      <button onclick="doneAssignment('${c.id}')">📝 +1 задание</button>
      <button onclick="loadNext()">🔁 Другое</button>
      <button onclick="pauseCourse('${c.id}')">⏸ Пауза</button>
      <button onclick="startEdit('${c.id}')">✏ Редактировать</button>
    </div>
  `;
}

async function loadCourses() {
  coursesEl.innerHTML = `<div class="empty">Загружаю курсы...</div>`;

  const res = await fetch("/api/courses");
  const data = await res.json();

  coursesCache = data.courses || [];

  if (!coursesCache.length) {
    coursesEl.innerHTML = `<div class="empty">Курсов пока нет.</div>`;
    return;
  }

  coursesEl.innerHTML = coursesCache.map(courseHtml).join("");
}

async function loadNext() {
  nextCard.innerHTML = `<p class="muted">Выбираю...</p>`;

  const res = await fetch("/api/next");
  const data = await res.json();

  if (!res.ok) {
    nextCard.innerHTML = `<p class="muted">${escapeHtml(data.error || "Нет активных курсов.")}</p>`;
    return;
  }

  nextCard.innerHTML = nextHtml(data);
}

async function doneLesson(id) {
  await fetch(`/api/courses/${id}/lesson`, { method: "POST" });
  await loadCourses();
  await loadNext();
}

async function doneAssignment(id) {
  await fetch(`/api/courses/${id}/assignment`, { method: "POST" });
  await loadCourses();
  await loadNext();
}

async function touchCourse(id) {
  await fetch(`/api/courses/${id}/touch`, { method: "POST" });
  await loadCourses();
}

async function pauseCourse(id) {
  await fetch(`/api/courses/${id}/pause`, { method: "POST" });
  await loadCourses();
  await loadNext();
}

async function deleteCourse(id) {
  if (!confirm("Удалить курс?")) return;

  await fetch(`/api/courses/${id}`, { method: "DELETE" });

  await loadCourses();
  await loadNext();
  await loadAnalytics();
}

function payloadFromForm() {
  const fd = new FormData(courseForm);

  return {
    title: fd.get("title"),
    category: fd.get("category") || "General",
    url: fd.get("url") || "",

    lessons_total: Number(fd.get("lessons_total") || 0),
    lessons_done: Number(fd.get("lessons_done") || 0),

    assignments_total: Number(fd.get("assignments_total") || 0),
    assignments_done: Number(fd.get("assignments_done") || 0),

    points_total: Number(fd.get("points_total") || 0),
    points_done: Number(fd.get("points_done") || 0),

    priority: Number(fd.get("priority") || 3),
    status: fd.get("status") || "active",
    next_action: fd.get("next_action") || "Сделать следующий маленький шаг.",
    notes: fd.get("notes") || "",
  };
}

async function submitCourse(event) {
  event.preventDefault();

  const fd = new FormData(courseForm);
  const id = fd.get("id");
  const payload = payloadFromForm();

  const url = id ? `/api/courses/${id}` : "/api/courses";
  const method = id ? "PUT" : "POST";

  const res = await fetch(url, {
    method,
    headers: {"Content-Type": "application/json"},
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const data = await res.json();
    alert(data.error || "Не удалось сохранить курс");
    return;
  }

  resetForm();

  await loadCourses();
  await loadNext();
  await loadAnalytics();
}

function startEdit(id) {
  const c = coursesCache.find(x => x.id === id);

  if (!c) {
    alert("Курс не найден в кэше. Нажми Обновить.");
    return;
  }

  showTab("courses");

  courseForm.elements["id"].value = c.id;
  courseForm.elements["title"].value = c.title || "";
  courseForm.elements["category"].value = c.category || "";
  courseForm.elements["url"].value = c.url || "";

  courseForm.elements["lessons_total"].value = c.lessons_total ?? c.total_steps ?? 0;
  courseForm.elements["lessons_done"].value = c.lessons_done ?? c.done_steps ?? 0;

  courseForm.elements["assignments_total"].value = c.assignments_total ?? 0;
  courseForm.elements["assignments_done"].value = c.assignments_done ?? 0;

  courseForm.elements["points_total"].value = c.points_total ?? 0;
  courseForm.elements["points_done"].value = c.points_done ?? 0;

  courseForm.elements["priority"].value = c.priority ?? 3;
  courseForm.elements["status"].value = c.status || "active";
  courseForm.elements["next_action"].value = c.next_action || "";
  courseForm.elements["notes"].value = c.notes || "";

  formTitle.textContent = "Редактировать курс";
  submitBtn.textContent = "Сохранить изменения";

  courseForm.scrollIntoView({ behavior: "smooth", block: "start" });
}

function resetForm() {
  courseForm.reset();
  courseForm.elements["id"].value = "";
  formTitle.textContent = "Добавить курс";
  submitBtn.textContent = "Добавить курс";
}

async function loadHistory() {
  nextCard.innerHTML = `<p class="muted">Загружаю историю...</p>`;

  const res = await fetch("/api/history");
  const data = await res.json();

  if (!data.items || !data.items.length) {
    nextCard.innerHTML = `<p class="muted">История пока пустая.</p>`;
    return;
  }

  nextCard.innerHTML = `
    <h2>История</h2>
    ${data.items.map(x => `
      <div class="history-item">
        <strong>${escapeHtml(x.type)} · ${escapeHtml(x.title || "")}</strong>
        <span>${escapeHtml(x.ts)}</span>
      </div>
    `).join("")}
  `;
}

function percent(done, total) {
  if (!total) return 0;
  return Math.round(Math.min(100, done / total * 100));
}

function bigStat(label, value, sub = "") {
  return `
    <div class="analytics-card">
      <strong>${escapeHtml(value)}</strong>
      <span>${escapeHtml(label)}</span>
      ${sub ? `<small>${escapeHtml(sub)}</small>` : ""}
    </div>
  `;
}

function categoryHtml(c) {
  const lessonsP = percent(c.lessons_done, c.lessons_total);
  const assignmentsP = percent(c.assignments_done, c.assignments_total);
  const pointsP = percent(c.points_done, c.points_total);

  return `
    <article class="category-card">
      <div class="course-head">
        <div>
          <div class="course-title">${escapeHtml(c.name)}</div>
          <div class="category">${c.total} курсов · active ${c.active} · finished ${c.finished}</div>
        </div>
        <div class="status active">${c.avg_progress}%</div>
      </div>

      <div class="progress"><div style="width:${c.avg_progress}%"></div></div>

      <div class="mini-bars">
        <div>
          <span>Занятия ${c.lessons_done}/${c.lessons_total}</span>
          <div class="progress tiny"><div style="width:${lessonsP}%"></div></div>
        </div>
        <div>
          <span>Задания ${c.assignments_done}/${c.assignments_total}</span>
          <div class="progress tiny"><div style="width:${assignmentsP}%"></div></div>
        </div>
        <div>
          <span>Баллы ${c.points_done}/${c.points_total}</span>
          <div class="progress tiny"><div style="width:${pointsP}%"></div></div>
        </div>
      </div>
    </article>
  `;
}

async function loadAnalytics() {
  analyticsEl.innerHTML = `<div class="empty">Считаю инфографику...</div>`;

  const res = await fetch("/api/analytics");
  const data = await res.json();

  const s = data.summary;

  analyticsEl.innerHTML = `
    <section class="analytics-grid">
      ${bigStat("всего курсов", s.total)}
      ${bigStat("активных", s.active)}
      ${bigStat("на паузе", s.paused)}
      ${bigStat("завершённых", s.finished)}
      ${bigStat("средний прогресс", `${s.avg_progress}%`)}
      ${bigStat("баллы", `${s.points_done}/${s.points_total}`, `${s.points_percent}%`)}
    </section>

    <section class="panel">
      <h2>Общий прогресс</h2>

      <p class="meta">Занятия: ${s.lessons_done}/${s.lessons_total}</p>
      <div class="progress"><div style="width:${percent(s.lessons_done, s.lessons_total)}%"></div></div>

      <p class="meta">Задания: ${s.assignments_done}/${s.assignments_total}</p>
      <div class="progress"><div style="width:${percent(s.assignments_done, s.assignments_total)}%"></div></div>

      <p class="meta">Баллы: ${s.points_done}/${s.points_total}</p>
      <div class="progress"><div style="width:${percent(s.points_done, s.points_total)}%"></div></div>
    </section>

    <section>
      <h2>По категориям</h2>
      <div class="category-grid">
        ${data.categories.length ? data.categories.map(categoryHtml).join("") : `<div class="empty">Категорий пока нет.</div>`}
      </div>
    </section>

    <section class="panel">
      <h2>Последние события</h2>
      ${data.recent.length ? data.recent.map(x => `
        <div class="history-item">
          <strong>${escapeHtml(x.type)} · ${escapeHtml(x.title || "")}</strong>
          <span>${escapeHtml(x.ts)}</span>
        </div>
      `).join("") : `<p class="muted">История пока пустая.</p>`}
    </section>
  `;
}

loadCourses();
