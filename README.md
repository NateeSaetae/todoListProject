# todoListProject

## Backend (Windows)

Install Python first and confirm that `py --version` works. Then, from the project directory:

```cmd
cd backend
py -m venv .venv
.venv\Scripts\python.exe -m pip install -r requirements.txt
.venv\Scripts\python.exe -m uvicorn main:app --reload
```

API documentation: http://127.0.0.1:8000/docs

To install test dependencies and run tests from `backend`:

```cmd
.venv\Scripts\python.exe -m pip install -r requirements-dev.txt
.venv\Scripts\python.exe -m pytest
```
