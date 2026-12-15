import uuid
from datetime import date, datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import ValidationError
from sqlalchemy import and_, select
from sqlalchemy.orm import Session

from app.core.deps import get_current_user
from app.db import get_db
from app.models.appointment import Appointment, AppointmentRecurrence
from app.models.finance import FinancialTransaction
from app.models.profile import Profile
from app.schemas.common import CATEGORIES, STATUSES, AppointmentIn, AppointmentPatch, clean_checklist
from app.services.sync import (
    align_finance_to_appointment,
    apply_finance_payload,
    attach_appointment_rule,
    briefs_for,
    commit_changes,
    finance_brief,
    materialize_appointments,
    refresh_overdue,
    stop_appointment_rule,
    today_local,
    touch_overdue,
)

router = APIRouter(prefix="/appointments", tags=["appointments"])


def to_out(row: Appointment, finance: dict | None = None) -> dict:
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
        "checklist": row.checklist or [],
        "recurrenceId": str(row.recurrence_id) if row.recurrence_id else None,
        "finance": finance,
        "createdAt": row.created_at.isoformat() if row.created_at else None,
        "updatedAt": row.updated_at.isoformat() if row.updated_at else None,
    }


def with_finance(db: Session, user_id: uuid.UUID, rows: list[Appointment]) -> list[dict]:
    linked = briefs_for(db, user_id, [row.id for row in rows])
    return [to_out(row, linked.get(row.id)) for row in rows]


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


def finish_save(db: Session, _user_id: uuid.UUID, row: Appointment, previous: str | None, body: AppointmentIn | AppointmentPatch) -> dict | None:
    if body.finance is not None and body.finance.status == "quitado" and row.status != "cancelada":
        row.status = "concluida"
        row.completed = True
    tx = apply_finance_payload(db, row, body.finance, body.clear_finance)
    align_finance_to_appointment(db, row, previous, tx, resolved=True)
    touch_overdue(row)
    return finance_brief(tx) if tx is not None else None


def get_owned(db: Session, user_id: uuid.UUID, event_id: uuid.UUID) -> Appointment:
    row = db.get(Appointment, event_id)
    if row is None or row.user_id != user_id:
        raise HTTPException(status_code=404, detail="Compromisso não encontrado.")
    return row


@router.get("")
def list_appointments(
    until: str | None = Query(None),
    user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    horizon = today_local() + timedelta(days=183)
    if until:
        try:
            horizon = max(horizon, date.fromisoformat(until))
        except ValueError as exc:
            raise HTTPException(status_code=422, detail="Data inválida.") from exc
    changed = materialize_appointments(db, user.id, horizon)
    changed = refresh_overdue(db, user.id) or changed
    commit_changes(db, changed)
    pairs = db.execute(
        select(Appointment, FinancialTransaction)
        .outerjoin(
            FinancialTransaction,
            and_(
                FinancialTransaction.appointment_id == Appointment.id,
                FinancialTransaction.user_id == user.id,
            ),
        )
        .where(Appointment.user_id == user.id)
        .order_by(Appointment.date, Appointment.start_time)
    ).all()
    return [to_out(row, finance_brief(tx) if tx is not None else None) for row, tx in pairs]


@router.post("", status_code=201)
def create_appointment(body: AppointmentIn, user: Profile = Depends(get_current_user), db: Session = Depends(get_db)):
    row = Appointment(id=uuid.uuid4(), user_id=user.id, title=body.title.strip(), date=date.today())
    apply_fields(row, body)
    row.created_at = datetime.now(timezone.utc)
    db.add(row)
    db.flush()
    row.checklist = clean_checklist(body.checklist)
    if body.repeat != "none":
        attach_appointment_rule(db, row, body.repeat)
    brief = finish_save(db, user.id, row, None, body)
    db.commit()
    return to_out(row, brief)


@router.patch("/{event_id}")
def update_appointment(
    event_id: uuid.UUID,
    body: AppointmentPatch,
    user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    row = get_owned(db, user.id, event_id)
    previous = row.status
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
    if "checklist" in body.model_fields_set:
        row.checklist = clean_checklist(body.checklist)
    if body.repeat in ("weekly", "biweekly", "monthly"):
        attach_appointment_rule(db, row, body.repeat)
    if body.clear_repeat:
        stop_appointment_rule(db, row)
    payload = body if ("finance" in body.model_fields_set or body.clear_finance) else current
    if payload is current:
        current.finance = None
        current.clear_finance = False
    brief = finish_save(db, user.id, row, previous, payload if payload is body else current)
    db.commit()
    return to_out(row, brief)


@router.delete("/{event_id}", status_code=204)
def delete_appointment(event_id: uuid.UUID, user: Profile = Depends(get_current_user), db: Session = Depends(get_db)):
    row = get_owned(db, user.id, event_id)
    db.delete(row)
    db.commit()


@router.post("/recurrences/{recurrence_id}/stop")
def stop_recurrence(
    recurrence_id: uuid.UUID,
    user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rule = db.get(AppointmentRecurrence, recurrence_id)
    if rule is None or rule.user_id != user.id:
        raise HTTPException(status_code=404, detail="Repetição não encontrada.")
    rule.active = False
    rule.updated_at = datetime.now(timezone.utc)
    db.commit()
    return {"id": str(rule.id), "active": False}
