"""Liga compromisso, lançamento, atraso e repetição mensal."""

import calendar
import uuid
from datetime import date, datetime, timedelta
from decimal import Decimal
from zoneinfo import ZoneInfo

from sqlalchemy import and_, case, func, or_, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models.appointment import Appointment, AppointmentRecurrence
from app.models.finance import FinancialRecurrence, FinancialTransaction
from app.schemas.common import AppointmentFinanceIn

TZ = ZoneInfo("America/Sao_Paulo")

# A API no Oregon fala com o banco em São Paulo. Cada consulta custa uma ida.
# Estes mapas evitam repetir, no mesmo processo, trabalho que já foi feito hoje.
_appt_gen: dict[uuid.UUID, int] = {}
_appt_ready: dict[uuid.UUID, tuple[int, date]] = {}
_finance_gen: dict[uuid.UUID, int] = {}
_finance_ready: dict[tuple[uuid.UUID, str], int] = {}
_overdue_day: dict[uuid.UUID, date] = {}


def invalidate_appointments(user_id: uuid.UUID) -> None:
    _appt_gen[user_id] = _appt_gen.get(user_id, 0) + 1


def invalidate_finance(user_id: uuid.UUID) -> None:
    _finance_gen[user_id] = _finance_gen.get(user_id, 0) + 1


def commit_changes(db: Session, changed: bool) -> None:
    if changed:
        db.commit()


def today_local() -> date:
    return datetime.now(TZ).date()


def now_utc() -> datetime:
    return datetime.now(TZ).astimezone(ZoneInfo("UTC"))


def money(value: Decimal) -> float:
    return float(Decimal(value).quantize(Decimal("0.01")))


def finance_brief(row: FinancialTransaction) -> dict:
    return {
        "id": str(row.id),
        "kind": row.kind,
        "amount": money(row.amount),
        "category": row.category,
        "status": row.status,
        "dueDate": row.due_date.isoformat(),
        "paidDate": row.paid_date.isoformat() if row.paid_date else None,
        "recurrenceId": str(row.recurrence_id) if row.recurrence_id else None,
    }


def briefs_for(db: Session, user_id: uuid.UUID, appointment_ids: list[uuid.UUID]) -> dict[uuid.UUID, dict]:
    if not appointment_ids:
        return {}
    rows = db.scalars(
        select(FinancialTransaction).where(
            FinancialTransaction.user_id == user_id,
            FinancialTransaction.appointment_id.in_(appointment_ids),
        )
    ).all()
    return {row.appointment_id: finance_brief(row) for row in rows if row.appointment_id}


def linked_tx(db: Session, user_id: uuid.UUID, appointment_id: uuid.UUID) -> FinancialTransaction | None:
    return db.scalar(
        select(FinancialTransaction).where(
            FinancialTransaction.user_id == user_id,
            FinancialTransaction.appointment_id == appointment_id,
        )
    )


def touch_overdue(appointment: Appointment) -> None:
    today = today_local()
    if appointment.status in ("pendente", "em_andamento") and appointment.date < today:
        appointment.status = "em_atraso"
        appointment.completed = False
        appointment.updated_at = now_utc()
    elif appointment.status == "em_atraso" and appointment.date >= today:
        appointment.status = "pendente"
        appointment.updated_at = now_utc()


def refresh_overdue(db: Session, user_id: uuid.UUID) -> bool:
    today = today_local()
    if _overdue_day.get(user_id) == today:
        return False
    now = now_utc()
    late = and_(Appointment.status.in_(("pendente", "em_andamento")), Appointment.date < today)
    reopen = and_(Appointment.status == "em_atraso", Appointment.date >= today)
    result = db.execute(
        update(Appointment)
        .where(Appointment.user_id == user_id, or_(late, reopen))
        .values(
            status=case((late, "em_atraso"), else_="pendente"),
            completed=case((late, False), else_=Appointment.completed),
            updated_at=now,
        )
    )
    _overdue_day[user_id] = today
    return result.rowcount > 0


def mark_appointment(appointment: Appointment, status: str) -> None:
    appointment.status = status
    appointment.completed = status == "concluida"
    appointment.updated_at = now_utc()


def settle_tx(tx: FinancialTransaction) -> None:
    if tx.status == "quitado":
        return
    tx.status = "quitado"
    tx.paid_date = today_local()
    tx.updated_at = now_utc()


