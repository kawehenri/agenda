# Agenda

Agenda pessoal com autenticação, compromissos, kanban e contas a pagar/receber. O visual continua o mesmo (HTML, CSS e JavaScript). Os dados passam pela API FastAPI e ficam no PostgreSQL do Supabase, isolados por usuário.

## Subir localmente

1. Copie `.env.example` para `.env` e preencha as chaves quando o projeto Supabase existir. Sem `DATABASE_URL`, a API sobe mesmo assim e `GET /health` responde `database: unconfigured`.
2. Backend (na pasta `backend`):

```bash
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

3. Frontend, na raiz do repositório:

```bash
npx --yes serve . -l 5500
```

Abra `http://127.0.0.1:5500`. Em `localhost` e `127.0.0.1` o frontend chama a API em `http://127.0.0.1:8000`.

Antes da Etapa 2, a tela de login aparece com um aviso para preencher `SUPABASE_URL` e `SUPABASE_ANON_KEY` em `js/config.js`.

## O que ficou pronto

- Login, cadastro, logout, recuperação e troca de senha (Supabase Auth).
- Agenda: Hoje, calendário mensal, lista e busca.
- Kanban: A Fazer, Em Andamento, Concluído. Arraste no desktop; no celular, use os botões de coluna. Prazo opcional cria um compromisso na agenda.
- Financeiro: totais a receber e a pagar, saldo previsto e realizado, filtro por mês e baixa em um clique.
- Backup JSON (exportar/importar) e convite para trazer a chave antiga `agenda_data_v1` no primeiro acesso.

## Banco

Rode `supabase/schema.sql` no SQL Editor do Supabase. A API valida o JWT (JWKS assimétrico ou `JWT_SECRET` HS256) e grava só os dados daquele `user_id`. As políticas de RLS protegem o acesso direto com a chave anônima.

## Deploy (Render, plano Free)

- Web Service, raiz `backend`, build `pip install -r requirements.txt`, start `uvicorn app.main:app --host 0.0.0.0 --port $PORT`.
- Static Site com a raiz do repositório. Depois, troque a URL de produção em `js/config.js` e `FRONTEND_URL` no ambiente da API.
