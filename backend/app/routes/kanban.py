import uuid
from datetime import date, datetime, timezone

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.deps import get_current_user
from app.db import get_db
from app.models.appointment import Appointment
from app.models.kanban import KanbanCard
from app.models.profile import Profile
from app.schemas.common import KANBAN_COLUMNS, KanbanIn, KanbanPatch, clean_checklist
from app.services.sync import align_finance_to_appointment, touch_overdue

router = APIRouter(prefix="/kanban", tags=["kanban"])

COLUMN_STATUS = {
    "a_fazer": "pendente",
    "em_andamento": "em_andamento",
    "concluido": "concluida",
}


def to_out(row: KanbanCard) -> dict:
    return {
        "id": str(row.id),
        "title": row.title,
        "description": row.description or "",
        "column": row.column_name,
        "position": row.position,
        "dueDate": row.due_date.isoformat() if row.due_date else None,
        "appointmentId": str(row.appointment_id) if row.appointment_id else None,
        "checklist": row.checklist or [],
        "createdAt": row.created_at.isoformat() if row.created_at else None,
        "updatedAt": row.updated_at.isoformat() if row.updated_at else None,
    }


def sync_agenda(db: Session, user_id: uuid.UUID, card: KanbanCard) -> None:
    now = datetime.now(timezone.utc)
    if card.due_date is None:
        if card.appointment_id:
            linked = db.get(Appointment, card.appointment_id)
            if linked is not None and linked.user_id == user_id:
                db.delete(linked)
            card.appointment_id = None
        return

    status = COLUMN_STATUS.get(card.column_name, "pendente")
    linked = db.get(Appointment, card.appointment_id) if card.appointment_id else None
    if linked is None or linked.user_id != user_id:
        linked = Appointment(
            id=uuid.uuid4(),
            user_id=user_id,
            title=card.title[:120],
            date=card.due_date,
            start_time=None,
            end_time=None,
            description=card.description or "",
            category="Compromisso",
            status=status,
            completed=status == "concluida",
            created_at=now,
            updated_at=now,
        )
        db.add(linked)
        db.flush()
        card.appointment_id = linked.id
        align_finance_to_appointment(db, linked, None)
        touch_overdue(linked)
        return

    previous = linked.status
    linked.title = card.title[:120]
    linked.date = card.due_date
    linked.description = card.description or ""
    linked.status = status
    linked.completed = status == "concluida"
    linked.updated_at = now
    align_finance_to_appointment(db, linked, previous)
    touch_overdue(linked)


def place(db: Session, user_id: uuid.UUID, card: KanbanCard, column: str, position: int | None) -> None:
    siblings = list(
        db.scalars(
            select(KanbanCard)
            .where(
                KanbanCard.user_id == user_id,
                KanbanCard.column_name == column,
                KanbanCard.id != card.id,
            )
            .order_by(KanbanCard.position, KanbanCard.created_at)
        ).all()
    )
    index = len(siblings) if position is None else max(0, min(position, len(siblings)))
    siblings.insert(index, card)
    card.column_name = column
    for i, item in enumerate(siblings):
        item.position = i


@router.get("/cards")
def list_cards(user: Profile = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = db.scalars(
        select(KanbanCard)
        .where(KanbanCard.user_id == user.id)
        .order_by(KanbanCard.column_name, KanbanCard.position, KanbanCard.created_at)
    ).all()
    return [to_out(row) for row in rows]


@router.post("/cards", status_code=201)
def create_card(body: KanbanIn, user: Profile = Depends(get_current_user), db: Session = Depends(get_db)):
    now = datetime.now(timezone.utc)
    card = KanbanCard(
        id=uuid.uuid4(),
        user_id=user.id,
        title=body.title,
        description=body.description,
        column_name="a_fazer",
        position=0,
        due_date=date.fromisoformat(body.due_date) if body.due_date else None,
        checklist=clean_checklist(body.checklist),
        created_at=now,
        updated_at=now,
    )
    db.add(card)
    db.flush()
    place(db, user.id, card, body.column, body.position)
    sync_agenda(db, user.id, card)
    db.commit()
    db.refresh(card)
    return to_out(card)


@router.patch("/cards/{card_id}")
def update_card(
    card_id: uuid.UUID,
    body: KanbanPatch,
    user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    card = db.get(KanbanCard, card_id)
    if card is None or card.user_id != user.id:
        raise HTTPException(status_code=404, detail="Card não encontrado.")

    if body.title is not None:
        title = body.title.strip()
        if not title:
            raise HTTPException(status_code=422, detail="Título obrigatório.")
        card.title = title[:160]
    if body.description is not None:
        card.description = body.description.strip()[:500]
    if body.column is not None and body.column not in KANBAN_COLUMNS:
        raise HTTPException(status_code=422, detail="Coluna inválida.")

    column = body.column or card.column_name
    move = body.column is not None or body.position is not None
    if "due_date" in body.model_fields_set or body.clear_due_date:
        card.due_date = date.fromisoformat(body.due_date) if body.due_date else None
    if "checklist" in body.model_fields_set:
        card.checklist = clean_checklist(body.checklist)
    if move:
        place(db, user.id, card, column, body.position)
    card.updated_at = datetime.now(timezone.utc)
    sync_agenda(db, user.id, card)
    db.commit()
    db.refresh(card)
    return to_out(card)


@router.delete("/cards/{card_id}", status_code=204)
def delete_card(card_id: uuid.UUID, user: Profile = Depends(get_current_user), db: Session = Depends(get_db)):
    card = db.get(KanbanCard, card_id)
    if card is None or card.user_id != user.id:
        raise HTTPException(status_code=404, detail="Card não encontrado.")
    card.due_date = None
    sync_agenda(db, user.id, card)
    db.delete(card)
    db.commit()