def reopen_tx(tx: FinancialTransaction) -> None:
    if tx.status != "quitado":
        return
    tx.status = "pendente"
    tx.paid_date = None
    tx.updated_at = now_utc()


def align_finance_to_appointment(
    db: Session,
    appointment: Appointment,
    previous_status: str | None,
    tx: FinancialTransaction | None = None,
    *,
    resolved: bool = False,
) -> None:
    if not resolved:
        tx = linked_tx(db, appointment.user_id, appointment.id)
    if tx is None:
        return
    tx.description = appointment.title[:200]
    tx.due_date = appointment.date
    tx.updated_at = now_utc()
    if appointment.status == "concluida":
        settle_tx(tx)
    elif previous_status == "concluida" and appointment.status != "cancelada":
        reopen_tx(tx)


def apply_finance_payload(
    db: Session,
    appointment: Appointment,
    payload: AppointmentFinanceIn | None,
    clear: bool,
) -> FinancialTransaction | None:
    tx = linked_tx(db, appointment.user_id, appointment.id)
    if clear:
        if tx is not None:
            db.delete(tx)
            db.flush()
        return None
    if payload is None:
        return tx
    now = now_utc()
    paid = today_local() if payload.status == "quitado" else None
    category = (payload.category or "Outro").strip()[:40] or "Outro"
    if tx is None:
        tx = FinancialTransaction(
            id=uuid.uuid4(),
            user_id=appointment.user_id,
            kind=payload.kind,
            description=appointment.title[:200],
            amount=payload.amount,
            due_date=appointment.date,
            paid_date=paid,
            category=category,
            status=payload.status,
            appointment_id=appointment.id,
            created_at=now,
            updated_at=now,
        )
        db.add(tx)
        db.flush()
        return tx
    tx.kind = payload.kind
    tx.description = appointment.title[:200]
    tx.amount = payload.amount
    tx.due_date = appointment.date
    tx.category = category
    tx.status = payload.status
    tx.paid_date = paid
    tx.updated_at = now
    db.flush()
    return tx


def on_finance_status(db: Session, tx: FinancialTransaction) -> None:
    if tx.appointment_id is None:
        return
    appointment = db.get(Appointment, tx.appointment_id)
    if appointment is None or appointment.user_id != tx.user_id:
        return
    if tx.status == "quitado":
        if appointment.status != "cancelada":
            mark_appointment(appointment, "concluida")
    elif appointment.status == "concluida":
        mark_appointment(appointment, "pendente")
        touch_overdue(appointment)


def month_bounds(day: date) -> tuple[date, date]:
    start = date(day.year, day.month, 1)
    end = date(day.year + 1, 1, 1) if day.month == 12 else date(day.year, day.month + 1, 1)
    return start, end


def clamped_day(year: int, month: int, day: int) -> date:
    last = calendar.monthrange(year, month)[1]
    return date(year, month, min(day, last))


def materialize_month(db: Session, user_id: uuid.UUID, start: date, end: date) -> bool:
    generation = _finance_gen.get(user_id, 0)
    key = (user_id, start.isoformat())
    if _finance_ready.get(key) == generation:
        return False
    rules = db.scalars(
        select(FinancialRecurrence).where(
            FinancialRecurrence.user_id == user_id,
            FinancialRecurrence.active.is_(True),
        )
    ).all()
    if not rules:
        if _finance_gen.get(user_id, 0) == generation:
            _finance_ready[key] = generation
        return False
    existing = {
        (recurrence_id, due_date)
        for recurrence_id, due_date in db.execute(
            select(FinancialTransaction.recurrence_id, FinancialTransaction.due_date).where(
                FinancialTransaction.user_id == user_id,
                FinancialTransaction.recurrence_id.is_not(None),
                FinancialTransaction.due_date >= start,
                FinancialTransaction.due_date < end,
            )
        ).all()
    }
    now = now_utc()
    inserted = False
    for rule in rules:
        for due in dues_in_month(rule, start, end):
            if (rule.id, due) in existing:
                continue
            tx = FinancialTransaction(
                id=uuid.uuid4(),
                user_id=user_id,
                kind=rule.kind,
                description=rule.description,
                amount=rule.amount,
                due_date=due,
                paid_date=None,
                category=rule.category,
                status="pendente",
                recurrence_id=rule.id,
                created_at=now,
                updated_at=now,
            )
            try:
                with db.begin_nested():
                    db.add(tx)
                    db.flush()
                inserted = True
                existing.add((rule.id, due))
            except IntegrityError:
                continue
    if _finance_gen.get(user_id, 0) == generation:
        _finance_ready[key] = generation
    return inserted


