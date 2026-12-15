from collections.abc import Generator
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from fastapi import HTTPException
from sqlalchemy import create_engine, text
from sqlalchemy.engine import Engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.core.config import get_settings

_engine: Engine | None = None
_SessionLocal: sessionmaker[Session] | None = None


class Base(DeclarativeBase):
    pass


def normalize_database_url(url: str) -> str:
    raw = (url or "").strip()
    if not raw:
        return ""
    if raw.startswith("postgres://"):
        raw = "postgresql+psycopg://" + raw[len("postgres://") :]
    elif raw.startswith("postgresql://"):
        raw = "postgresql+psycopg://" + raw[len("postgresql://") :]
    parts = urlsplit(raw)
    query = dict(parse_qsl(parts.query, keep_blank_values=True))
    if "sslmode" not in query:
        query["sslmode"] = "require"
    return urlunsplit((parts.scheme, parts.netloc, parts.path, urlencode(query), parts.fragment))


def get_engine() -> Engine | None:
    global _engine, _SessionLocal
    if _engine is not None:
        return _engine
    url = normalize_database_url(get_settings().database_url)
    if not url:
        return None
    connect_args: dict = {}
    # Pooler do Supabase (porta 6543) não aceita prepared statements.
    # pool_pre_ping faria um SELECT 1 extra em toda requisição, ida Oregon–São Paulo,
    # e no modo transação esse teste nem garante a conexão seguinte.
    if ":6543" in url:
        connect_args["prepare_threshold"] = None
    _engine = create_engine(
        url,
        pool_pre_ping=False,
        pool_size=2,
        max_overflow=3,
        pool_timeout=20,
        pool_recycle=180,
        connect_args=connect_args,
    )
    _SessionLocal = sessionmaker(bind=_engine, autoflush=False, autocommit=False, expire_on_commit=False)
    return _engine


def database_status() -> str:
    engine = get_engine()
    if engine is None:
        return "unconfigured"
    try:
        with engine.connect() as conn:
            conn.execute(text("select 1"))
        return "ok"
    except Exception:
        return "error"


def get_db() -> Generator[Session, None, None]:
    get_engine()
    if _SessionLocal is None:
        raise HTTPException(
            status_code=503,
            detail="Banco não configurado. Defina DATABASE_URL no .env.",
        )
    db = _SessionLocal()
    try:
        yield db
    finally:
        db.close()
