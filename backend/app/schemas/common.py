import re
import uuid
from datetime import date, datetime, timezone
from decimal import Decimal

from pydantic import BaseModel, ConfigDict, Field, field_validator

DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
TIME_RE = re.compile(r"^\d{2}:\d{2}$")
MONTH_RE = re.compile(r"^\d{4}-\d{2}$")

CATEGORIES = ["Pessoal", "Trabalho", "Estudos", "Treino", "Compromisso", "Outro"]
STATUSES = ["pendente", "em_andamento", "em_atraso", "concluida", "cancelada"]
KANBAN_COLUMNS = ["a_fazer", "em_andamento", "concluido"]
FINANCE_KINDS = ["receita", "despesa"]
FINANCE_STATUSES = ["pendente", "quitado"]


def _parse_date(value: str) -> date:
    if not DATE_RE.match(value):
        raise ValueError("Data inválida.")
    try:
        return date.fromisoformat(value)
    except ValueError as exc:
        raise ValueError("Data inválida.") from exc


def _parse_time(value: str | None) -> str | None:
    if value is None or value == "":
        return None
    if not TIME_RE.match(value):
        raise ValueError("Horário inválido.")
    hh, mm = value.split(":")
    if int(hh) > 23 or int(mm) > 59:
        raise ValueError("Horário inválido.")
    return value


class AppointmentFinanceIn(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    kind: str
    amount: Decimal = Field(gt=0)
    category: str = "Outro"
    status: str = "pendente"

    @field_validator("kind")
    @classmethod
    def clean_kind(cls, value: str) -> str:
        if value not in FINANCE_KINDS:
            raise ValueError("Tipo inválido.")
        return value

    @field_validator("status")
    @classmethod
    def clean_status(cls, value: str) -> str:
        if value not in FINANCE_STATUSES:
            raise ValueError("Status inválido.")
        return value

    @field_validator("category")
    @classmethod
    def clean_category(cls, value: str) -> str:
        text = (value or "Outro").strip() or "Outro"
        return text[:40]


class AppointmentIn(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    title: str = Field(min_length=1, max_length=120)
    date: str
    start_time: str | None = Field(default=None, alias="startTime")
    end_time: str | None = Field(default=None, alias="endTime")
    description: str = ""
    category: str = "Pessoal"
    status: str = "pendente"
    finance: AppointmentFinanceIn | None = None
    clear_finance: bool = Field(default=False, alias="clearFinance")

    @field_validator("title")
    @classmethod
    def clean_title(cls, value: str) -> str:
        text = value.strip()
        if not text:
            raise ValueError("Título obrigatório.")
        return text

    @field_validator("description")
    @classmethod
    def clean_desc(cls, value: str) -> str:
        return value.strip()[:500]

    @field_validator("category")
    @classmethod
    def clean_category(cls, value: str) -> str:
        text = (value or "Pessoal").strip() or "Pessoal"
        return text if text in CATEGORIES else "Outro"

    @field_validator("status")
    @classmethod
    def clean_status(cls, value: str) -> str:
        if value not in STATUSES:
            raise ValueError("Status inválido.")
        return value

    @field_validator("date")
    @classmethod
    def clean_date(cls, value: str) -> str:
        _parse_date(value)
        return value

    @field_validator("start_time", "end_time")
    @classmethod
    def clean_time(cls, value: str | None) -> str | None:
        return _parse_time(value)

    def normalized(self) -> "AppointmentIn":
        start = self.start_time
        end = self.end_time if start else None
        return self.model_copy(update={"start_time": start, "end_time": end})


class AppointmentPatch(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    title: str | None = None
    date: str | None = None
    start_time: str | None = Field(default=None, alias="startTime")
    end_time: str | None = Field(default=None, alias="endTime")
    description: str | None = None
    category: str | None = None
    status: str | None = None
    finance: AppointmentFinanceIn | None = None
    clear_finance: bool = Field(default=False, alias="clearFinance")


class KanbanIn(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    title: str = Field(min_length=1, max_length=160)
    description: str = ""
    column: str = "a_fazer"
    due_date: str | None = Field(default=None, alias="dueDate")
    position: int | None = None

    @field_validator("title")
    @classmethod
    def clean_title(cls, value: str) -> str:
        text = value.strip()
        if not text:
            raise ValueError("Título obrigatório.")
        return text

    @field_validator("description")
    @classmethod
    def clean_desc(cls, value: str) -> str:
        return value.strip()[:500]

    @field_validator("column")
    @classmethod
    def clean_column(cls, value: str) -> str:
        if value not in KANBAN_COLUMNS:
            raise ValueError("Coluna inválida.")
        return value

    @field_validator("due_date")
    @classmethod
    def clean_due(cls, value: str | None) -> str | None:
        if value is None or value == "":
            return None
        _parse_date(value)
        return value


class KanbanPatch(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    title: str | None = None
    description: str | None = None
    column: str | None = None
    due_date: str | None = Field(default=None, alias="dueDate")
    position: int | None = None
    clear_due_date: bool = Field(default=False, alias="clearDueDate")


class FinanceIn(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    kind: str
    description: str = Field(min_length=1, max_length=200)
    amount: Decimal = Field(gt=0)
    due_date: str = Field(alias="dueDate")
    paid_date: str | None = Field(default=None, alias="paidDate")
    category: str = "Outro"
    status: str = "pendente"
    repeat_monthly: bool = Field(default=False, alias="repeatMonthly")

    @field_validator("kind")
    @classmethod
    def clean_kind(cls, value: str) -> str:
        if value not in FINANCE_KINDS:
            raise ValueError("Tipo inválido.")
        return value

    @field_validator("status")
    @classmethod
    def clean_status(cls, value: str) -> str:
        if value not in FINANCE_STATUSES:
            raise ValueError("Status inválido.")
        return value

    @field_validator("description", "category")
    @classmethod
    def clean_text(cls, value: str) -> str:
        return value.strip()

    @field_validator("due_date")
    @classmethod
    def clean_due(cls, value: str) -> str:
        _parse_date(value)
        return value

    @field_validator("paid_date")
    @classmethod
    def clean_paid(cls, value: str | None) -> str | None:
        if value is None or value == "":
            return None
        _parse_date(value)
        return value


class FinancePatch(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    kind: str | None = None
    description: str | None = None
    amount: Decimal | None = Field(default=None, gt=0)
    due_date: str | None = Field(default=None, alias="dueDate")
    paid_date: str | None = Field(default=None, alias="paidDate")
    category: str | None = None
    status: str | None = None
    clear_paid_date: bool = Field(default=False, alias="clearPaidDate")


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def new_id() -> uuid.UUID:
    return uuid.uuid4()
