from fastapi import APIRouter

from app.db import database_status

router = APIRouter(tags=["health"])


@router.get("/health")
def health():
    return {"status": "ok", "database": database_status()}
