# Reeliza

Central de gerenciamento, agendamento e distribuição de Reels para múltiplas contas profissionais do Instagram. A publicação e as métricas usam a **API oficial da Meta**; a Biblioteca recebe apenas uploads enviados pelo usuário.

A Reeliza foi construída para operar com dados reais: contas conectadas por OAuth, vídeos enviados pelo usuário, publicações confirmadas pela Meta e métricas obtidas pela Graph API. Quando não há dados reais, a interface mostra estados vazios honestos — nunca métricas inventadas. O modo demonstração existe para explorar o produto sem credenciais da Meta e é identificado em toda a interface.

## Aviso de independência

> A Reeliza é um projeto independente e não é afiliada, associada, autorizada, endossada ou patrocinada pela Meta Platforms, Inc., Instagram ou Facebook. Instagram, Facebook, Meta e Reels são marcas de seus respectivos proprietários. O uso deste software não concede qualquer direito sobre essas marcas.

> **Importante:** a publicação e as métricas usam exclusivamente a API oficial da Meta. A Biblioteca recebe apenas uploads enviados pelo usuário. Publicações reais exigem um app Meta aprovado, contas profissionais elegíveis e armazenamento público HTTPS.
>
> **Configuração e atualização:** consulte o [SYNC.md](SYNC.md) para o passo a passo de instalação em outra máquina, sincronização da versão publicada, colaboradores e segurança das chaves.

---

## Índice

