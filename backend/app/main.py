import logging

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy.exc import SQLAlchemyError
from starlette.middleware.base import BaseHTTPMiddleware

from app.core.config import get_settings
from app.routes import appointments, backup, finance, health, kanban

logger = logging.getLogger("agenda")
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

# O ServerErrorMiddleware do Starlette fica por fora dos middlewares adicionados
# com add_middleware. Um 500 sem Access-Control-Allow-Origin vira "failed to fetch"
# no navegador e a tela acusa o backend de estar desligado.
_build_middleware_stack = app.build_middleware_stack


def build_middleware_stack():
    return CORSMiddleware(
        _build_middleware_stack(),
        allow_origins=settings.cors_origins(),
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )


app.build_middleware_stack = build_middleware_stack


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


@app.exception_handler(Exception)
async def unexpected_error(request: Request, exc: Exception):
    logger.exception("Erro interno em %s %s", request.method, request.url.path)
    return JSONResponse(status_code=500, content={"detail": "Erro interno ao processar o pedido."})
