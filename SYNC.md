# Sincronização e configuração

Este repositório é público e funciona como uma cópia publicável do Viral Hub. Ele não contém chaves, banco, uploads, cookies, caminhos pessoais nem credenciais de demonstração. Cada pessoa configura o próprio ambiente.

> **Regra principal:** nunca envie `.env.local`, `.data/`, uploads, banco SQLite, cookies ou chaves para o Git. O `.gitignore` bloqueia esses itens, mas a responsabilidade final é de quem faz o commit. Como o repositório é público, qualquer segredo commitado pode ser copiado por terceiros antes de ser removido.

---

## Parte 1 — Para quem vai usar o projeto

### 1. Acesse o repositório

O código é público: qualquer pessoa pode ler e clonar. Para enviar commits, peça permissão de escrita ao mantenedor.

### 2. Clone o repositório

```powershell
git clone https://github.com/aleixogerhardt/viral-hub-app.git
Set-Location .\viral-hub-app
```

### 3. Instale os requisitos

- **Node.js 22** (recomendado: LTS atual)
- **npm 10+**
- **Git**
- Windows 10/11 com PowerShell, Linux ou macOS

No Windows, se o PowerShell bloquear o `npm`:

```powershell
Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass
```

### 4. Instale as dependências

```powershell
npm install
```

### 5. Crie seu arquivo de ambiente

```powershell
Copy-Item .env.example .env.local
```

Abra `.env.local` e preencha apenas o que for usar. Nunca comite esse arquivo.

### 6. Gere a chave de criptografia

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

Cole o resultado em `APP_ENCRYPTION_KEY` no `.env.local`. Essa chave protege os tokens da Meta no banco local. Guarde-a: se perder, será necessário reconectar as contas.

### 7. Configure a Meta (para publicação real)

No `.env.local`:

```text
APP_URL=http://localhost:3000
META_APP_ID=seu_app_id
META_APP_SECRET=seu_app_secret
META_API_VERSION=v23.0
```

- Crie o app em <https://developers.facebook.com/apps>.
- Cadastre a URL de callback exatamente igual à usada pelo app. Por padrão:

```text
http://localhost:3000/api/meta/oauth/callback
```

- Para publicar de verdade, a Meta precisa baixar o vídeo por HTTPS. Configure `PUBLIC_MEDIA_BASE_URL` com uma URL HTTPS acessível pela internet ou use o Supabase Storage opcional.
- O `META_APP_SECRET` fica somente no servidor. Não exponha em prints, issues, chats ou commits.

Consulte o `README.md` para o passo a passo completo do app Meta, permissões e Supabase.

### 8. Inicie o banco

```powershell
npm run db:migrate
```

### 9. Suba a aplicação

```powershell
npm run dev
```

Abra <http://localhost:3000/register> e crie sua conta.

### 10. Suba o worker

Em outro terminal, na mesma pasta:

```powershell
npm run worker
```

O worker processa publicações, sincroniza métricas, renova tokens e gera filas automáticas. Sem ele, o topo da aplicação mostra **Automação pausada**.

### 11. Modo demonstração (opcional)

O modo demo serve apenas para conhecer a interface. Ele não publica nada no Instagram.

Defina no `.env.local`:

```text
DEMO_EMAIL=seu-email-demo@exemplo.com
DEMO_PASSWORD=uma-senha-forte
```

Depois rode:

```powershell
npm run seed:demo
```

Para remover os dados demo:

```powershell
npm run reset:demo
```

Nunca use os dados demo como se fossem métricas reais. A interface identifica esses dados com o selo DEMO.

---

## Parte 2 — Atualizar a versão publicada

Essa parte é para quem mantém o projeto.

### Como funciona

O projeto em uso fica em uma pasta separada, por exemplo:

```text
C:\caminho\Projeto Padrão
```

A cópia publicada fica em:

```text
C:\caminho\viral-hub-app
```

O script `sync-public.ps1` copia o código da pasta em uso para a cópia publicada, mas **não copia**:

- `.env`, `.env.local` e qualquer `.env.*`
- `.data/` (banco, uploads, miniaturas e chaves locais)
- `node_modules/`, `.next/`, `.git/`, `.vercel/`, `coverage/`
- logs, caches e arquivos de depuração
- `README.md`, `.env.example`, `.gitignore`
- `scripts/seed-demo.ts` e `scripts/reset-demo.ts`
- `sync-public.ps1` e este `SYNC.md`

Esses arquivos protegidos continuam com a versão sanitizada que já está no repositório.

### 1. Faça as alterações na pasta em uso