- [Aviso de independência](#aviso-de-independência)
- [O que está incluído](#o-que-está-incluído)
- [Modo demonstração](#modo-demonstração)
- [Stack](#stack)
- [Arquitetura](#arquitetura)
- [Requisitos](#requisitos)
- [Instalação no Windows (PowerShell)](#instalação-no-windows-powershell)
- [Configuração](#configuração)
- [Conectando contas reais do Instagram](#conectando-contas-reais-do-instagram)
- [Mídia pública para a Meta](#mídia-pública-para-a-meta)
- [Fila, worker e cron](#fila-worker-e-cron)
- [Fluxo de uso](#fluxo-de-uso)
- [Scripts](#scripts)
- [API](#api)
- [Segurança](#segurança)
- [Conformidade](#conformidade)
- [Testes e verificação](#testes-e-verificação)
- [Banco, mídia e backup](#banco-mídia-e-backup)
- [Deploy em produção](#deploy-em-produção)
- [Solução de problemas](#solução-de-problemas)
- [Limitações conhecidas](#limitações-conhecidas)
- [Estrutura do projeto](#estrutura-do-projeto)
- [Licença](#licença)
- [Documentação oficial](#documentação-oficial)

---

## O que está incluído

### Dashboard

- KPIs de contas, vídeos, publicações, agendamentos, falhas e visualizações.
- Origem dos dados exibida com clareza (`API`, `DEMO` ou `MANUAL`).
- Próximas publicações, publicações recentes, falhas que precisam de atenção e saúde das contas.
- Banner de demonstração quando existem dados DEMO.
- Atalhos para as ações principais.

### Minhas contas

- Conexão de contas via OAuth oficial da Meta.
- Detecção de contas profissionais vinculadas a Páginas do Facebook.
- Status por conta: conectada, precisa de reautorização, com erro ou desconectada.
- Informações de seguidores, mídia, validade do token, último erro e última sincronização.
- Sincronização de perfil e desconexão segura.
- Contas DEMO isoladas: nunca se misturam com contas reais.

### Biblioteca de vídeos

- Upload de MP4, MOV e M4V com limite configurável (padrão: 200 MB).
- Metadados reais extraídos com FFprobe: duração, resolução, codecs e tamanho.
- Geração local de miniatura 1080×1920 com FFmpeg.
- Troca de capa personalizada por imagem JPEG, PNG ou WebP (recortada em 9:16).
- Categorias, busca, filtros, arquivamento e ações em lote.
- Reprodução local e indicação visual de conteúdo DEMO.
- Validação de codec de vídeo aceito pela Meta.
- Conversão automática para 9:16, H.264 + AAC e faststart antes da publicação, quando necessário.
### Publicar vídeos

- Wizard de publicação para uma ou várias contas.
- Seleção de vídeo, contas, legenda, hashtags, data e horário no fuso `America/Sao_Paulo`.
- Pré-visualização em formato de celular.
- Pré-checagem antes de criar: conta desconectada, token expirado, vídeo arquivado, duplicidade, limite diário, intervalo mínimo, legenda longa, vídeo DEMO em conta real e distribuição repetida.
- Criação idempotente: a mesma combinação de conta, vídeo e horário não gera duplicata.
- Publicação imediata de itens vencidos disparada após a criação, mesmo sem worker.

### Calendário

- Visualizações por mês, semana e lista.
- Filtros por conta e status.
- Arrastar e soltar para reagendar.
- Modal de detalhes com ações de reagendar, cancelar e abrir o histórico.
- Datas sempre interpretadas no fuso de São Paulo, independentemente do fuso do servidor.

### Filas automáticas

- Regras por contas, categoria, vídeos por dia, horários, dias da semana e período.
- Pré-visualização antes de gerar.
- Geração idempotente de publicações para os próximos dias.
- Legendas com variáveis `{{conta}}` e `{{video}}`.
- Ativação/desativação e edição sem apagar o histórico já gerado.
- Geração periódica feita pelo worker e pelo endpoint de cron.

### Histórico

- Filtros por status, conta, vídeo, período e busca.
- Paginação e deep-link para uma publicação específica.
- Linha do tempo de eventos e detalhes técnicos (tentativas, contêiner, erro, ID remoto e permalink).
- Reenfileirar, tentar novamente, cancelar e reagendar com validações de estado.
- Ações destrutivas bloqueadas quando a publicação já foi concluída ou está em processamento.

### Analytics

- Períodos predefinidos ou intervalo personalizado.
- Filtros por conta, categoria e vídeo.
- KPIs, séries temporais, principais vídeos e ranking de contas.
- Origem dos dados visível e estados vazios quando a Meta ainda não retornou métricas.
- Sincronização manual e alertas de conteúdo repetido entre contas.
- Métricas não suportadas pela API ficam como indisponíveis, sem valores inventados.

### IA Studio

- Ferramentas para legendas, hashtags, títulos e variações.
- Configuração opcional de provedor compatível com a API OpenAI.
- Sem chave configurada, usa modelos locais de texto e **informa claramente** que não houve IA externa.
- Copiar resultado ou usar como rascunho no próximo agendamento.
- Nenhuma chave de API é exibida ou editável pela interface.

### Configurações e primeiros passos

- Preferências de fila, hashtags padrão e fuso.
- Perfil, troca de senha e revogação de sessões.
- Diagnóstico de Meta, armazenamento, IA, cron, banco e worker.
- Semente e reset do modo demonstração.
- Processamento manual da fila.
- Checklist de onboarding.

---

## Modo demonstração

O modo demo serve para conhecer a aplicação sem configurar a Meta.

- Cria **3 contas DEMO**, **6 vídeos MP4 reais gerados localmente** e publicações/métricas marcadas como DEMO.
- Os arquivos são gerados com FFmpeg no disco local; não são placeholders remotos.
- Publicações em contas DEMO são **simuladas** e registradas como tal no histórico. Nada é enviado ao Instagram.
- Vídeos DEMO só podem ser usados em contas DEMO; a pré-checagem bloqueia mistura.
- Contas, vídeos e métricas DEMO aparecem com selo e o dashboard exibe um banner permanente.
- O reset remove apenas os dados DEMO do usuário demo, preservando o restante.

Antes de rodar o seed, defina as credenciais que você quer usar no `.env.local`:

```text
DEMO_EMAIL=seu-email-demo@exemplo.com
DEMO_PASSWORD=uma-senha-forte
```

O repositório não inclui credenciais padrão. O domínio do e-mail é apenas para o ambiente local.

> Métricas DEMO existem para demonstrar gráficos e estados da interface. Elas nunca são apresentadas como dados reais.

---

## Stack

| Camada | Tecnologia |
| --- | --- |
| Aplicação | Next.js 15 (App Router), React 19, TypeScript |
| Estilo | Tailwind CSS v4, componentes próprios, Lucide |
| Gráficos | Recharts |
| Dados no cliente | SWR |
| Banco | SQLite via `better-sqlite3` (WAL, migrações versionadas) |
| Validação | Zod |
| Datas | `date-fns` + `date-fns-tz` (`America/Sao_Paulo`) |
| Mídia | `ffmpeg-static` + `ffprobe-static` |
| Autenticação | Sessão própria com scrypt e cookie opaco |
| Integração | Meta Graph API oficial / Instagram Reels |
| IA | API compatível com OpenAI (opcional) |
| Storage opcional | Supabase Storage com URLs assinadas |

Não há dependência de PostgreSQL, Docker, Redis ou de um serviço externo para rodar localmente.

---

## Arquitetura

```text
┌──────────────────────┐
│ Navegador            │
│ React / Next.js      │
└──────────┬───────────┘
           │ HTTP (same-origin, cookie HttpOnly)
┌──────────▼───────────┐        ┌────────────────────┐
│ Next.js (UI + API)   │───────▶│ SQLite .data/*.db  │
│ OAuth, uploads,      │        │ WAL + migrações    │
│ pré-checagem, cron   │        └─────────┬──────────┘
└──────────┬───────────┘                  │
           │                              │ claims atômicos
           │                              ▼
           │                    ┌────────────────────┐
           │                    │ Worker persistente │
           │                    │ fila / tokens /    │
           │                    │ analytics / planos │
           │                    └─────────┬──────────┘
           │                              │
           ▼                              ▼
┌──────────────────────┐        ┌────────────────────┐
│ .data/uploads        │───────▶│ Meta Graph API     │
│ .data/thumbs         │  HTTPS │ Reels + Insights   │
└──────────────────────┘        └────────────────────┘
```

- O app e o worker compartilham o mesmo banco e o mesmo diretório `.data`.
- A fila usa claims transacionais no SQLite; o worker pode ser reiniciado sem perder estado.
- A fila processa **uma publicação por conta por vez**: enquanto um contêiner está em processamento na Meta, os demais itens da mesma conta aguardam. Isso evita dois downloads simultâneos e falsos erros `2207077`.
- A publicação real usa o fluxo de contêiner de Reels da Meta:
  1. ajustar o vídeo para 9:16, H.264 + AAC e faststart, se necessário;
  2. criar contêiner com `media_type=REELS`, URL pública do vídeo e capa;
  3. consultar o processamento até `FINISHED`;
  4. chamar `media_publish`;
  5. salvar o ID remoto e o permalink somente após a confirmação.
- Métricas são coletadas depois da publicação e armazenadas com a origem (`api`, `demo` ou `manual`).

---

## Requisitos

- **Node.js 22** (testado com 22.20.0; recomendado LTS atual).
- **npm 10+**.
- Windows 10/11 com PowerShell, Linux ou macOS.
- Acesso à internet para instalar dependências e baixar os binários estáticos do FFmpeg.
- Nenhuma instalação separada de FFmpeg é necessária.
- Conta no [Meta for Developers](https://developers.facebook.com/) apenas para publicação real.
- Conta profissional do Instagram (Business ou Creator) vinculada a uma Página do Facebook para publicação real.

Se o `better-sqlite3` precisar compilar no Windows, instale o **Visual Studio Build Tools** com a carga de trabalho **Desenvolvimento para desktop com C++** e o Python 3. Em muitos ambientes o pacote usa binário pré-compilado e isso não é necessário.

---

## Instalação no Windows (PowerShell)

### 1. Entre na pasta do projeto

```powershell
Set-Location "C:\caminho\do\projeto"
```

### 2. Instale as dependências

```powershell
npm install
```

Se o PowerShell bloquear `npm.ps1`:

```powershell
Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass
npm install
```

Alternativa sem alterar a política:

```powershell
npm.cmd install
```

### 3. Crie o arquivo de ambiente

```powershell
Copy-Item .env.example .env.local
```

Para usar o modo demonstração, defina também `DEMO_EMAIL` e `DEMO_PASSWORD` no `.env.local`. Em desenvolvimento, se `APP_ENCRYPTION_KEY` ficar vazia, uma chave local é criada em `.data/encryption.key`.

Para gerar uma chave de produção:

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

Cole o resultado em `APP_ENCRYPTION_KEY` no `.env.local`.

### 4. Inicie o banco

```powershell
npm run db:migrate
```

O banco e as pastas de mídia são criados automaticamente em `.data/` na primeira execução. O comando apenas confirma as migrações e lista as tabelas.

### 5. Popule o modo demonstração (opcional, mas recomendado para o primeiro acesso)

```powershell
npm run seed:demo
```

Esse comando pode levar alguns segundos porque gera vídeos MP4 reais com FFmpeg.

### 6. Suba a aplicação

```powershell
npm run dev
```

Abra [http://localhost:3000](http://localhost:3000).

### 7. Suba o worker em outro terminal

O worker é necessário para processar publicações futuras, sincronizar analytics, renovar tokens e gerar filas automáticas.

```powershell
Set-Location "C:\caminho\do\projeto"
npm run worker
```

Sem o worker, o indicador **Automação pausada** aparece no topo. Publicações com horário já vencido ainda podem ser processadas pelo gatilho imediato do endpoint de criação e pelo botão de processamento manual nas configurações.

### 8. Crie seu acesso

Abra [http://localhost:3000/register](http://localhost:3000/register) e crie sua conta.

Se quiser usar o modo demonstração, defina `DEMO_EMAIL` e `DEMO_PASSWORD` no `.env.local` e rode:

```powershell
npm run seed:demo
```

---

## Configuração

As variáveis são lidas de `.env` e `.env.local` pelo Next.js e pelos scripts/worker (o carregador próprio também aceita os dois arquivos). **Nunca comite segredos.** O `.gitignore` já ignora `.env`, `.env.local`, `.data/` e arquivos semelhantes.

| Variável | Obrigatória | Descrição |
| --- | --- | --- |
| `APP_URL` | Recomendada | URL pública da aplicação. Usada no OAuth e em links. Padrão: `http://localhost:3000`. |
| `PUBLIC_MEDIA_BASE_URL` | Para publicação real sem Supabase | Base HTTPS que a Meta consegue acessar. Sem ela, a publicação real fica bloqueada. |
| `APP_ENCRYPTION_KEY` | Em produção | Chave de 32 bytes em base64 ou 64 caracteres hexadecimais. Criptografa tokens da Meta. Em dev, pode ser gerada localmente. |
| `META_APP_ID` | Publicação real | ID do app Meta. |
| `META_APP_SECRET` | Publicação real | Segredo do app Meta. Mantenha somente no servidor. |
| `META_API_VERSION` | Não | Versão da Graph API. Padrão: `v23.0`. |
| `META_REDIRECT_URI` | Não | Sobrescreve o callback derivado de `APP_URL`. Deve ser idêntico ao configurado na Meta. |
| `META_CONFIG_ID` | Para apps novos | Configuration ID do Facebook Login for Business. Quando definido, o OAuth usa `config_id` em vez de `scope`. |
| `CRON_SECRET` | Para usar cron | Segredo que protege `/api/cron/process`. Sem ele o endpoint responde `503`. |
| `OPENAI_API_KEY` | Não | Habilita o provedor de IA externo. Sem ela, o IA Studio usa fallback local identificado. |
| `OPENAI_BASE_URL` | Não | Endpoint compatível com OpenAI. Padrão: `https://api.openai.com/v1`. |
| `OPENAI_MODEL` | Não | Modelo usado. Padrão: `gpt-4.1-mini`. |
| `SUPABASE_URL` | Não | URL do projeto Supabase para armazenamento público de mídia. |
| `SUPABASE_SERVICE_ROLE_KEY` | Não | Service role key. **Somente no servidor**, nunca no cliente. |
| `SUPABASE_MEDIA_BUCKET` | Não | Bucket existente para mídia. Padrão: `viralhub-media`. |
| `VIRAL_HUB_DATA_DIR` | Não | Diretório persistente de dados. Padrão: `.data/` na raiz do projeto. |
| `MAX_UPLOAD_MB` | Não | Limite de upload em MB. Padrão: `200`. |
| `DEMO_EMAIL` / `DEMO_PASSWORD` | Não | Credenciais usadas pelo `seed:demo` e pelo `reset:demo`. |

> **Identificadores legados:** nomes técnicos como `VIRAL_HUB_DATA_DIR`, `.data/viralhub.db` e `viralhub-media` são mantidos para compatibilidade com instalações já existentes. Eles não representam a marca pública do projeto.

### Fuso horário

Todo o produto usa `America/Sao_Paulo`:

- datas do calendário e formulários;
- horários de filas automáticas;
- janelas de limite de 24 horas;
- exibição de históricos e gráficos.

O fuso do sistema operacional não altera a regra de negócio.

### Armazenamento local

- Banco: `.data/viralhub.db`
- Uploads: `.data/uploads/<userId>/`
- Miniaturas: `.data/thumbs/<userId>/`
- Chave de desenvolvimento: `.data/encryption.key`

Para produção, prefira um diretório fora de pastas sincronizadas (OneDrive, Dropbox etc.). O SQLite em WAL não deve ser sincronizado enquanto estiver em uso.

---

## Conectando contas reais do Instagram

### Pré-requisitos da Meta

1. Uma conta no [Meta for Developers](https://developers.facebook.com/).
2. Um app do tipo **Business**.
3. Uma Página do Facebook.
4. Uma conta do Instagram **profissional** (Business ou Creator) vinculada a essa Página.
5. Permissões aprovadas para o app, conforme o uso:
   - `instagram_basic`
   - `instagram_content_publish`
   - `instagram_manage_insights`
   - `pages_show_list`
   - `pages_read_engagement`
6. Em desenvolvimento, somente administradores, desenvolvedores e testadores do app conseguem autorizar. Para outros usuários, a Meta exige **App Review** e, conforme o caso, verificação do negócio.

Contas pessoais não podem publicar pela API oficial. A Reeliza não contorna essa limitação.

### Configurando o app Meta

1. Crie o app em [developers.facebook.com/apps](https://developers.facebook.com/apps).
2. Adicione os produtos necessários (Facebook Login e Instagram Graph API).
3. Configure a URL do site e o domínio do app com o domínio de `APP_URL`.
4. Em **Facebook Login → Configurações**, adicione a URL de redirecionamento válida:

   ```text
   https://seu-dominio.com/api/meta/oauth/callback
   ```

   Em desenvolvimento:

   ```text
   http://localhost:3000/api/meta/oauth/callback
   ```

   A URL precisa ser **exatamente igual** à configurada em `META_REDIRECT_URI` ou derivada de `APP_URL`.

5. **Apps criados recentemente (Unified Login):** se o painel do Instagram mostrar **API setup with Unified login**, ou se o Facebook exibir `Invalid Scopes`, o diálogo não aceita uma lista de `scope`. Crie uma configuração:
   - Vá em **Facebook Login for Business → Configurations → Create configuration**.
   - Tipo de token: **User access token**.
   - Selecione a Página e a conta profissional do Instagram.
   - Marque as cinco permissões listadas acima.
   - Copie o **Configuration ID** e adicione ao `.env.local`:

     ```dotenv
     META_CONFIG_ID=seu_configuration_id
     ```

   Com essa variável definida, a Reeliza envia `config_id` no lugar de `scope`.

6. Preencha no `.env.local`:

   ```dotenv
   APP_URL=http://localhost:3000
   META_APP_ID=seu_app_id
   META_APP_SECRET=seu_app_secret
   META_API_VERSION=v23.0
   ```

7. Reinicie o app Next.js (e o worker, se estiver rodando) após alterar variáveis.
8. Abra **Minhas contas → Conectar Instagram** e autorize.
9. O callback troca o código por um token de usuário de longa duração, busca as Páginas com Instagram profissional vinculado e salva os tokens criptografados.

### Renovação e reautorização

- Tokens de usuário de longa duração são renovados quando estão a menos de **10 dias** de expirar.
- A renovação também reimporta os tokens de Página/Instagram.
- Se o token já expirou, a Meta exige nova autorização: as contas ficam como **Reautorizar** e a fila não tenta contornar isso.
- Desconectar uma conta a marca como desconectada; publicações pendentes passam a falhar com mensagem explícita.

### Checklist rápido de OAuth

- [ ] `META_APP_ID` e `META_APP_SECRET` preenchidos.
- [ ] `APP_URL` corresponde ao domínio usado no navegador.
- [ ] Redirect URI idêntica (incluindo protocolo, domínio, porta e barra final).
- [ ] App com os produtos e permissões necessários.
- [ ] Usuário autorizado como admin/testador em modo de desenvolvimento.
- [ ] Conta Instagram profissional vinculada a uma Página.
- [ ] HTTPS em produção.
- [ ] `APP_ENCRYPTION_KEY` configurada e estável.

---

## Mídia pública para a Meta

A Meta precisa baixar o vídeo por uma URL pública durante o processamento do Reels. A Reeliza oferece dois caminhos.

### Opção A — Supabase Storage (recomendado para produção)

1. Crie um projeto no [Supabase](https://supabase.com/).
2. Crie um bucket privado chamado `viralhub-media` (ou o nome definido em `SUPABASE_MEDIA_BUCKET`).
3. Configure:

   ```dotenv
   SUPABASE_URL=https://seu-projeto.supabase.co
   SUPABASE_SERVICE_ROLE_KEY=sua_service_role_key
   SUPABASE_MEDIA_BUCKET=viralhub-media
   ```

4. Ao publicar, o app envia o vídeo/miniatura ao bucket e gera uma URL assinada de curta duração para a Meta.
5. A service role key fica somente no servidor. Não a exponha em variáveis `NEXT_PUBLIC_*`.

O Supabase tem precedência sobre `PUBLIC_MEDIA_BASE_URL`.

### Opção B — URL pública do próprio app

1. Exponha o app em HTTPS público. Em desenvolvimento, use um túnel:

   ```powershell
   # Exemplo com Cloudflare Tunnel
   cloudflared tunnel --url http://localhost:3000
   ```

   Ou com ngrok:

   ```powershell
   ngrok http 3000
   ```

2. Copie a URL HTTPS gerada e configure:

   ```dotenv
   PUBLIC_MEDIA_BASE_URL=https://sua-url-publica.example.com
   ```

3. O app gera URLs assinadas com HMAC para `/api/media/public/video/<id>` e `/api/media/public/thumb/<id>`, válidas por 2 horas.
4. Verifique se a URL é acessível de fora da sua máquina. `localhost` não é acessível pela Meta.

### Diagnóstico

Em **Configurações → Armazenamento** e **Configurações → Meta / Instagram**, o app mostra:

- provedor de mídia ativo;
- se a base pública está configurada;
- se o Supabase está configurado;
- se a integração Meta está pronta;
- a redirect URI exata esperada.

A pré-checagem de publicação também avisa quando a mídia pública não está pronta.

---

## Fila, worker e cron

### Worker persistente

```powershell
npm run worker
```

O worker:

- processa a fila a cada **8 segundos**;
- registra heartbeat a cada 8 segundos;
- sincroniza analytics a cada **20 minutos**;
- verifica tokens a cada **1 hora**;
- gera filas automáticas a cada **30 minutos** (horizonte de 3 dias);
- limpa sessões, estados OAuth e tentativas antigas a cada **6 horas**;
- usa claims com `locked_at` para evitar processamento concorrente da mesma publicação.

O indicador **Automação ativa** no topo confirma que o worker está online (heartbeat com menos de 45 segundos).

### Comportamento da fila

- **Limite padrão:** 20 publicações por conta em 24h (configurável de 1 a 50).
- **Intervalo mínimo padrão:** 15 minutos entre publicações da mesma conta (configurável de 5 a 720).
- **Tentativas:** até 3, com backoff de 5, 10 e 20 minutos (teto de 60).
- **Idempotência:** chave SHA-256 de `userId|videoId|accountId|scheduledAt`.
- **Duplicidade:** uma publicação idêntica é bloqueada antes da criação; o banco também tem restrição única.
- **Espaçamento:** se o limite ou o intervalo forem atingidos, a publicação é reagendada automaticamente, não publicada fora da regra.
- **Confirmação:** o status `published` só é gravado depois de a Meta confirmar o `media_publish`.
- **Incerteza:** se a chamada de publicação falhar sem resposta definitiva, a publicação fica marcada para revisão manual, evitando reenvio cego e duplicidade.
- **Cancelamento:** não é permitido enquanto a Meta está processando o contêiner.
- **Contas DEMO:** publicação simulada, sem chamada à Meta.

### Cron externo

O endpoint `/api/cron/process` executa fila, analytics, renovação de tokens e geração de planos. Ele exige `CRON_SECRET`.

PowerShell:

```powershell
$headers = @{ Authorization = "Bearer SEU_CRON_SECRET" }
Invoke-RestMethod -Method Post -Uri "http://localhost:3000/api/cron/process" -Headers $headers
```

Ou via query string:

```powershell
Invoke-RestMethod -Method Post -Uri "http://localhost:3000/api/cron/process?secret=SEU_CRON_SECRET"
```

Configure um agendador externo (Task Scheduler, cron do Linux, serviço de cron do provedor) para chamar o endpoint a cada 5 minutos. O endpoint funciona com `GET` ou `POST`.

> O worker persistente é a forma recomendada em VPS. O cron é útil quando não há um processo de longa duração, mas não substitui o worker em ambientes serverless com execução interrompida.

### Processamento manual

Em **Configurações → Geral**, o botão **Processar fila agora** chama o endpoint autenticado `/api/queue/process`. Ele é útil para testar sem worker.

---

## Fluxo de uso

1. **Primeiros passos:** conclua o checklist de onboarding.
2. **Configurações:** ajuste limite de 24h, intervalo mínimo e hashtags padrão.
3. **Minhas contas:** conecte uma conta real ou use as contas DEMO.
4. **Biblioteca:** envie um vídeo MP4/MOV/M4V; confira duração, resolução e miniatura.
5. **Filas automáticas (opcional):** crie uma regra e visualize a prévia.
6. **Publicar vídeos:** selecione vídeo, contas, legenda, hashtags e horário; rode a pré-checagem.
7. **Calendário / Histórico:** acompanhe, reagende, cancele ou tente novamente.
8. **Analytics:** sincronize métricas reais depois das publicações.
9. **IA Studio:** gere rascunhos de legenda/hashtags e use no próximo agendamento.

---

## Scripts

| Comando | Função |
| --- | --- |
| `npm run dev` | Inicia o Next.js em desenvolvimento. |
| `npm run build` | Compila a aplicação para produção. |
| `npm start` | Sobe o build de produção. |
| `npm run lint` | Verificação de tipos com `tsc --noEmit`. |
| `npm test` | Executa a suíte de testes com `tsx --test`. |
| `npm run worker` | Inicia o worker persistente de fila/analytics/tokens/planos. |
| `npm run seed:demo` | Cria/atualiza usuário, contas, vídeos, publicações e métricas DEMO. |
| `npm run reset:demo` | Remove os dados DEMO do usuário demo. |
| `npm run db:migrate` | Aplica migrações e lista as tabelas. |

---

## API

Todas as rotas de dados exigem sessão, exceto login, registro, callback OAuth e mídia pública assinada. Respostas usam `Cache-Control: no-store`; erros têm formato JSON consistente.

| Grupo | Rotas principais |
| --- | --- |
| Autenticação | `/api/auth/login`, `/api/auth/register`, `/api/auth/logout`, `/api/auth/me`, `/api/auth/password` |
| Contas | `/api/accounts`, `/api/accounts/[id]`, `/api/accounts/[id]/sync` |
| OAuth Meta | `/api/meta/oauth/start`, `/api/meta/oauth/callback`, `/api/meta/status` |
| Vídeos | `/api/videos`, `/api/videos/[id]`, `/api/videos/bulk` |
| Categorias | `/api/categories`, `/api/categories/[id]` |
| Mídia | `/api/media/video/[id]`, `/api/media/thumb/[id]`, `/api/media/public/[kind]/[id]?token=...` |
| Publicações | `/api/publications`, `/api/publications/preflight`, `/api/publications/[id]`, `/[id]/cancel`, `/[id]/retry` |
| Calendário | `/api/calendar` |
| Filas automáticas | `/api/plans`, `/api/plans/[id]`, `/[id]/preview`, `/[id]/generate` |
| Histórico/analytics | `/api/analytics`, `/api/analytics/sync`, `/api/logs` |
| IA | `/api/ai` |
| Sistema | `/api/settings`, `/api/system/status`, `/api/demo`, `/api/queue/status`, `/api/queue/process`, `/api/notifications` |
| Agendador | `/api/cron/process` (protegido por `CRON_SECRET`) |

A pré-checagem (`POST /api/publications/preflight`) retorna erros, avisos, limites por conta, conflitos de intervalo, distribuição repetida e prontidão de configuração. É a mesma regra usada na criação, evitando divergência entre UI e backend.

---

## Segurança

- Senhas com **scrypt** (salt aleatório, parâmetros explícitos) e comparação em tempo constante.
- Sessões com token opaco de 256 bits; apenas o hash SHA-256 do token é armazenado no banco.
- Cookie `vh_session` **HttpOnly**, `SameSite=Lax`, `Secure` em produção, expiração de 30 dias.
- Validação de `Origin` em requisições mutáveis (proteção CSRF complementar ao SameSite).
- Limite de tentativas de login por e-mail + IP (10 tentativas por 15 minutos).
- Tokens da Meta criptografados com **AES-256-GCM** e chave de 32 bytes; o token nunca é retornado pelas APIs.
- Service role do Supabase e segredo do app Meta somente no servidor.
- URLs de mídia para a Meta são assinadas com HMAC e expiram em 2 horas.
- Cabeçalhos `X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options` e `Permissions-Policy`.
- Uploads são gravados dentro de `.data`, com validação de caminho e limite de tamanho.
- Erros internos não expõem stack trace em produção.

### Recomendações para produção

- Use HTTPS e um proxy reverso confiável.
- Defina `APP_ENCRYPTION_KEY` forte e faça backup seguro dela.
- Restrinja acesso ao servidor e ao diretório `.data`.
- Rode o app e o worker com usuário sem privilégios administrativos.
- Mantenha `CRON_SECRET` longo e aleatório.
- Não use a service role key do Supabase no navegador.
- A rotação da `APP_ENCRYPTION_KEY` invalida os tokens já criptografados; será necessário reconectar as contas.

---

## Conformidade

A Reeliza foi projetada para operar com a API oficial da Meta. Ao instalar ou usar o projeto, você é responsável por:

- criar o próprio app Meta e concluir o app review e as verificações exigidas pela Meta;
- cumprir os [Termos da Plataforma Meta](https://developers.facebook.com/terms/), as políticas de desenvolvedor, as regras de conteúdo e os limites de taxa;
- usar apenas contas profissionais elegíveis e conteúdos sobre os quais você tenha direitos;
- não usar o software para spam, automação não autorizada, conteúdo enganoso, assédio, violação de direitos autorais ou qualquer prática proibida;
- proteger credenciais, tokens, banco, uploads e dados pessoais, observando a LGPD e a legislação aplicável;
- verificar as licenças de dependências e serviços de terceiros usados na sua instalação;
- verificar a disponibilidade do nome, marca e domínio antes de qualquer uso comercial.

O projeto não inclui scraping, automação de navegador, cookies de sessão, `yt-dlp` ou importadores de terceiros. Publicação e métricas passam exclusivamente pela API oficial da Meta.

Os dados de contas, tokens, banco e arquivos enviados ficam no ambiente de quem instala. O mantenedor do repositório não recebe esses dados. O projeto não garante aprovação de app, disponibilidade da API, alcance ou resultados.

> Este é um projeto independente. Consulte o [Aviso de independência](#aviso-de-independência) e a [Licença](#licença).

---

## Testes e verificação

```powershell
npm run lint
npm test
npm run build
```

A suíte cobre regras puras críticas e utilitários:

- política de fila (intervalo mínimo, limite diário, backoff, idempotência, conflitos e distribuição);
- criptografia AES-GCM, tokens de mídia assinados, máscaras e hash;
- conversão de datas no fuso `America/Sao_Paulo`, grades de calendário e aritmética de meses;
- formatação pt-BR;
- validação Zod de cadastro, login, publicação, configurações e planos.

Resultado atual: **56 testes passando**. O build compila todas as páginas e rotas de API sem erros.

Observações:

- Os testes não chamam a Meta; são determinísticos e não exigem credenciais.
- O build também não publica nada.
- Testes de navegador não fazem parte da suíte automatizada atual. Os fluxos principais devem ser conferidos manualmente em `npm run dev`.

---

## Banco, mídia e backup

### Banco

- SQLite com `journal_mode=WAL`, `foreign_keys=ON` e `busy_timeout=8000`.
- Migrações versionadas em `src/lib/schema.ts`, aplicadas automaticamente por `getDb()`.
- Tabelas principais: `users`, `sessions`, `instagram_accounts`, `videos`, `categories`, `publications`, `publication_events`, `metrics`, `auto_plans`, `oauth_states`, `meta_user_tokens`, `worker_heartbeats`, `logs`, `notifications`.
- O banco é criado em `.data/viralhub.db` ou em `VIRAL_HUB_DATA_DIR`.

### Backup

Com app e worker parados, copie o diretório `.data` inteiro (banco + uploads + miniaturas). Para um backup consistente do SQLite sem parar totalmente, use a API de backup do SQLite:

```powershell
sqlite3 .data/viralhub.db ".backup '.data/backup-viralhub.db'"
```

Se o cliente `sqlite3` não estiver instalado, prefira parar os processos e copiar a pasta. O arquivo `encryption.key` é necessário para descriptografar tokens antigos; guarde-o com o backup, em local seguro.

### Reset

```powershell
npm run reset:demo
```

Remove somente os registros DEMO do usuário demo. Para apagar tudo, pare os processos e remova `.data/` — isso é irreversível.

---

## Deploy em produção

### Opção recomendada: VPS com disco persistente

A Reeliza foi desenhada para um processo Node persistente + SQLite local. Uma VPS (Linux ou Windows) com volume persistente é o caminho mais simples e confiável.

1. Instale Node.js 22 e npm.
2. Clone/copie o projeto para um diretório **fora de pastas sincronizadas**.
3. Configure `.env.local` com valores de produção.
4. Instale dependências e compile:

   ```powershell
   npm ci
   npm run lint
   npm test
   npm run build
   ```

5. Rode o app:

   ```powershell
   npm start
   ```

6. Rode o worker como um segundo processo persistente:

   ```powershell
   npm run worker
   ```

7. Configure um proxy reverso HTTPS (Caddy, Nginx, IIS) apontando para a porta do Next.js.
8. Ajuste o limite de upload do proxy (por exemplo, `client_max_body_size 210m;` no Nginx).
9. Use PM2, NSSM, systemd ou Task Scheduler para reiniciar app e worker automaticamente.
10. Configure backup periódico de `.data` e da `APP_ENCRYPTION_KEY`.

Exemplo com PM2:

```bash
pm2 start npm --name reeliza-app -- start
pm2 start npm --name reeliza-worker -- run worker
pm2 save
pm2 startup
```

### Vercel e ambientes serverless

**Não é o cenário recomendado para esta versão.** Limitações importantes:

- O filesystem serverless é efêmero; SQLite e `.data/uploads` não persistem entre execuções.
- O worker persistente não existe nesse modelo.
- Uploads grandes e processamento com FFmpeg podem exceder limites de execução.
- Um cron serverless pode interromper o processamento no meio.

Para publicar na Vercel seria necessário trocar a camada de dados por um banco gerenciado, mover mídia para Supabase Storage e executar a fila em um serviço persistente. Nesta versão, use uma VPS com volume persistente.

### Checklist de produção

- [ ] `NODE_ENV=production`.
- [ ] `APP_URL` com HTTPS público.
- [ ] `APP_ENCRYPTION_KEY` definida e guardada.
- [ ] `META_APP_ID` / `META_APP_SECRET` configurados.
- [ ] Redirect URI idêntica no app Meta.
- [ ] App Meta aprovado para os usuários finais (App Review).
- [ ] Contas profissionais vinculadas a Páginas.
- [ ] `PUBLIC_MEDIA_BASE_URL` HTTPS ou Supabase Storage.
- [ ] Worker persistente rodando e monitorado.
- [ ] `CRON_SECRET` configurado se usar cron.
- [ ] Backup de `.data` e da chave.
- [ ] Proxy com limite de upload adequado.

---

## Solução de problemas

### `npm` bloqueado no PowerShell

Use `npm.cmd` ou libere a política apenas para a sessão:

```powershell
Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass
```

### Erro ao compilar `better-sqlite3`

- Confirme que está usando Node 22 (x64).
- Instale **Visual Studio Build Tools** com C++ e Python 3.
- Tente reconstruir:

  ```powershell
  npm rebuild better-sqlite3
  ```

- Apague `node_modules` e rode `npm install` novamente.

### `SQLITE_BUSY` ou banco bloqueado

- Confirme que app e worker apontam para o mesmo `VIRAL_HUB_DATA_DIR`.
- Não coloque `.data` em OneDrive/Dropbox enquanto estiver em uso.
- Evite rodar vários workers em máquinas diferentes sobre o mesmo arquivo.
- O app já usa WAL e `busy_timeout`; travas persistentes geralmente indicam sincronização de arquivo ou outro processo.

### Worker aparece como pausado

- Verifique se `npm run worker` está rodando.
- Confira os logs do worker.
- O heartbeat precisa ter menos de 45 segundos.
- Use **Configurações → Geral → Processar fila agora** para um teste pontual.

### OAuth: “URL de redirecionamento inválida”

- Compare a redirect URI exibida em **Configurações → Meta** com a cadastrada no app Meta.
- Protocolo, domínio, porta, caminho e barra final precisam ser idênticos.
- Se `APP_URL` estiver errada, o callback também estará.

### OAuth: “Invalid Scopes: instagram_basic…”

Essa mensagem aparece no diálogo do Facebook antes do callback e indica que o **app Meta** não reconhece as permissões do Instagram solicitadas. Não é um bug da Reeliza.

1. Abra o app em [developers.facebook.com/apps](https://developers.facebook.com/apps) e confira o tipo: precisa ser **Business**.
2. Em **Casos de uso**, abra **Gerenciar mensagens e conteúdo no Instagram → Personalizar**. Se esse caso de uso não existir, clique em **Adicionar casos de uso**, selecione **Gerenciar mensagens e conteúdo no Instagram** e adicione.
3. Confirme que o setup é **API setup with Facebook login**. Se estiver como **API setup with Instagram login**, esse app não serve para o fluxo atual (um app só pode ter um dos dois). Crie um novo app Business com o setup de Facebook Login. Se o painel oferecer **Switch to API setup with Facebook login**, use essa opção antes de criar outro app.
4. Se o setup for **API setup with Unified login**, ou se o painel informar que apps novos usam Unified Login, o diálogo não aceita `scope`. Crie uma configuração em **Facebook Login for Business → Configurations**:
   - Tipo de token: **User access token**.
   - Selecione a Página e a conta profissional do Instagram.
   - Marque as permissões abaixo.
   - Copie o **Configuration ID** e defina `META_CONFIG_ID` no `.env.local`.
5. Em **API setup with Facebook login → Gerenciar conteúdo no Instagram**, clique em **Adicionar permissões necessárias** e confirme que estão habilitadas:
   - `instagram_basic`
   - `instagram_content_publish`
   - `instagram_manage_insights`
   - `pages_show_list`
   - `pages_read_engagement`
6. Se o painel exibir `instagram_content_publishing` (com “-ing”), adicione também `instagram_content_publish` em **Permissões e recursos**. O nome com “-ing” é um erro da documentação da Meta; o escopo real termina em `publish`.
7. Verifique em **Funções do app** se o usuário do Facebook é **Admin**, **Developer** ou **Tester**. Em modo de desenvolvimento, só esses perfis conseguem autorizar.
8. Reinicie o servidor depois de qualquer mudança em `.env.local`.

Se `pages_show_list` for aceito mas as permissões `instagram_*` forem recusadas, o problema está no produto/caso de uso do Instagram — o Facebook Login do app está ativo, mas o Instagram não. Em apps criados recentemente, o sintoma é o mesmo e a solução é usar `META_CONFIG_ID`.

### OAuth: nenhuma conta encontrada

- A conta precisa ser profissional (Business ou Creator).
- A conta precisa estar vinculada a uma Página do Facebook.
- O usuário precisa ter acesso à Página.
- Em modo de desenvolvimento, o usuário precisa ser admin/testador do app.
- O app precisa das permissões corretas e, para terceiros, de App Review.

### Token expirado / “Reautorizar”

- A Meta exige nova autorização do usuário. Reconecte a conta em **Minhas contas**.
- Verifique se o app Meta não revogou o acesso ou alterou permissões.
- Mantenha a `APP_ENCRYPTION_KEY` estável; trocá-la invalida os tokens salvos.

### A Meta não consegue baixar o vídeo

- Verifique se `PUBLIC_MEDIA_BASE_URL` ou Supabase está configurado.
- Abra a URL assinada em um navegador ou `curl` de fora da sua rede.
- Em desenvolvimento, `localhost` não funciona para a Meta; use um túnel HTTPS.
- Confirme que o vídeo é MP4 H.264/AAC e que a URL responde sem autenticação de sessão.
- Veja os eventos da publicação no histórico para a mensagem exata.

### Publicação falhou com `publish_unconfirmed`

Significa que a Meta não deu uma resposta definitiva após a chamada de publicação. **Confira o perfil do Instagram antes de tentar novamente.** O app bloqueia o reenvio automático justamente para evitar duplicidade; use o histórico para revisar e decidir.

### Analytics vazio

- Só há métricas depois de publicações reais e de uma sincronização bem-sucedida.
- A API pode não retornar todas as métricas para todos os tipos de mídia; o app mostra o que existe e marca o restante como indisponível.
- Contas DEMO têm métricas simuladas com origem `DEMO`, nunca apresentadas como reais.
- Verifique permissões `instagram_manage_insights` e o status da conta.

### Meta: `Media upload has failed with error code 2207077`

Esse erro aparece quando o vídeo não atende aos requisitos de Reels da Meta — normalmente resolução/aspecto fora de 9:16 (por exemplo, 480×854, 720×720 ou 716×672) ou codec/áudio incompatível.

A Reeliza agora converte automaticamente o vídeo para **1080×1920, H.264 + AAC, 30 fps e faststart** antes de criar o contêiner. Vídeos que não são 9:16 recebem padding preto para preservar o enquadramento original. A fila também passou a enviar **uma publicação por conta por vez**, evitando que dois Reels da mesma conta sejam baixados/processados simultaneamente pela Meta. Se o erro persistir:

- Confirme que o vídeo tem entre 3 segundos e 15 minutos.
- Se o vídeo já estiver publicado ou em processamento, a conversão não altera o Reel existente; use **Tentar novamente** somente depois de revisar o histórico.
- Para evitar padding, envie um vídeo já gravado em 9:16 (1080×1920 ou 720×1280).

### Capa personalizada do Reel

Na **Biblioteca**, abra o vídeo ou use o menu **⋯ → Trocar capa** e selecione uma imagem JPEG, PNG ou WebP de até 15 MB. A imagem é recortada em 1080×1920 e passa a ser usada como capa nas próximas publicações. A capa é aplicada no momento da criação do contêiner; publicações já processadas não são alteradas.

### Upload recusado

- Formatos aceitos: MP4, MOV e M4V.
- Codecs de vídeo aceitos pela validação: H.264 ou HEVC; para máxima compatibilidade, use H.264 + AAC.
- Respeite `MAX_UPLOAD_MB`.
- Se o vídeo não tiver áudio, o app adiciona uma faixa AAC silenciosa durante a conversão para Reels.

### `npm run seed:demo` demora ou falha

- O seed gera vídeos com FFmpeg; a primeira execução pode levar alguns segundos.
- Se o FFmpeg não estiver disponível, reinstale as dependências (`npm install`) e confira `node_modules/ffmpeg-static`.
- Em ambientes sem os filtros usados pelo gerador, o código possui fallback, mas ainda depende do binário.

### Porta 3000 ocupada

```powershell
npm run dev -- -p 3001
```

Atualize `APP_URL` e a redirect URI da Meta se mudar a porta em um fluxo OAuth.

---

## Limitações conhecidas

- **Publicação real exige credenciais e aprovação da Meta.** Sem isso, o produto funciona em modo demo; não há caminho alternativo.
- **Somente Reels.** Stories, Feed, carrosséis e outros formatos não estão implementados.
- **SQLite em um único host.** Não há suporte nativo a múltiplas instâncias compartilhando o mesmo banco.
- **Sem upload para nuvem por padrão.** O Supabase Storage é opcional; em produção serverless ele é obrigatório.
- **Sem transcodificação automática de uploads fora do padrão.** O app valida codecs no upload e converte para Reels (1080×1920, H.264/AAC) antes da publicação; arquivos com codecs não aceitos continuam sendo recusados no envio.
- **Métricas dependem da Meta.** Nem toda métrica está disponível para todo tipo de mídia ou permissão.
- **IA externa é opcional.** Sem chave, as sugestões são geradas por modelos locais e rotuladas como tal.
- **Sem aplicativo mobile nativo.** A interface é responsiva e mobile-first.
- **Publicação e métricas não usam scraping nem automação de navegador.** Toda publicação e coleta de métricas passa exclusivamente pela API oficial da Meta.

---

## Estrutura do projeto

```text
.
├── src/
│   ├── app/
│   │   ├── (app)/                 # Páginas protegidas
│   │   │   ├── dashboard/
│   │   │   ├── accounts/
│   │   │   ├── library/
│   │   │   ├── publish/
│   │   │   ├── calendar/
│   │   │   ├── plans/
│   │   │   ├── history/
│   │   │   ├── analytics/
│   │   │   ├── ai/
│   │   │   ├── settings/
│   │   │   └── onboarding/
│   │   ├── api/                   # Rotas de API
│   │   ├── login/
│   │   ├── register/
│   │   └── page.tsx               # Redireciona para login/dashboard
│   ├── components/                # UI por domínio
│   └── lib/
│       ├── meta/                  # OAuth, Graph API, publicação, refresh
│       ├── auth.ts                # Sessão e senha
│       ├── crypto.ts              # AES-GCM, HMAC, tokens
│       ├── db.ts / schema.ts      # SQLite e migrações
│       ├── publications.ts        # Fila, pré-checagem, state machine
│       ├── queue-policy.ts        # Regras puras testáveis
│       ├── plans.ts               # Filas automáticas
│       ├── analytics.ts           # Métricas e agregações
│       ├── media.ts               # Upload, FFmpeg, mídia pública
│       ├── ai.ts                  # Provedor e fallback local
│       └── demo.ts                # Seed/reset demo
├── worker/index.ts                # Worker persistente
├── scripts/                       # migrate, seed, reset
├── tests/                         # Testes com node:test
├── .data/                         # Banco e mídia (ignorado pelo git)
├── .env.example
├── LICENSE
└── README.md
```

---

## Licença

Distribuído sob a **licença MIT**. Consulte [LICENSE](LICENSE) para o texto completo.

Copyright (c) 2026 Reeliza contributors.

O software é fornecido **“como está”**, sem garantias expressas ou implícitas, incluindo garantias de comercialização, adequação a um propósito específico e não violação. A licença MIT inclui isenção de responsabilidade, mas não substitui a análise jurídica de contratos, obrigações regulatórias ou uso comercial.

---

## Documentação oficial

- [Instagram Platform](https://developers.facebook.com/docs/instagram-platform)
- [Content Publishing](https://developers.facebook.com/docs/instagram-platform/content-publishing)
- [Graph API](https://developers.facebook.com/docs/graph-api)
- [Meta for Developers](https://developers.facebook.com/apps)
- [Supabase Storage](https://supabase.com/docs/guides/storage)
- [Next.js Docs](https://nextjs.org/docs)

As regras de elegibilidade, limites e formatos da Meta mudam com o tempo. A documentação oficial e o painel do app Meta são a fonte de verdade para produção.
