from typing import Any

import jwt
from fastapi import HTTPException
from jwt import PyJWKClient

from app.core.config import get_settings

ASYMMETRIC = {"RS256", "RS384", "RS512", "ES256", "ES384", "ES512"}
_jwk_clients: dict[str, PyJWKClient] = {}


def _jwks_client(supabase_url: str) -> PyJWKClient:
    base = supabase_url.rstrip("/")
    client = _jwk_clients.get(base)
    if client is None:
        client = PyJWKClient(f"{base}/auth/v1/.well-known/jwks.json", cache_keys=True)
        _jwk_clients[base] = client
    return client


def decode_access_token(token: str) -> dict[str, Any]:
    """Valida o JWT do Supabase Auth (JWKS assimétrico ou HS256 com JWT_SECRET)."""
    settings = get_settings()
    try:
        header = jwt.get_unverified_header(token)
    except jwt.PyJWTError as exc:
        raise HTTPException(status_code=401, detail="Token inválido.") from exc

    alg = str(header.get("alg") or "")
    try:
        if alg in ASYMMETRIC:
            if not settings.supabase_url:
                raise HTTPException(status_code=401, detail="SUPABASE_URL não configurada para validar o token.")
            signing_key = _jwks_client(settings.supabase_url).get_signing_key_from_jwt(token)
            payload = jwt.decode(
                token,
                signing_key.key,
                algorithms=[alg],
                audience="authenticated",
                leeway=10,
                options={"require": ["exp", "sub"]},
            )
        elif alg == "HS256":
            if not settings.jwt_secret:
                raise HTTPException(status_code=401, detail="JWT_SECRET não configurada para validar o token.")
            payload = jwt.decode(
                token,
                settings.jwt_secret,
                algorithms=["HS256"],
                audience="authenticated",
                leeway=10,
                options={"require": ["exp", "sub"]},
            )
        else:
            raise HTTPException(status_code=401, detail="Algoritmo de assinatura do token não suportado.")
    except HTTPException:
        raise
    except jwt.PyJWTError as exc:
        raise HTTPException(status_code=401, detail="Token inválido ou expirado.") from exc

    return payload
