import uuid
from datetime import date, datetime, timezone
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.deps import get_current_user
from app.db import get_db
from app.models.finance import FinancialRecurrence, FinancialTransaction
from app.models.profile import Profile
from app.schemas.common import FINANCE_KINDS, FINANCE_STATUSES, MONTH_RE, FinanceIn, FinancePatch
from app.services.sync import commit_changes, invalidate_finance, materialize_month, month_bounds, on_finance_status, today_local

router = APIRouter(prefix="/finance", tags=["finance"])


def parse_month(month: str) -> tuple[date, date]:
    if not MONTH_RE.match(month):
        raise HTTPException(status_code=422, detail="Mês inválido. Use YYYY-MM.")
    year, mon = int(month[:4]), int(month[5:7])
    if mon < 1 or mon > 12:
        raise HTTPException(status_code=422, detail="Mês inválido. Use YYYY-MM.")
    start = date(year, mon, 1)
    end = date(year + 1, 1, 1) if mon == 12 else date(year, mon + 1, 1)
    return start, end


def money(value: Decimal) -> float:
    return float(Decimal(value).quantize(Decimal("0.01")))


def to_out(row: FinancialTransaction) -> dict:
    return {
        "id": str(row.id),
        "kind": row.kind,
        "description": row.description,
        "amount": money(row.amount),
        "dueDate": row.due_date.isoformat(),
        "paidDate": row.paid_date.isoformat() if row.paid_date else None,
        "category": row.category,
        "status": row.status,
        "appointmentId": str(row.appointment_id) if row.appointment_id else None,
        "recurrenceId": str(row.recurrence_id) if row.recurrence_id else None,
        "createdAt": row.created_at.isoformat() if row.created_at else None,
        "updatedAt": row.updated_at.isoformat() if row.updated_at else None,
    }


def in_month(db: Session, user_id: uuid.UUID, month: str) -> tuple[list[FinancialTransaction], bool]:
    start, end = parse_month(month)
    changed = materialize_month(db, user_id, start, end)
    rows = list(
        db.scalars(
            select(FinancialTransaction)
            .where(
                FinancialTransaction.user_id == user_id,
                FinancialTransaction.due_date >= start,
                FinancialTransaction.due_date < end,
            )
            .order_by(FinancialTransaction.due_date, FinancialTransaction.created_at)
        ).all()
    )
    return rows, changed


def summarize(rows: list[FinancialTransaction], month: str) -> dict:
    receber = Decimal("0")
    pagar = Decimal("0")
    receitas = Decimal("0")
    despesas = Decimal("0")
    receitas_ok = Decimal("0")
    despesas_ok = Decimal("0")
    for row in rows:
        amount = Decimal(row.amount)
        if row.kind == "receita":
            receitas += amount
            if row.status == "pendente":
                receber += amount
            else:
                receitas_ok += amount
        else:
            despesas += amount
            if row.status == "pendente":
                pagar += amount
            else:
                despesas_ok += amount
    return {
        "month": month,
        "totalReceber": money(receber),
        "totalPagar": money(pagar),
        "saldoPrevisto": money(receitas - despesas),
        "saldoRealizado": money(receitas_ok - despesas_ok),
    }


@router.get("/summary")
def summary(month: str = Query(...), user: Profile = Depends(get_current_user), db: Session = Depends(get_db)):
    rows, changed = in_month(db, user.id, month)
    commit_changes(db, changed)
    return summarize(rows, month)


