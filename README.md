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

- Login e cadastro por e-mail e senha ou Google (Supabase Auth). Logout, recuperação e troca de senha continuam iguais.
- Agenda: Hoje, calendário mensal, lista e busca.
- Kanban: A Fazer, Em Andamento, Concluído. Arraste no desktop; no celular, use os botões de coluna. Prazo opcional cria um compromisso na agenda.
- Financeiro: totais a receber e a pagar, saldo previsto e realizado, filtro por mês e baixa em um clique.
- Backup JSON (exportar/importar) e convite para trazer a chave antiga `agenda_data_v1` no primeiro acesso.

## Google

O botão inicia o fluxo Authorization Code com PKCE do Supabase Auth. O Supabase valida o token do Google (assinatura, emissor, audiência e validade) e devolve o mesmo JWT do login por senha. A API continua aceitando só esse JWT. Nome, e-mail e foto ficam no usuário do Supabase; a tela segue mostrando o e-mail.

A identidade estável é o `sub` do Google, guardado em `auth.identities`. O mesmo `sub` reencontra a conta.

A vinculação manual fica ligada. Se o e-mail já existir, o login com Google falha e a pessoa entra com a senha para vincular em Contas. Assim a conta, os dados e o perfil permanecem os mesmos.

Quem entrou só pelo Google define uma senha no botão Senha, já logado, ou pelo link de Esqueci a senha.

O Client Secret fica apenas no painel do Supabase. Nada de segredo no repositório, no `.env` ou no frontend.

### Supabase

1. Authentication → URL Configuration.
2. Site URL: `https://agenda-qvp3.onrender.com`.
3. Redirect URLs: `https://agenda-qvp3.onrender.com/**`.
4. Authentication → Providers → Google: ative e cole Client ID e Client Secret.
5. Ative a vinculação manual (Manual linking). Com ela ligada, um e-mail igual não junta as contas: a pessoa entra com a senha e vincula em Contas.
6. O callback do Google é `https://kzabhotitaylxenrgvar.supabase.co/auth/v1/callback`.

Os registros de tentativa, sucesso e falha ficam nos logs de Authentication do Supabase.

### Google Cloud

1. Crie um projeto e a tela de consentimento OAuth.
2. Credenciais → Criar credenciais → ID do cliente OAuth → Aplicativo da Web.
3. Origens JavaScript autorizadas: `https://agenda-qvp3.onrender.com`.
4. URIs de redirecionamento autorizados: `https://kzabhotitaylxenrgvar.supabase.co/auth/v1/callback`.
5. Copie o Client ID e o Client Secret para o provedor Google do Supabase.
6. Na página de branding, a página inicial é `https://agenda-qvp3.onrender.com` e a política de privacidade é `https://agenda-qvp3.onrender.com/privacidade.html`.

## Banco

Rode `supabase/schema.sql` no SQL Editor do Supabase. A API valida o JWT (assinatura, emissor, audiência, expiração e `sub`, via JWKS assimétrico ou `JWT_SECRET` HS256) e grava só os dados daquele `user_id`. As políticas de RLS protegem o acesso direto com a chave anônima.

## Deploy (Render, plano Free)

- Web Service, raiz `backend`, build `pip install -r requirements.txt`, start `uvicorn app.main:app --host 0.0.0.0 --port $PORT`.
- Static Site com a raiz do repositório. Depois, troque a URL de produção em `js/config.js` e `FRONTEND_URL` no ambiente da API.
