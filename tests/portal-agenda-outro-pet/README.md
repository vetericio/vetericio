# Agendar outro pet no Portal do Tutor

O teste monta o componente real do Portal do Tutor com uma clínica, tutora, pets
e agenda fictícios. O navegador bloqueia toda requisição externa. Não usar
conta, API ou checkout de produção neste teste.

Com as dependências do projeto e Python Playwright instalados:

```sh
npx vite --config tests/portal-agenda-outro-pet/config.mjs
# Em outro terminal; opcional se o Chromium já estiver instalado pelo Playwright:
ORICSE_CHROMIUM=/caminho/do/chromium python3 tests/portal-agenda-outro-pet/fluxo.py
```