@router.get("/transactions")
def list_transactions(
    month: str | None = Query(None),
    user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if month:
        rows, changed = in_month(db, user.id, month)
        commit_changes(db, changed)
        return [to_out(row) for row in rows]
    start, end = month_bounds(today_local())
    changed = materialize_month(db, user.id, start, end)
    commit_changes(db, changed)
    rows = db.scalars(
        select(FinancialTransaction)
        .where(FinancialTransaction.user_id == user.id)
        .order_by(FinancialTransaction.due_date, FinancialTransaction.created_at)
    ).all()
    return [to_out(row) for row in rows]


@router.post("/transactions", status_code=201)
def create_transaction(body: FinanceIn, user: Profile = Depends(get_current_user), db: Session = Depends(get_db)):
    invalidate_finance(user.id)
    now = datetime.now(timezone.utc)
    paid = date.fromisoformat(body.paid_date) if body.paid_date else None
    if body.status == "quitado" and paid is None:
        paid = today_local()
    if body.status == "pendente":
        paid = None
    row = FinancialTransaction(
        id=uuid.uuid4(),
        user_id=user.id,
        kind=body.kind,
        description=body.description,
        amount=body.amount,
        due_date=date.fromisoformat(body.due_date),
        paid_date=paid,
        category=body.category or "Outro",
        status=body.status,
        created_at=now,
        updated_at=now,
    )
    if body.repeat != "none" or body.repeat_monthly:
        due = date.fromisoformat(body.due_date)
        interval = body.repeat if body.repeat != "none" else "monthly"
        rule = FinancialRecurrence(
            id=uuid.uuid4(),
            user_id=user.id,
            kind=body.kind,
            description=body.description,
            amount=body.amount,
            category=body.category or "Outro",
            day_of_month=due.day,
            interval=interval,
            anchor_date=due,
            active=True,
            created_at=now,
            updated_at=now,
        )
        db.add(rule)
        db.flush()
        row.recurrence_id = rule.id
    db.add(row)
    db.commit()
    db.refresh(row)
    return to_out(row)


@router.patch("/transactions/{tx_id}")
def update_transaction(
    tx_id: uuid.UUID,
    body: FinancePatch,
    user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    row = db.get(FinancialTransaction, tx_id)
    if row is None or row.user_id != user.id:
        raise HTTPException(status_code=404, detail="Lançamento não encontrado.")
    invalidate_finance(user.id)
    if body.kind is not None:
        if body.kind not in FINANCE_KINDS:
            raise HTTPException(status_code=422, detail="Tipo inválido.")
        row.kind = body.kind
    if body.description is not None:
        text = body.description.strip()
        if not text:
            raise HTTPException(status_code=422, detail="Descrição obrigatória.")
        row.description = text[:200]
    if body.amount is not None:
        row.amount = body.amount
    if body.due_date is not None:
        row.due_date = date.fromisoformat(body.due_date)
    if body.category is not None:
        row.category = body.category.strip() or "Outro"
    if body.clear_paid_date:
        row.paid_date = None
    elif body.paid_date is not None:
        row.paid_date = date.fromisoformat(body.paid_date) if body.paid_date else None
    if body.status is not None:
        if body.status not in FINANCE_STATUSES:
            raise HTTPException(status_code=422, detail="Status inválido.")
        row.status = body.status
        if body.status == "quitado" and row.paid_date is None:
            row.paid_date = today_local()
        if body.status == "pendente":
            row.paid_date = None
        on_finance_status(db, row)
    row.updated_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(row)
    return to_out(row)


@router.post("/transactions/{tx_id}/settle")
def settle_transaction(tx_id: uuid.UUID, user: Profile = Depends(get_current_user), db: Session = Depends(get_db)):
    row = db.get(FinancialTransaction, tx_id)
    if row is None or row.user_id != user.id:
        raise HTTPException(status_code=404, detail="Lançamento não encontrado.")
    invalidate_finance(user.id)
    if row.status == "quitado":
        row.status = "pendente"
        row.paid_date = None
    else:
        row.status = "quitado"
        row.paid_date = today_local()
    row.updated_at = datetime.now(timezone.utc)
    on_finance_status(db, row)
    db.commit()
    db.refresh(row)
    return to_out(row)


@router.delete("/transactions/{tx_id}", status_code=204)
def delete_transaction(tx_id: uuid.UUID, user: Profile = Depends(get_current_user), db: Session = Depends(get_db)):
    row = db.get(FinancialTransaction, tx_id)
    if row is None or row.user_id != user.id:
        raise HTTPException(status_code=404, detail="Lançamento não encontrado.")
    invalidate_finance(user.id)
    db.delete(row)
    db.commit()


@router.post("/recurrences/{recurrence_id}/stop")
def stop_recurrence(
    recurrence_id: uuid.UUID,
    user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rule = db.get(FinancialRecurrence, recurrence_id)
    if rule is None or rule.user_id != user.id:
        raise HTTPException(status_code=404, detail="Repetição não encontrada.")
    invalidate_finance(user.id)
    rule.active = False
    rule.updated_at = datetime.now(timezone.utc)
    db.commit()
    return {"id": str(rule.id), "active": False}
