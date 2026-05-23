from fastapi import FastAPI
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel
from pathlib import Path
from datetime import datetime
import json
import uuid
from collections import defaultdict

BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = BASE_DIR / "data"
COURSES_FILE = DATA_DIR / "courses.json"
HISTORY_FILE = DATA_DIR / "history.json"

app = FastAPI(title="CourseHub")
app.mount("/static", StaticFiles(directory=BASE_DIR), name="static")


class CoursePayload(BaseModel):
    title: str
    category: str = "General"
    url: str = ""

    lessons_total: int = 10
    lessons_done: int = 0

    assignments_total: int = 0
    assignments_done: int = 0

    points_total: int = 0
    points_done: int = 0

    priority: int = 3
    status: str = "active"
    next_action: str = "Сделать следующий маленький шаг."
    notes: str = ""


class UpdateAction(BaseModel):
    next_action: str


def now():
    return datetime.now().isoformat(timespec="seconds")


def read_json(path: Path, default):
    if not path.exists():
        return default
    with path.open("r", encoding="utf-8") as f:
        return json.load(f)


def write_json(path: Path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)


def read_courses():
    return read_json(COURSES_FILE, [])


def write_courses(courses):
    write_json(COURSES_FILE, courses)


def add_history(event):
    history = read_json(HISTORY_FILE, [])
    history.append({"ts": now(), **event})
    history = history[-300:]
    write_json(HISTORY_FILE, history)


def normalize_course(c):
    # поддержка старого формата total_steps/done_steps
    if "lessons_total" not in c:
        c["lessons_total"] = int(c.get("total_steps", 0))
    if "lessons_done" not in c:
        c["lessons_done"] = int(c.get("done_steps", 0))

    c.setdefault("assignments_total", 0)
    c.setdefault("assignments_done", 0)
    c.setdefault("points_total", 0)
    c.setdefault("points_done", 0)
    c.setdefault("priority", 3)
    c.setdefault("status", "active")
    c.setdefault("category", "General")
    c.setdefault("url", "")
    c.setdefault("next_action", "Сделать следующий маленький шаг.")
    c.setdefault("notes", "")
    c.setdefault("last_touched", None)
    return c


def progress(course):
    c = normalize_course(dict(course))

    lessons_total = max(0, int(c.get("lessons_total", 0)))
    lessons_done = max(0, int(c.get("lessons_done", 0)))

    assignments_total = max(0, int(c.get("assignments_total", 0)))
    assignments_done = max(0, int(c.get("assignments_done", 0)))

    parts = []

    if lessons_total > 0:
        parts.append(min(100, lessons_done / lessons_total * 100))

    if assignments_total > 0:
        parts.append(min(100, assignments_done / assignments_total * 100))

    if not parts:
        return 0

    return round(sum(parts) / len(parts))


def points_progress(course):
    total = max(0, int(course.get("points_total", 0)))
    done = max(0, int(course.get("points_done", 0)))
    if total <= 0:
        return 0
    return round(min(100, done / total * 100))


def course_score(course):
    c = normalize_course(dict(course))

    if c.get("status") != "active":
        return -9999

    score = int(c.get("priority", 3)) * 10

    p = progress(c)
    if 60 <= p < 100:
        score += 8
    elif p == 0:
        score += 3

    last = c.get("last_touched")
    if not last:
        score += 12
    else:
        try:
            last_dt = datetime.fromisoformat(last)
            hours = (datetime.now() - last_dt).total_seconds() / 3600
            score += min(20, int(hours / 6))
        except Exception:
            score += 5

    return score


def find_course(courses, course_id):
    for c in courses:
        if c["id"] == course_id:
            return c
    return None


def enrich(c):
    c = normalize_course(c)
    c["progress"] = progress(c)
    c["points_progress"] = points_progress(c)
    return c


