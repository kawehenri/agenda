from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy.exc import SQLAlchemyError
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request

from app.core.config import get_settings
from app.routes import appointments, backup, finance, health, kanban

settings = get_settings()

app = FastAPI(title="Agenda API", version="1.0.0")


class RequireBearerMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next):
        if request.method == "OPTIONS" or request.url.path == "/health":
            return await call_next(request)
        header = request.headers.get("authorization", "")
        if not header.lower().startswith("bearer "):
            return JSONResponse(status_code=401, content={"detail": "Autenticação necessária."})
        return await call_next(request)


app.add_middleware(RequireBearerMiddleware)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins(),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


app.include_router(health.router)
app.include_router(appointments.router)
app.include_router(kanban.router)
app.include_router(finance.router)
app.include_router(backup.router)


@app.exception_handler(SQLAlchemyError)
async def database_error(_request, _exc: SQLAlchemyError):
    return JSONResponse(
        status_code=503,
        content={"detail": "Não foi possível acessar o banco. Verifique DATABASE_URL e se o schema já foi aplicado."},
    )
