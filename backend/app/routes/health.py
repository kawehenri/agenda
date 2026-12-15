from fastapi import APIRouter

router = APIRouter(tags=["health"])


@router.get("/health")
def health():
    # Só diz se o processo está de pé. Não abre o banco: acordar a API não pode
    # esperar uma ida até São Paulo.
    return {"status": "ok"}
