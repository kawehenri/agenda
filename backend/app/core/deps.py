import uuid
from datetime import datetime, timezone

from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.core.security import decode_access_token
from app.db import get_db
from app.models.profile import Profile

bearer = HTTPBearer(auto_error=False)
_known_users: set[uuid.UUID] = set()


def require_token(creds: HTTPAuthorizationCredentials | None = Depends(bearer)) -> dict:
    if creds is None or not creds.credentials:
        raise HTTPException(status_code=401, detail="Autenticação necessária.")
    return decode_access_token(creds.credentials)


def get_current_user(
    payload: dict = Depends(require_token),
    db: Session = Depends(get_db),
) -> Profile:
    try:
        user_id = uuid.UUID(str(payload["sub"]))
    except (ValueError, TypeError) as exc:
        raise HTTPException(status_code=401, detail="Token sem usuário válido.") from exc

    email = payload.get("email")
    email_str = email if isinstance(email, str) else None
    if user_id in _known_users:
        return Profile(id=user_id, email=email_str)
    profile = db.get(Profile, user_id)
    if profile is None:
        profile = Profile(id=user_id, email=email_str, created_at=datetime.now(timezone.utc))
        db.add(profile)
        db.commit()
        db.refresh(profile)
    elif email_str and profile.email != email_str:
        profile.email = email_str
        db.commit()
    _known_users.add(user_id)
    return profile