def apply_payload(c, payload: CoursePayload):
    c["title"] = payload.title.strip()
    c["category"] = payload.category.strip() or "General"
    c["url"] = payload.url.strip()

    c["lessons_total"] = max(0, payload.lessons_total)
    c["lessons_done"] = max(0, min(payload.lessons_done, c["lessons_total"]))

    c["assignments_total"] = max(0, payload.assignments_total)
    c["assignments_done"] = max(0, min(payload.assignments_done, c["assignments_total"]))

    c["points_total"] = max(0, payload.points_total)
    c["points_done"] = max(0, min(payload.points_done, c["points_total"]))

    c["priority"] = max(1, min(5, payload.priority))

    if payload.status in {"active", "paused", "finished"}:
        c["status"] = payload.status
    else:
        c["status"] = "active"

    c["next_action"] = payload.next_action.strip() or "Сделать следующий маленький шаг."
    c["notes"] = payload.notes.strip()

    return c


@app.get("/")
def index():
    return FileResponse(BASE_DIR / "index.html")


@app.get("/api/courses")
def courses():
    items = [enrich(c) for c in read_courses()]
    return {"courses": items}


@app.get("/api/next")
def next_course():
    courses = [enrich(c) for c in read_courses()]
    active = [c for c in courses if c.get("status") == "active"]

    if not active:
        return JSONResponse({"error": "Нет активных курсов."}, status_code=404)

    chosen = max(active, key=course_score)
    chosen["score"] = course_score(chosen)
    return chosen


@app.post("/api/courses")
def create_course(payload: CoursePayload):
    courses = read_courses()

    course = {
        "id": str(uuid.uuid4())[:8],
        "last_touched": None,
    }

    apply_payload(course, payload)

    courses.append(course)
    write_courses(courses)

    add_history({
        "type": "created",
        "course_id": course["id"],
        "title": course["title"],
    })

    return enrich(course)


@app.put("/api/courses/{course_id}")
def update_course(course_id: str, payload: CoursePayload):
    courses = read_courses()
    c = find_course(courses, course_id)

    if not c:
        return JSONResponse({"error": "course not found"}, status_code=404)

    apply_payload(c, payload)
    c["last_touched"] = now()

    write_courses(courses)

    add_history({
        "type": "edited",
        "course_id": c["id"],
        "title": c["title"],
    })

    return enrich(c)


@app.post("/api/courses/{course_id}/lesson")
def mark_lesson_done(course_id: str):
    courses = read_courses()
    c = find_course(courses, course_id)

    if not c:
        return JSONResponse({"error": "course not found"}, status_code=404)

    normalize_course(c)

    c["lessons_done"] = min(
        int(c.get("lessons_total", 0)),
        int(c.get("lessons_done", 0)) + 1
    )
    c["last_touched"] = now()

    if progress(c) >= 100:
        c["status"] = "finished"

    write_courses(courses)
    add_history({"type": "done_lesson", "course_id": c["id"], "title": c["title"]})

    return enrich(c)


@app.post("/api/courses/{course_id}/assignment")
def mark_assignment_done(course_id: str):
    courses = read_courses()
    c = find_course(courses, course_id)

    if not c:
        return JSONResponse({"error": "course not found"}, status_code=404)

    normalize_course(c)

    c["assignments_done"] = min(
        int(c.get("assignments_total", 0)),
        int(c.get("assignments_done", 0)) + 1
    )
    c["last_touched"] = now()

    if progress(c) >= 100:
        c["status"] = "finished"

    write_courses(courses)
    add_history({"type": "done_assignment", "course_id": c["id"], "title": c["title"]})

    return enrich(c)


@app.post("/api/courses/{course_id}/touch")
def touch(course_id: str):
    courses = read_courses()
    c = find_course(courses, course_id)

    if not c:
        return JSONResponse({"error": "course not found"}, status_code=404)

    normalize_course(c)
    c["last_touched"] = now()

    write_courses(courses)
    add_history({"type": "touched", "course_id": c["id"], "title": c["title"]})

    return enrich(c)


@app.post("/api/courses/{course_id}/pause")
def pause(course_id: str):
    courses = read_courses()
    c = find_course(courses, course_id)

    if not c:
        return JSONResponse({"error": "course not found"}, status_code=404)

    normalize_course(c)

    c["status"] = "paused" if c.get("status") == "active" else "active"
    c["last_touched"] = now()

    write_courses(courses)
    add_history({
        "type": "status",
        "course_id": c["id"],
        "title": c["title"],
        "status": c["status"],
    })

    return enrich(c)


