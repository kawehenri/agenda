import uuid
from datetime import date, datetime, timezone

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.deps import get_current_user
from app.db import get_db
from app.models.appointment import Appointment
from app.models.profile import Profile
from app.routes.appointments import to_out
from app.schemas.common import CATEGORIES, STATUSES, AppointmentIn

router = APIRouter(prefix="/backup", tags=["backup"])


class ImportBody(BaseModel):
    events: list[dict] | None = None
    version: int | None = None


def _clean(raw: dict) -> AppointmentIn | None:
    if not isinstance(raw, dict):
        return None
    status = raw.get("status")
    if status not in STATUSES:
        status = "concluida" if raw.get("completed") is True else "pendente"
    try:
        return AppointmentIn(
            title=str(raw.get("title") or ""),
            date=str(raw.get("date") or ""),
            startTime=raw.get("startTime"),
            endTime=raw.get("endTime"),
            description=str(raw.get("description") or ""),
            category=str(raw.get("category") or "Pessoal") if str(raw.get("category") or "") in CATEGORIES else "Outro",
            status=status,
        )
    except Exception:
        return None


@router.get("/export")
def export_backup(user: Profile = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = db.scalars(select(Appointment).where(Appointment.user_id == user.id)).all()
    return {
        "version": 1,
        "exportedAt": datetime.now(timezone.utc).isoformat(),
        "events": [to_out(row) for row in rows],
    }


@router.post("/import")
def import_backup(body: ImportBody, user: Profile = Depends(get_current_user), db: Session = Depends(get_db)):
    incoming = body.events
    if incoming is None:
        raise HTTPException(status_code=422, detail="Arquivo de backup inválido.")

    existing = {
        row.id: row
        for row in db.scalars(select(Appointment).where(Appointment.user_id == user.id)).all()
    }
    added = 0
    updated = 0
    skipped = 0
    now = datetime.now(timezone.utc)

    for item in incoming:
        if not isinstance(item, dict):
            skipped += 1
            continue
        clean = _clean(item)
        if clean is None:
            skipped += 1
            continue
        raw_id = item.get("id")
        try:
            event_id = uuid.UUID(str(raw_id)) if raw_id else uuid.uuid4()
        except ValueError:
            event_id = uuid.uuid4()

        row = existing.get(event_id)
        if row is None:
            row = Appointment(id=event_id, user_id=user.id, title=clean.title, date=date.today(), created_at=now)
            db.add(row)
            existing[event_id] = row
            added += 1
        else:
            updated += 1
        row.title = clean.title
        row.date = date.fromisoformat(clean.normalized().date)
        row.start_time = clean.normalized().start_time
        row.end_time = clean.normalized().end_time
        row.description = clean.description
        row.category = clean.category
        row.status = clean.status
        row.completed = clean.status == "concluida"
        row.updated_at = now

    db.commit()
    return {"added": added, "updated": updated, "skipped": skipped}
