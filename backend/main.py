from fastapi import FastAPI
from pydantic import BaseModel, field_validator
import uuid
from fastapi.middleware.cors import CORSMiddleware
from fastapi import FastAPI, HTTPException

app = FastAPI()
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"],
    allow_methods=["GET", "POST", "PATCH", "DELETE"],
    allow_headers=["Content-Type"],
)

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
    completed: bool

class TodoResponse(BaseModel):
    id: str
    title: str
    completed: bool

tasks = []

@app.get("/getDataTodo", status_code=200, response_model=list[TodoResponse])
def getData():
    return tasks

@app.post("/createTask", status_code=201)
def createTask(data: todoData):
    tasks.append(
    {
        "id":str(uuid.uuid4()),
        "title":data.title,
        "completed":data.completed
    })
    return tasks

@app.patch("/todos/{id}", status_code=200, response_model=TodoResponse)
def todos(id: str, data: tadoUpdate):
    for task in tasks:
        if id == task["id"]:
            task["completed"] = data.completed

            return task

    raise HTTPException(status_code=404, detail="Task not found")

@app.delete("/deleteTodo/{id}", status_code=200, response_model=list[TodoResponse])
def deleteTodo(id: str):
    for index, task in enumerate(tasks):
        if id == task["id"]:

            return tasks.pop(index)

    raise HTTPException(status_code=404, detail="Task not found")