@app.post("/api/courses/{course_id}/action")
def update_next_action(course_id: str, payload: UpdateAction):
    courses = read_courses()
    c = find_course(courses, course_id)

    if not c:
        return JSONResponse({"error": "course not found"}, status_code=404)

    normalize_course(c)

    c["next_action"] = payload.next_action.strip()
    c["last_touched"] = now()

    write_courses(courses)
    add_history({"type": "next_action", "course_id": c["id"], "title": c["title"]})

    return enrich(c)


@app.delete("/api/courses/{course_id}")
def delete_course(course_id: str):
    courses = read_courses()
    c = find_course(courses, course_id)

    if not c:
        return JSONResponse({"error": "course not found"}, status_code=404)

    courses = [x for x in courses if x["id"] != course_id]

    write_courses(courses)
    add_history({"type": "deleted", "course_id": c["id"], "title": c["title"]})

    return {"ok": True}


@app.get("/api/history")
def history():
    items = read_json(HISTORY_FILE, [])
    return {"items": list(reversed(items[-30:]))}


@app.get("/api/analytics")
def analytics():
    courses = [enrich(c) for c in read_courses()]
    history = read_json(HISTORY_FILE, [])

    total = len(courses)
    active = len([c for c in courses if c.get("status") == "active"])
    paused = len([c for c in courses if c.get("status") == "paused"])
    finished = len([c for c in courses if c.get("status") == "finished"])

    lessons_total = sum(int(c.get("lessons_total", 0)) for c in courses)
    lessons_done = sum(int(c.get("lessons_done", 0)) for c in courses)

    assignments_total = sum(int(c.get("assignments_total", 0)) for c in courses)
    assignments_done = sum(int(c.get("assignments_done", 0)) for c in courses)

    points_total = sum(int(c.get("points_total", 0)) for c in courses)
    points_done = sum(int(c.get("points_done", 0)) for c in courses)

    avg_progress = round(sum(c.get("progress", 0) for c in courses) / total) if total else 0
    points_percent = round(points_done / points_total * 100) if points_total else 0

    categories = defaultdict(lambda: {
        "total": 0,
        "active": 0,
        "finished": 0,
        "progress_sum": 0,
        "lessons_done": 0,
        "lessons_total": 0,
        "assignments_done": 0,
        "assignments_total": 0,
        "points_done": 0,
        "points_total": 0,
    })

    for c in courses:
        cat = c.get("category") or "General"
        categories[cat]["total"] += 1
        categories[cat]["progress_sum"] += c.get("progress", 0)

        if c.get("status") == "active":
            categories[cat]["active"] += 1
        if c.get("status") == "finished":
            categories[cat]["finished"] += 1

        categories[cat]["lessons_done"] += int(c.get("lessons_done", 0))
        categories[cat]["lessons_total"] += int(c.get("lessons_total", 0))
        categories[cat]["assignments_done"] += int(c.get("assignments_done", 0))
        categories[cat]["assignments_total"] += int(c.get("assignments_total", 0))
        categories[cat]["points_done"] += int(c.get("points_done", 0))
        categories[cat]["points_total"] += int(c.get("points_total", 0))

    category_rows = []
    for name, data in categories.items():
        avg = round(data["progress_sum"] / data["total"]) if data["total"] else 0
        category_rows.append({"name": name, "avg_progress": avg, **data})

    recent_done = [
        x for x in history
        if x.get("type") in {"done_lesson", "done_assignment", "created", "edited"}
    ][-10:]

    return {
        "summary": {
            "total": total,
            "active": active,
            "paused": paused,
            "finished": finished,
            "avg_progress": avg_progress,
            "lessons_done": lessons_done,
            "lessons_total": lessons_total,
            "assignments_done": assignments_done,
            "assignments_total": assignments_total,
            "points_done": points_done,
            "points_total": points_total,
            "points_percent": points_percent,
        },
        "categories": sorted(category_rows, key=lambda x: x["name"].lower()),
        "recent": list(reversed(recent_done)),
    }
