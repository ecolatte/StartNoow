# StartNoow

简体中文 · [English](README.en.md)

**面向 OPC（一人公司）和中小型企业的敏捷管理平台。**

StartNoow 把项目、任务、文档和周计划放在同一个工作空间里。一个人同时负责销售、设计和交付时，可以按日期查看跨项目的待办。团队一起工作时，可以按项目拆分阶段、分配负责人、记录决策，再用周计划检查交付进度。

[功能截图](#功能截图) · [本地部署](#本地部署) · [生产部署](#生产部署) · [常见问题](#常见问题) · [许可](#许可)

## 功能截图

下面用一家工作室筹备「新年礼盒上线」的过程，展示如何用 StartNoow 安排一周的工作。截图来自实际运行的应用，人物、工作室和业务内容均为虚构示例，安装后不会写入数据库。

### 从本周要交付的结果开始

在项目总览里写清交付目标、负责人和日期。以礼盒预售为例，包装已打样，但商品页和发货日期尚未确认。负责人可以直接看到正在推进的任务、各阶段完成比例和项目文档，决定今天先跟进哪一项。

![StartNoow 项目总览，展示新年礼盒上线的交付目标、当前任务和阶段进度](docs/screenshots/overview.png)

### 用阶段组织团队协作

在「任务」里把项目分成包装打样、预售准备、上线与复盘三个阶段。设计师负责商品页，摄影师负责场景图，运营人员核对预售价格。为每项任务设置优先级、负责人和时间，切到时间线即可检查排期。需要先后完成的任务可以建立依赖关系。

![StartNoow 项目任务，按三个阶段展示九项任务及其负责人和排期](docs/screenshots/project.png)

### 一个人管理多个项目

对 OPC 来说，今天要完成的工作可能分散在四个项目里。打开「任务 → 指派给我」，就能按日期一起查看礼盒设计、会员访谈和订阅选品。临时收到的需求可以先放进收件箱，等梳理优先级时再安排时间。

![StartNoow 个人任务视图，按日期汇总来自不同项目的任务](docs/screenshots/tasks.png)

### 每周检查一次计划

周计划按任务时间汇总本周工作，展示任务总数、完成率和近期趋势。复盘时可以逐项检查哪些任务还在等待材料、哪些应调整日期，再决定下周能接多少新工作。

![StartNoow 周计划，展示每周趋势、完成率和按日期排列的任务](docs/screenshots/week.png)

### 文档、权限与 AI 助手

| 场景 | 在 StartNoow 中的做法 |
| --- | --- |
| 交接项目 | 把需求、验收清单和会议纪要放入项目文档，在文档或任务评论中用 @ 提醒成员。 |
| 与外部伙伴合作 | 设置工作空间和项目角色，为项目成员、外部协作者及只读成员分配访问范围。 |
| 整理零散需求 | 配置模型后，让 AI 助手根据需求整理任务、查询进度或起草文档。也可通过 MCP 连接本地工具。 |

## 本地部署

以下步骤适用于 macOS 或 Linux 的 Bash、Zsh。应用使用 Next.js、TypeScript 和 Prisma。请准备 Git、Node.js 20.6 或更高的 **20.x** 版本、npm 和 OpenSSL。示例使用 Docker 运行带 **pgvector** 的 PostgreSQL 16，应用直接在本机运行。

### 1. 获取代码

```sh
git clone https://github.com/ecolatte/StartNoow.git
cd StartNoow
node -v
npm ci
```

### 2. 启动数据库

已有支持 pgvector 的数据库时，可以跳过 Docker 命令，准备独立空库和对应连接串。数据库账号需要有建表权限，并能启用 vector 扩展，或由管理员提前启用该扩展。

首次使用 Docker 时，在同一个终端依次执行以下命令。数据库只监听本机 55439 端口，数据保存在命名卷中。

```sh
DB_PASSWORD=$(openssl rand -hex 24)
docker run -d --name startnoow-db --restart unless-stopped \
  -e POSTGRES_DB=startnoow -e POSTGRES_PASSWORD="$DB_PASSWORD" \
  -p 127.0.0.1:55439:5432 \
  -v startnoow-data:/var/lib/postgresql/data \
  pgvector/pgvector:pg16

docker exec startnoow-db pg_isready -U postgres -d startnoow
```

等到最后一条命令显示 `accepting connections` 再继续。以后重启已有容器用 `docker start startnoow-db`，无需重新生成密码。

### 3. 配置环境变量

以下命令从 [.env.example](.env.example) 生成本机配置，沿用上一步的数据库密码，并为登录会话和定时任务分别生成密钥。已有配置时请手动编辑，避免覆盖。

```sh
(
  set -eu
  umask 077
  test ! -e .env.local || { echo ".env.local 已存在"; exit 1; }
  sed -e "s/REPLACE_DB_PASSWORD/${DB_PASSWORD:?请先设置数据库密码}/" \
      -e "s/^AUTH_SECRET=.*/AUTH_SECRET=$(openssl rand -hex 32)/" \
      -e "s/^CRON_SECRET=.*/CRON_SECRET=$(openssl rand -hex 32)/" \
      .env.example > .env.local
)
unset DB_PASSWORD
```

使用自己的数据库时，复制 `.env.example` 为 `.env.local`，填写完整的 `DATABASE_URL`，再分别运行两次 `openssl rand -hex 32` 填入 `AUTH_SECRET` 和 `CRON_SECRET`。

打开 `.env.local`，填写管理员邮箱 `INIT_ADMIN_EMAIL` 和独立密码 `INIT_ADMIN_PASSWORD`。密码至少 16 个字符，最多 72 字节，可用 `openssl rand -hex 24` 生成。请妥善保存密码，勿提交环境文件。

### 4. 初始化并启动

**以下建表步骤仅用于全新空库。** 仓库保留了从已有表结构开始的历史迁移，空库应直接按当前 Prisma 模型建表。保留 `PRISMA_AUTO_MIGRATE=false`。

```sh
npm run db:push
npm run db:seed
```

初始化会创建主站管理员、管理后台账号、系统配置和角色权限。完成后从 `.env.local` 移除 `INIT_ADMIN_PASSWORD`，再启动开发服务。

```sh
npm run dev
```

1. 在 [主站登录](http://127.0.0.1:3010/login) 输入初始化的邮箱与密码。
2. 超级管理员登录后可能跳到后台登录页。要使用项目管理功能，请在同一浏览器打开 [工作台](http://127.0.0.1:3010/dashboard)，首次进入会显示「开始设置」。
3. 按引导填写团队名称与简称，创建第一个工作空间。个人用户也可以使用自己的工作室名称。
4. 需要管理用户和系统配置时，单独登录 [管理后台](http://127.0.0.1:3010/admin-login)。

## 生产部署

以下为单机部署方式。先按上文准备独立数据库和环境配置，完成首次初始化。将 `AUTH_URL` 改成实际访问地址，使用独立的生产密钥。构建前停止同目录的开发服务。

```sh
npm run build
cp -R public .next/standalone/
cp -R .next/static .next/standalone/.next/
HOSTNAME=127.0.0.1 PORT=3010 node --env-file=.env.local .next/standalone/server.js
```

从另一终端执行 `curl -I http://127.0.0.1:3010/login` 检查应用是否可达。正式运行时用进程管理器托管最后一条命令，工作目录设为仓库根目录。反向代理将 HTTPS 请求转发至本机 3010 端口，保留原始 Host 并传递 X-Forwarded-Proto。应用和数据库端口均无需直接对公网开放。

每次升级先备份数据库和上传文件，在副本中核对表结构变更，再更新生产环境。不要在有业务数据的库上执行重置或直接重放历史迁移。

### 可选服务

| 功能 | 配置 |
| --- | --- |
| AI 助手 | 按所选服务填写 `QWEN_API_KEY`、`DEEPSEEK_API_KEY` 等变量，在系统中配置对应模型。 |
| 文档向量检索 | 配置 `DASHSCOPE_API_KEY` 或 `QWEN_API_KEY`，并确保数据库启用了 vector 扩展。 |
| 对象存储与短信 | 按需填写腾讯云密钥和 `TENCENT_COS_*`、`TENCENT_SMS_*` 配置。 |
| 功能入口 | 如需隐藏客户、AI 控制台等可选入口，构建前设置 `NEXT_PUBLIC_STARTNOOW_DISABLE_OPTIONAL_FEATURES=1`。 |

基础项目与任务管理可以不配置模型密钥。启用外部服务前，请确认发送给服务商的数据范围和计费方式。

## 常见问题

| 现象 | 处理方式 |
| --- | --- |
| 建表提示 `extension "vector" is not available` | 确认数据库服务端安装了 pgvector。普通 PostgreSQL 镜像可能缺少该扩展。 |
| 登录后反复跳转 | 核对 `AUTH_URL` 和浏览器中的协议、主机及端口。开发时统一使用 127.0.0.1，避免与 localhost 混用。 |
| 生产页面缺少样式或图片 | 确认构建后已复制 public 和 .next/static，并从仓库根目录启动服务。 |
| 新工作台没有项目 | 初始化不会导入演示业务数据。完成引导后，从「项目 → 新建项目」开始。 |

## 开发与验证

```sh
npm run hooks:install
npm run typecheck
npm run test:run
node --test scripts/auto-prisma-migrate.test.cjs
```

浏览器端到端测试会写入数据，请使用独立环境。显式设置 `PLAYWRIGHT_BASE_URL` 和 `E2E_EMAIL`，登录用例还需要 `E2E_PASSWORD`。涉及数据库的用例需要 `E2E_DATABASE_URL` 和 `E2E_AUTH_SECRET`。成员提醒用例另需 `E2E_WORKSPACE_ID`、`E2E_WORKSPACE_NAME`、`E2E_NAME`、`E2E_RECIPIENT_EMAIL` 和 `E2E_RECIPIENT_NAME`。准备好相应成员后运行 `npx playwright test`。

## 许可

StartNoow 自有代码采用 [MIT + NO CLAUDE License 1.0](LICENSE)（LicenseRef-MITNC-1.0）。该许可排除 Anthropic 等指定主体，重新分发和衍生作品须保留相应限制。第三方依赖遵循各自许可。