Altere o projeto normalmente. Se a pasta de origem tiver outro nome ou estiver em outro lugar, use `-Source` no passo 2.

### 2. Rode a sincronização

Dentro da pasta publicada:

```powershell
Set-Location "C:\caminho\viral-hub-app"
powershell -NoProfile -ExecutionPolicy Bypass -File .\sync-public.ps1
```

Se a pasta de origem não for encontrada automaticamente:

```powershell
.\sync-public.ps1 -Source "C:\caminho\Projeto Padrão"
```

O script:

1. copia somente o código;
2. lê os valores sensíveis do `.env.local` da origem, mas **nunca os exibe**;
3. procura esses valores e padrões de tokens na cópia publicada;
4. interrompe se encontrar algo, mostrando apenas o nome da variável e o arquivo;
5. confirma que nenhum `.env` real está rastreado pelo Git;
6. mostra o `git status` e um resumo das alterações.

### 3. Revise antes de enviar

```powershell
git status
git diff
```

Confira se as mudanças fazem sentido e se nenhum arquivo proibido apareceu.

### 4. Commit e push

Opção automática:

```powershell
.\sync-public.ps1 -Commit -Push -Message "Atualização"
```

Ou manualmente:

```powershell
git add -A
git commit -m "Atualização"
git push
```

### 5. Confirme o resultado

```powershell
git log --oneline -3
git status
```

Quando não houver nada novo, o script mostra:

```text
[OK] Nada para sincronizar. A copia publicada ja esta igual a origem.
```

### Observação sobre arquivos removidos

O script copia e atualiza arquivos, mas não apaga automaticamente arquivos que foram removidos da pasta de origem. Se você excluir uma rota ou componente no projeto em uso, remova o equivalente na cópia publicada antes do commit:

```powershell
git rm -r "caminho/do/arquivo-ou-pasta"
```

Depois rode a sincronização e confira o `git status`.

---

## Parte 3 — Colaboradores e segurança

### Adicionar alguém com permissão de escrita

1. Abra o repositório no GitHub.
2. Vá em **Settings → Collaborators and teams → Add people**.
3. Informe o usuário do GitHub.
4. Escolha **Write**. A leitura já é pública; não é necessário adicionar alguém só para ler o código.
5. Envie o convite.

### Remover alguém

1. Abra **Settings → Collaborators and teams**.
2. Localize a pessoa e remova o acesso.

### Regras de segurança

- Cada pessoa usa o próprio `.env.local` e as próprias credenciais.
- Não compartilhe `META_APP_SECRET`, `APP_ENCRYPTION_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `OPENAI_API_KEY`, `CRON_SECRET` ou cookies.
- Não cole chaves em issues, pull requests, prints, mensagens ou nomes de arquivo.
- Se uma chave vazar, revogue e gere outra imediatamente no provedor correspondente. Remover o arquivo em um commit novo não apaga o histórico.
- Para segredos que já entraram no histórico, use `git filter-repo` ou BFG e faça force push; em caso de dúvida, recrie o repositório sem o histórico comprometido.
- O modo DEMO nunca deve ser usado para simular métricas reais em produção.
- O repositório público expõe o código e o histórico de commits, mas não deve expor dados de contas, métricas, banco ou arquivos enviados.

---

## Comandos úteis

```powershell
# Ver o estado do repositório
git status

# Ver o histórico
git log --oneline -5

# Atualizar a cópia local com o remoto
git pull

# Rodar testes
npm test

# Verificar tipos
npx tsc --noEmit

# Gerar build de produção
npm run build
```

---

## Problemas comuns

### `sync-public.ps1` não roda

Use:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\sync-public.ps1
```

### O script não encontra a pasta de origem

Passe o caminho explicitamente:

```powershell
.\sync-public.ps1 -Source "C:\caminho\Projeto Padrão"
```

### O script encontrou um possível segredo

Ele mostra apenas o nome da variável e o arquivo, nunca o valor. Remova o segredo do arquivo indicado e rode novamente. Se o valor veio de um arquivo que deveria estar protegido, confirme que ele está na lista de exclusão do script.

### O `git status` mostra `.env.local` ou `.data`

Não faça commit. Confirme que o `.gitignore` está intacto e remova o arquivo do índice se ele já tiver sido adicionado:

```powershell
git rm --cached .env.local
git rm -r --cached .data
```

### A aplicação abre em modo demo sem eu ter configurado

O modo demo aparece quando a configuração da Meta ainda está incompleta. Finalize o `.env.local`, reinicie o servidor e reconecte a conta. Dados demo não são métricas reais.
