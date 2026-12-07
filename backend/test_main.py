from fastapi.testclient import TestClient

from main import app


def test_create_task_rejects_blank_title():
    with TestClient(app) as client:
        before = client.get("/getDataTodo").json()

        response = client.post("/createTask", json={"title": "   "})

        assert response.status_code == 422
        assert client.get("/getDataTodo").json() == before