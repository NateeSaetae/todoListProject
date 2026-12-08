from fastapi import FastAPI
from pydantic import BaseModel, field_validator
import uuid
import sqlite3
from pathlib import Path
from fastapi.middleware.cors import CORSMiddleware
from fastapi import FastAPI, HTTPException

app = FastAPI()
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"],
    allow_methods=["GET", "POST", "PATCH", "DELETE"],
    allow_headers=["Content-Type"],
)

DB_PATH = Path(__file__).resolve().parent / "   todos.db"

class todoData(BaseModel):
    title: str
    completed: bool = False

    @field_validator("title")
    @classmethod
    def validate_title(cls, value:str) -> str:
        title = value.strip()

        if not 1 <= len(title) <= 120:
            raise ValueError("Title must be between 1 and 120 characters")

        return title

class tadoUpdate(BaseModel):
    completed: bool | None = None
    title: str | None = None

    @field_validator("title")
    @classmethod
    def validate_title(cls, value: str | None) -> str | None:
        if value is None:
            return None

        title_v = value.strip()

        if not 1 <= len(title_v) <= 120:
            raise ValueError("Title must be between 1 and 120 characters")

        return title_v

class TodoResponse(BaseModel):
    id: str
    title: str
    completed: bool

def init_db():
    conn = sqlite3.connect(DB_PATH)
    try:
        conn.execute("""
            CREATE TABLE IF NOT EXISTS todos (
                id TEXT PRIMARY KEY NOT NULL,
                title TEXT NOT NULL,
                completed INTEGER NOT NULL DEFAULT 0
            )
        """)
        conn.commit()
    finally:
        conn.close()

init_db()
tasks = []

@app.get("/getDataTodo", status_code=200, response_model=list[TodoResponse])
def getData():
    conn = sqlite3.connect(DB_PATH)
    try:
        conn.row_factory = sqlite3.Row
        tasks_db = conn.execute("select id, title, completed from todos").fetchall()
        result = []

        for row in tasks_db:
            result.append({
                "id": row["id"],
                "title": row["title"],
                "completed": row["completed"]
            })

        return result
    finally:
        conn.close()

@app.post("/createTask", status_code=201, response_model=list[TodoResponse])
def createTask(data: todoData):

    conn = sqlite3.connect(DB_PATH)
    task_id = str(uuid.uuid4())
    try:
        conn.execute(
            "INSERT INTO todos (id, title, completed) VALUES (?, ?, ?)",
            (task_id, data.title, int(data.completed)),
        )
        conn.commit()

    finally:
        conn.close()

    return getData()

@app.patch("/todos/{id}", status_code=200, response_model=TodoResponse)
def todos(id: str, data: tadoUpdate):
    conn = sqlite3.connect(DB_PATH)
    assignments = []
    values = []

    try:
        conn.row_factory = sqlite3.Row

        if data.title is not None:
            assignments.append("title = ?")
            values.append(data.title)

        if data.completed is not None:
            assignments.append("completed = ?")
            values.append(int(data.completed))

        if not assignments:
            raise HTTPException(status_code=422, detail="Provide title or completed")
        
        set_clause = ", ".join(assignments)
        values.append(id)

        cursor = conn.execute(
            f"UPDATE todos SET {set_clause} WHERE id = ?",
            values,
        )

        if cursor.rowcount == 0:
            raise HTTPException(status_code=404, detail="Task not found")

        result = conn.execute(
            "SELECT id, title, completed FROM todos WHERE id = ?",
            (id,),
        ).fetchone()

        conn.commit()
        return dict(result)

    finally:
        conn.close()

@app.delete("/deleteTodo/{id}", status_code=200, response_model=TodoResponse)
def deleteTodo(id: str):
    conn = sqlite3.connect(DB_PATH)

    try:
        conn.row_factory = sqlite3.Row
        task_deleted = conn.execute("SELECT id, title, completed FROM todos WHERE id = ?",(id,),).fetchone()

        if task_deleted is None:
                    raise HTTPException(status_code=404, detail="Task not found")
        conn.execute("DELETE FROM todos WHERE id = ?",(id,),)

        conn.commit()
        return dict(task_deleted)
    finally:
        conn.close()