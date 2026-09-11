# Agenda pessoal

Agenda simples, 100% no navegador (HTML/CSS/JS), sem backend.

## Como abrir

- Abra `index.html` no navegador, **ou**
- Sirva a pasta com qualquer servidor estático, por exemplo:

```bash
npx --yes serve .
```

> Módulos ES (`type="module"`) funcionam melhor via `http://` do que via `file://` em alguns navegadores. Prefira um servidor local simples.

## Dados

Os eventos ficam em `localStorage` na chave `agenda_data_v1`.

Use **Exportar backup** / **Importar backup** no rodapé para não perder dados ao limpar o navegador.

## Funcionalidades

- Visão Hoje (Agora, compromissos, tarefas, próximos dias)
- Calendário mensal
- Lista dos próximos itens
- Busca por título, descrição e categoria
- Backup JSON (merge por id)
