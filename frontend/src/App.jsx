import { useCallback, useEffect, useRef, useState } from "react";
import "./App.css";
import "./App.motion.css";

const API_URL = import.meta.env.VITE_API_URL_MSC ?? "http://localhost:8000";

async function request(path, { method = "GET", body, signal } = {}) {
  let response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      method,
      signal,
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch (cause) {
    if (cause.name === "AbortError") throw cause;
    const error = new Error("ตรวจสอบการเชื่อมต่อ แล้วลองใหม่อีกครั้ง", { cause });
    error.name = "ConnectionError";
    throw error;
  }

  if (!response.ok) {
    throw new Error(
      response.status >= 500
        ? "ระบบยังไม่พร้อมใช้งาน กรุณาลองอีกครั้งในอีกสักครู่"
        : "ไม่สามารถทำรายการได้ กรุณาลองอีกครั้ง",
    );
  }

  if (response.status === 204) return;
  if (response.headers.get("content-type")?.includes("application/json")) {
    return response.json();
  }
}

export default function App() {
  const [todos, setTodos] = useState([]);
  const [title, setTitle] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [editTitle, setEditTitle] = useState("");
  const [panelWidth, setPanelWidth] = useState(520);
  const resizeDrag = useRef(null);

  function startResize(event, side) {
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    const panel = event.currentTarget.parentElement;
    const container = panel.parentElement;
    const styles = getComputedStyle(container);
    resizeDrag.current = {
      x: event.clientX,
      width: panel.getBoundingClientRect().width,
      max: Math.min(820, container.clientWidth - parseFloat(styles.paddingLeft) - parseFloat(styles.paddingRight)),
      side,
    };
  }

  function resizePanel(event) {
    const drag = resizeDrag.current;
    if (!drag) return;
    const width = drag.width + (event.clientX - drag.x) * (drag.side === "right" ? 2 : -2);
    setPanelWidth(Math.max(Math.min(360, drag.max), Math.min(drag.max, width)));
  }
  const [error, setError] = useState(null);
  const loadController = useRef(null);
  const taskElements = useRef(new Map());
  const removalAnimation = useRef(null);
  const connectionUnavailable = error?.name === "ConnectionError";
  const controlsDisabled = loading || saving || connectionUnavailable;
  const completedCount = todos.filter((todo) => todo.completed).length;
  const allCompleted = todos.length > 0 && completedCount === todos.length;
  const isEmpty = !loading && !error && todos.length === 0;
  const today = new Date();
  const dateLabel = new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
  }).format(today);

  const loadTodos = useCallback(async () => {
    loadController.current?.abort();
    const controller = new AbortController();
    loadController.current = controller;
    setLoading(true);

    try {
      const items = await request("/getDataTodo", { signal: controller.signal });
      if (!controller.signal.aborted) {
        setTodos(items);
        setError(null);
      }
    } catch (err) {
      if (!controller.signal.aborted) setError(err);
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadTodos();
    return () => {
      loadController.current?.abort();
      removalAnimation.current?.cancel();
    };
  }, [loadTodos]);

  async function save(change) {
    if (controlsDisabled) return;
    setSaving(true);
    setError(null);

    try {
      await change();
    } catch (err) {
      setError(err);
    } finally {
      // Refresh even after a partial bulk update so the UI matches the API.
      try {
        setTodos(await request("/getDataTodo"));
      } catch (err) {
        setError((currentError) => err.name === "ConnectionError" ? err : currentError || err);
      }
      setSaving(false);
    }
  }

  function addTodo(event) {
    event.preventDefault();
    const taskTitle = title.trim();
    if (!taskTitle || saving) return;

    save(async () => {
      await request("/createTask", {
        method: "POST",
        body: { title: taskTitle, completed: false },
      });
      setTitle("");
    });
  }

  function renameTodo(event, todo) {
    event.preventDefault();
    const nextTitle = editTitle.trim();
    if (controlsDisabled || !nextTitle || nextTitle.length > 120) return;
    if (nextTitle === todo.title) {
      setEditingId(null);
      return;
    }
    save(async () => {
      await request(`/todos/${encodeURIComponent(todo.id)}`, {
        method: "PATCH",
        body: { title: nextTitle },
      });
      setEditingId(null);
    });
  }

  function toggleTodo(todo, completed) {
    save(() =>
      request(`/todos/${encodeURIComponent(todo.id)}`, {
        method: "PATCH",
        body: { completed },
      }),
    );
  }

  function deleteTodo(id) {
    save(async () => {
      await request(`/deleteTodo/${encodeURIComponent(id)}`, { method: "DELETE" });

      // Only animate a removal once the API has confirmed the deletion.
      const row = taskElements.current.get(id);
      if (
        row?.animate &&
        !window.matchMedia("(prefers-reduced-motion: reduce)").matches
      ) {
        const animation = row.animate(
          [
            {
              height: `${row.offsetHeight}px`,
              minHeight: `${row.offsetHeight}px`,
              paddingTop: "8px",
              paddingBottom: "8px",
              marginBottom: "10px",
              opacity: 1,
              transform: "translateX(0) scale(1)",
            },
            {
              height: "0px",
              minHeight: "0px",
              paddingTop: "0px",
              paddingBottom: "0px",
              marginBottom: "0px",
              opacity: 0,
              transform: "translateX(12px) scale(0.97)",
            },
          ],
          { duration: 240, easing: "cubic-bezier(0.4, 0, 0.2, 1)", fill: "forwards" },
        );
        removalAnimation.current = animation;
        try {
          await animation.finished;
        } catch {
          // Cancellation (for example on unmount) must not block the API refresh.
        } finally {
          removalAnimation.current = null;
        }
      }

      setTodos((currentTodos) => currentTodos.filter((todo) => todo.id !== id));
    });
  }

  function deleteAllTodos() {
    if (controlsDisabled || todos.length === 0) return;

    save(async () => {
      const results = await Promise.allSettled(
        todos.map((todo) =>
          request(`/deleteTodo/${encodeURIComponent(todo.id)}`, {
            method: "DELETE",
          }),
        ),
      );

      if (results.some((result) => result.status === "rejected")) {
        throw new Error("ลบบางรายการไม่สำเร็จ กรุณาตรวจสอบรายการที่เหลือแล้วลองอีกครั้ง");
      }
    });
  }

  function toggleAllTodos() {
    const completed = !allCompleted;
    const todosToUpdate = todos.filter(
      (todo) => Boolean(todo.completed) !== completed,
    );
    if (todosToUpdate.length === 0) return;

    save(async () => {
      const results = await Promise.allSettled(
        todosToUpdate.map((todo) =>
          request(`/todos/${encodeURIComponent(todo.id)}`, {
            method: "PATCH",
            body: { completed },
          }),
        ),
      );

      if (results.some((result) => result.status === "rejected")) {
        throw new Error("อัปเดตบางรายการไม่สำเร็จ กรุณาตรวจสอบสถานะงานแล้วลองอีกครั้ง");
      }
    });
  }

  return (
    <main className="todo-page" style={{ "--panel-width": `${panelWidth}px` }}>
      {["left", "right"].map((side) => (
        <div
          key={side}
          className={`todo-resize-edge todo-resize-edge-${side}`}
          role="separator"
          aria-label="Resize Todo panel"
          aria-orientation="vertical"
          aria-valuemin={360}
          aria-valuemax={820}
          aria-valuenow={Math.round(panelWidth)}
          tabIndex={0}
          onPointerDown={(event) => startResize(event, side)}
          onPointerMove={resizePanel}
          onPointerUp={() => { resizeDrag.current = null; }}
          onPointerCancel={() => { resizeDrag.current = null; }}
          onLostPointerCapture={() => { resizeDrag.current = null; }}
          onKeyDown={(event) => {
            if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
            event.preventDefault();
            const direction = (event.key === "ArrowRight" ? 1 : -1) * (side === "right" ? 1 : -1);
            setPanelWidth((width) => Math.max(360, Math.min(820, width + direction * 20)));
          }}
        />
      ))}
      <header className="todo-header">
        <div className="todo-heading-group">
          <h1>My Tasks</h1>
          <time className="todo-date" dateTime={[
            today.getFullYear(),
            String(today.getMonth() + 1).padStart(2, "0"),
            String(today.getDate()).padStart(2, "0"),
          ].join("-")}>
            {dateLabel}
          </time>
        </div>
        <span
          className="todo-status"
          role="status"
          data-completed={allCompleted && !connectionUnavailable}
          data-offline={connectionUnavailable}
        >
          <span className="todo-status-dot" aria-hidden="true" />
          <span className="todo-status-label">
            <span data-visible={!allCompleted && !connectionUnavailable} aria-hidden={allCompleted || connectionUnavailable}>Active</span>
            <span data-visible={allCompleted && !connectionUnavailable} aria-hidden={!allCompleted || connectionUnavailable}>Completed</span>
            <span data-visible={connectionUnavailable} aria-hidden={!connectionUnavailable}>Offline</span>
          </span>
        </span>
      </header>

      <section className="todo-section" aria-labelledby="todo-heading">
        <div className="todo-toolbar">
          <div className="todo-list-heading">
            <span
              className="todo-count"
              aria-live="polite"
              aria-atomic="true"
              aria-label={`เสร็จแล้ว ${completedCount} จาก ${todos.length} งาน`}
            >
              <span className="todo-count-value" key={`${completedCount}/${todos.length}`}>
                {completedCount}/{todos.length}
              </span>
            </span>
            <span className="todo-heading-dot" aria-hidden="true">·</span>
            <h2 id="todo-heading">Task List</h2>
          </div>
          <button
            className="todo-complete-all"
            type="button"
            role="switch"
            aria-label="ทำทุกงานให้เสร็จ (Completed)"
            aria-checked={allCompleted}
            onClick={toggleAllTodos}
            disabled={controlsDisabled || todos.length === 0}
          >
            <span className="todo-switch" aria-hidden="true">
              <span className="todo-switch-thumb" />
            </span>
            <span>Completed</span>
          </button>
        </div>

        <button
          className="todo-delete-all"
          type="button"
          onClick={deleteAllTodos}
          disabled={controlsDisabled || todos.length === 0}
        >
          Delete all
        </button>

        <div className="todo-scroll-area" aria-busy={loading || saving} data-empty={isEmpty}>
        {error && (
          <div className="todo-error" data-empty={todos.length === 0}>
            <span className="todo-error-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none">
                {connectionUnavailable ? (
                  <>
                    <path d="m3 3 18 18M8.5 8.5A11.5 11.5 0 0 1 21 9M3 9a11.5 11.5 0 0 1 2-1.5M6 12a8 8 0 0 1 2.5-1.5M12.5 10.5A8 8 0 0 1 18 12M9 15a4.5 4.5 0 0 1 6 0" />
                    <circle cx="12" cy="18" r="0.75" fill="currentColor" stroke="none" />
                  </>
                ) : (
                  <>
                    <circle cx="12" cy="12" r="9" />
                    <path d="M12 7v6m0 3h.01" />
                  </>
                )}
              </svg>
            </span>
            <div className="todo-error-copy" role="alert">
              <h3>{connectionUnavailable ? "Disconnected" : "ทำรายการไม่สำเร็จ"}</h3>
              <p>{error.message}</p>
            </div>
            <button
              className="todo-retry"
              type="button"
              onClick={loadTodos}
              disabled={loading || saving}
              aria-label={loading ? "กำลังเชื่อมต่อใหม่" : "ลองเชื่อมต่อใหม่"}
            >
              <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" data-spinning={loading}>
                <path d="M20 7v5h-5M4 17v-5h5M6.1 7a7 7 0 0 1 11.6-1L20 9M4 15l2.3 3A7 7 0 0 0 17.9 17" />
              </svg>
              <span>{loading ? "กำลังเชื่อมต่อ..." : "ลองอีกครั้ง"}</span>
            </button>
          </div>
        )}
        {loading && !error && <p className="todo-message" role="status">กำลังโหลดรายการ…</p>}
        {isEmpty && (
          <div className="todo-empty" role="status">
            <span className="todo-empty-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none">
                <rect x="5" y="4" width="14" height="17" rx="3" />
                <path d="M9 4V3h6v1M9 9h6M9 13h6M9 17h3" />
              </svg>
            </span>
            <div className="todo-empty-copy">
              <h3>ยังไม่มีรายการงาน</h3>
            </div>
          </div>
        )}

        <ul className="todo-list">
          {todos.map((todo, index) => (
            <li
              className="todo-row"
              key={todo.id}
              style={{ "--task-enter-delay": `${Math.min(index, 4) * 30}ms` }}
              ref={(element) => {
                if (element) taskElements.current.set(todo.id, element);
                else taskElements.current.delete(todo.id);
              }}
            >
              {editingId === todo.id ? (
                <form className="todo-edit-form" onSubmit={(event) => renameTodo(event, todo)}>
                  <input
                    aria-label="ชื่อ task ใหม่"
                    value={editTitle}
                    onChange={(event) => setEditTitle(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Escape" && !saving) setEditingId(null);
                    }}
                    maxLength={120}
                    required
                    autoFocus
                    disabled={controlsDisabled}
                  />
                  <button type="submit" aria-label="บันทึกชื่อ" title="บันทึก" disabled={controlsDisabled || !editTitle.trim()}>
                    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m5 12 4 4L19 6" /></svg>
                  </button>
                  <button type="button" aria-label="ยกเลิกการแก้ไข" title="ยกเลิก" onClick={() => setEditingId(null)} disabled={saving}>
                    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" /></svg>
                  </button>
                </form>
              ) : (
              <label className="todo-task">
                <input
                  type="checkbox"
                  checked={Boolean(todo.completed)}
                  onChange={(event) => toggleTodo(todo, event.target.checked)}
                  disabled={controlsDisabled}
                />
                <span>{todo.title}</span>
              </label>
              )}

              {editingId !== todo.id && (
                <button
                  className="todo-edit"
                  type="button"
                  aria-label={`แก้ไขชื่อ ${todo.title}`}
                  title="แก้ไขชื่อ"
                  onClick={() => {
                    setEditingId(todo.id);
                    setEditTitle(todo.title);
                  }}
                  disabled={controlsDisabled}
                >
                  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    <path d="m14 5 5 5M4 20l5-1L20 8a2.1 2.1 0 0 0-5-5L4 14l-1 6Z" />
                  </svg>
                </button>
              )}

              <button
                className="todo-delete"
                type="button"
                aria-label={`ลบ ${todo.title}`}
                onClick={() => deleteTodo(todo.id)}
                disabled={controlsDisabled}
              >
                <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5" />
                </svg>
              </button>
            </li>
          ))}
        </ul>
        </div>
      </section>

      <footer className="todo-footer">
        <form className="todo-form" onSubmit={addTodo}>
          <input
            aria-label="ชื่องานใหม่"
            placeholder="พิมพ์รายการงานใหม่..."
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            disabled={controlsDisabled}
            autoComplete="off"
          />
          <button
            type="submit"
            aria-label="เพิ่มงาน"
            disabled={controlsDisabled || !title.trim()}
          >
            <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="M5 12h14m-6-6 6 6-6 6" />
            </svg>
          </button>
        </form>
      </footer>
    </main>
  );
}
