import uuid
from datetime import date, datetime, timezone

from fastapi import APIRouter, Depends, HTTPException
from pydantic import ValidationError
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.deps import get_current_user
from app.db import get_db
from app.models.appointment import Appointment
from app.models.profile import Profile
from app.schemas.common import CATEGORIES, STATUSES, AppointmentIn, AppointmentPatch

router = APIRouter(prefix="/appointments", tags=["appointments"])


def to_out(row: Appointment) -> dict:
    return {
        "id": str(row.id),
        "title": row.title,
        "date": row.date.isoformat(),
        "startTime": row.start_time,
        "endTime": row.end_time,
        "description": row.description or "",
        "category": row.category,
        "status": row.status,
        "completed": row.status == "concluida",
        "createdAt": row.created_at.isoformat() if row.created_at else None,
        "updatedAt": row.updated_at.isoformat() if row.updated_at else None,
    }


def apply_fields(row: Appointment, data: AppointmentIn) -> None:
    clean = data.normalized()
    row.title = clean.title
    row.date = date.fromisoformat(clean.date)
    row.start_time = clean.start_time
    row.end_time = clean.end_time
    row.description = clean.description
    row.category = clean.category
    row.status = clean.status
    row.completed = clean.status == "concluida"
    row.updated_at = datetime.now(timezone.utc)


def get_owned(db: Session, user_id: uuid.UUID, event_id: uuid.UUID) -> Appointment:
    row = db.get(Appointment, event_id)
    if row is None or row.user_id != user_id:
        raise HTTPException(status_code=404, detail="Compromisso não encontrado.")
    return row


@router.get("")
def list_appointments(user: Profile = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = db.scalars(
        select(Appointment).where(Appointment.user_id == user.id).order_by(Appointment.date, Appointment.start_time)
    ).all()
    return [to_out(row) for row in rows]


@router.post("", status_code=201)
def create_appointment(body: AppointmentIn, user: Profile = Depends(get_current_user), db: Session = Depends(get_db)):
    row = Appointment(id=uuid.uuid4(), user_id=user.id, title=body.title.strip(), date=date.today())
    apply_fields(row, body)
    row.created_at = datetime.now(timezone.utc)
    db.add(row)
    db.commit()
    db.refresh(row)
    return to_out(row)


@router.patch("/{event_id}")
def update_appointment(
    event_id: uuid.UUID,
    body: AppointmentPatch,
    user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    row = get_owned(db, user.id, event_id)
    try:
        current = AppointmentIn(
            title=body.title if body.title is not None else row.title,
            date=body.date if body.date is not None else row.date.isoformat(),
            startTime=body.start_time if "start_time" in body.model_fields_set else row.start_time,
            endTime=body.end_time if "end_time" in body.model_fields_set else row.end_time,
            description=body.description if body.description is not None else row.description,
            category=body.category if body.category is not None else row.category,
            status=body.status if body.status is not None else row.status,
        )
    except ValidationError as exc:
        raise HTTPException(status_code=422, detail="Dados do compromisso inválidos.") from exc
    if current.category not in CATEGORIES:
        current.category = "Outro"
    if current.status not in STATUSES:
        raise HTTPException(status_code=422, detail="Status inválido.")
    apply_fields(row, current)
    db.commit()
    db.refresh(row)
    return to_out(row)


@router.delete("/{event_id}", status_code=204)
def delete_appointment(event_id: uuid.UUID, user: Profile = Depends(get_current_user), db: Session = Depends(get_db)):
    row = get_owned(db, user.id, event_id)
    db.delete(row)
    db.commit()