def dues_in_month(rule: FinancialRecurrence, start: date, end: date) -> list[date]:
    interval = rule.interval or "monthly"
    if interval == "monthly" or rule.anchor_date is None:
        due = clamped_day(start.year, start.month, rule.day_of_month)
        return [due] if start <= due < end else []
    step = 7 if interval == "weekly" else 14
    found: list[date] = []
    day = start
    while day < end:
        if day >= rule.anchor_date and (day - rule.anchor_date).days % step == 0:
            found.append(day)
        day += timedelta(days=1)
    return found


def blank_checklist(items: list | None) -> list[dict]:
    fresh: list[dict] = []
    for item in items or []:
        text = str(item.get("text") or "").strip()
        if not text:
            continue
        fresh.append({"id": str(uuid.uuid4()), "text": text[:120], "done": False})
    return fresh


def advance(day: date, interval: str) -> date:
    if interval == "weekly":
        return day + timedelta(days=7)
    if interval == "biweekly":
        return day + timedelta(days=14)
    month = day.month + 1
    year = day.year + (1 if month == 13 else 0)
    month = 1 if month == 13 else month
    return clamped_day(year, month, day.day)


def materialize_appointments(db: Session, user_id: uuid.UUID, until: date) -> bool:
    generation = _appt_gen.get(user_id, 0)
    ready = _appt_ready.get(user_id)
    if ready is not None and ready[0] == generation and ready[1] >= until:
        return False
    rules = db.scalars(
        select(AppointmentRecurrence).where(
            AppointmentRecurrence.user_id == user_id,
            AppointmentRecurrence.active.is_(True),
        )
    ).all()
    if not rules:
        if _appt_gen.get(user_id, 0) == generation:
            _appt_ready[user_id] = (generation, until)
        return False
    latest = {
        recurrence_id: covered
        for recurrence_id, covered in db.execute(
            select(Appointment.recurrence_id, func.max(Appointment.date)).where(
                Appointment.user_id == user_id,
                Appointment.recurrence_id.is_not(None),
            )
            .group_by(Appointment.recurrence_id)
        ).all()
        if recurrence_id is not None and covered is not None
    }
    today = today_local()
    now = now_utc()
    inserted = False
    caught_up = True
    for rule in rules:
        covered = latest.get(rule.id)
        if covered is not None and covered >= until:
            continue
        day = rule.anchor_date if covered is None else advance(covered, rule.interval)
        guard = 0
        while day <= until and guard < 400:
            guard += 1
            status = "em_atraso" if day < today else "pendente"
            row = Appointment(
                id=uuid.uuid4(),
                user_id=user_id,
                title=rule.title[:120],
                date=day,
                start_time=rule.start_time,
                end_time=rule.end_time,
                description=rule.description or "",
                category=rule.category or "Pessoal",
                status=status,
                completed=False,
                checklist=blank_checklist(rule.checklist),
                recurrence_id=rule.id,
                created_at=now,
                updated_at=now,
            )
            try:
                with db.begin_nested():
                    db.add(row)
                    db.flush()
                inserted = True
            except IntegrityError:
                pass
            day = advance(day, rule.interval)
        if day <= until:
            caught_up = False
    if caught_up and _appt_gen.get(user_id, 0) == generation:
        _appt_ready[user_id] = (generation, until)
    return inserted


def attach_appointment_rule(db: Session, row: Appointment, interval: str) -> None:
    if interval not in ("weekly", "biweekly", "monthly") or row.recurrence_id is not None:
        return
    now = now_utc()
    rule = AppointmentRecurrence(
        id=uuid.uuid4(),
        user_id=row.user_id,
        title=row.title,
        start_time=row.start_time,
        end_time=row.end_time,
        description=row.description or "",
        category=row.category,
        interval=interval,
        anchor_date=row.date,
        checklist=blank_checklist(row.checklist),
        active=True,
        created_at=now,
        updated_at=now,
    )
    db.add(rule)
    db.flush()
    row.recurrence_id = rule.id
    invalidate_appointments(row.user_id)


def stop_appointment_rule(db: Session, row: Appointment) -> None:
    if row.recurrence_id is None:
        return
    rule = db.get(AppointmentRecurrence, row.recurrence_id)
    if rule is not None and rule.user_id == row.user_id:
        rule.active = False
        rule.updated_at = now_utc()
