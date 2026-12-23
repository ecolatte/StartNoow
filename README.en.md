# StartNoow

[简体中文](README.md) · English

**Agile project management for one-person companies (OPCs) and small and medium-sized businesses.**

StartNoow brings projects, tasks, documents, and weekly plans into one self-hosted workspace. If you handle sales, design, and delivery yourself, you can see what’s due across all your projects in one place. When you work with a team, you can divide projects into phases, assign owners, and track decisions alongside the work.

[Product tour](#product-tour) · [Local setup](#local-setup) · [Production deployment](#production-deployment) · [Troubleshooting](#troubleshooting) · [License](#license)

## Product tour

Follow a small studio preparing to launch a New Year gift box. These screenshots show the running application in Chinese. The people, studio, and projects are fictional. A fresh installation starts with an empty workspace.

### Decide what needs attention today

The project overview shows the delivery goal, owner, dates, and progress by phase. The studio has approved the packaging, but the product page and shipping date still need attention. The project lead can check active tasks and open the relevant documents before deciding what to follow up on.

![StartNoow project overview showing the gift box launch goal, current work, and progress by phase](docs/screenshots/overview.png)

### Coordinate work across phases

The studio splits the launch into packaging, preorders, and launch review. The designer owns the product page, the photographer prepares lifestyle shots, and operations confirms pricing. Assign a priority, owner, and time slot to each task. Switch to the timeline to check the schedule and link tasks that depend on one another.

![Nine tasks grouped into three phases, with assignees and scheduled dates](docs/screenshots/project.png)

### Manage several projects on your own

Open **Tasks → Assigned to me** to see the day’s work across projects. Gift box design, customer interviews, and subscription planning appear together by date. Capture incoming requests in the inbox and schedule them when you review your priorities.

![Personal task list grouped by date, with a project label on each task](docs/screenshots/tasks.png)

### Review the week

The weekly plan groups scheduled work and shows task counts, completion rates, and recent trends. Review what’s waiting on materials, adjust deadlines, and decide how much new work to take on next week.

![Weekly plan with a trend chart, completion rate, and daily task lists](docs/screenshots/week.png)

### Documents, access, and AI assistance

| When you need to… | What you can do |
| --- | --- |
| Hand off a project | Keep requirements, acceptance checklists, and meeting notes in project documents. Mention teammates with @ in documents or task comments. |
| Work with partners | Set workspace and project roles for team members, external collaborators, and viewers. |
| Organize incoming requests | Connect a model to turn requirements into tasks, check progress, or draft documents. Use MCP to connect local tools. |

## Local setup

These instructions use Bash or Zsh on macOS or Linux. StartNoow uses Next.js, TypeScript, and Prisma. Install Git, Node.js **20.x** (20.6 or later), npm, and OpenSSL. The example runs PostgreSQL 16 with **pgvector** in Docker and the application on your host machine.

### 1. Get the source

```sh
git clone https://github.com/ecolatte/StartNoow.git
cd StartNoow
node -v
npm ci
```

### 2. Start PostgreSQL

If you already have PostgreSQL with pgvector, skip the Docker commands and prepare a separate empty database. The database user must be able to create tables and enable the vector extension, or an administrator must enable the extension in advance.

For a new Docker installation, run steps 2 and 3 in the same terminal. The database listens on port 55439 on the loopback interface and stores data in a named volume.

```sh
DB_PASSWORD=$(openssl rand -hex 24)
docker run -d --name startnoow-db --restart unless-stopped \
  -e POSTGRES_DB=startnoow -e POSTGRES_PASSWORD="$DB_PASSWORD" \
  -p 127.0.0.1:55439:5432 \
  -v startnoow-data:/var/lib/postgresql/data \
  pgvector/pgvector:pg16

docker exec startnoow-db pg_isready -U postgres -d startnoow
```

Wait for `accepting connections` before continuing. Run the last command again if necessary. To restart the existing container later, use `docker start startnoow-db` and keep the original password.

### 3. Configure the environment

The commands below create `.env.local` from [.env.example](.env.example), reuse the database password from step 2, and generate separate secrets for sessions and scheduled jobs. If you already have a configuration file, edit it manually.

```sh
(
  set -eu
  umask 077
  test ! -e .env.local || { echo ".env.local already exists"; exit 1; }
  sed -e "s/REPLACE_DB_PASSWORD/${DB_PASSWORD:?Set the database password first}/" \
      -e "s/^AUTH_SECRET=.*/AUTH_SECRET=$(openssl rand -hex 32)/" \
      -e "s/^CRON_SECRET=.*/CRON_SECRET=$(openssl rand -hex 32)/" \
      .env.example > .env.local
)
unset DB_PASSWORD
```

For an existing PostgreSQL server, copy `.env.example` to `.env.local`, set the full `DATABASE_URL`, and run `openssl rand -hex 32` twice to generate independent values for `AUTH_SECRET` and `CRON_SECRET`.

In `.env.local`, set `INIT_ADMIN_EMAIL` and `INIT_ADMIN_PASSWORD`. Use a unique password of at least 16 characters and at most 72 bytes. You can generate one with `openssl rand -hex 24`. Save it securely and keep your environment file out of Git.

### 4. Initialize and start the application

**Use these schema setup commands only with a new, empty database.** The historical migrations assume that some tables already exist. Create the schema from the current Prisma model and keep `PRISMA_AUTO_MIGRATE=false`.

```sh
npm run db:push
npm run db:seed
```

This creates the main administrator and admin console accounts, system settings, and role permissions. Remove `INIT_ADMIN_PASSWORD` from `.env.local` after initialization, then start the development server.

```sh
npm run dev
```

1. [Sign in](http://127.0.0.1:3010/login) with the email and password you configured.
2. A super administrator may be redirected to the admin login screen. Open the [dashboard](http://127.0.0.1:3010/dashboard) in the same browser to start onboarding.
3. Enter your team’s full and short names to create your first workspace. Solo operators can use their studio name.
4. To manage users and system settings, sign in separately to the [admin console](http://127.0.0.1:3010/admin-login).

## Production deployment

For a single-server installation, prepare a dedicated database and environment file and complete initialization as described above. Set `AUTH_URL` to the public URL, generate separate production secrets, and stop any development server running from the same directory.

```sh
npm run build
cp -R public .next/standalone/
cp -R .next/static .next/standalone/.next/
HOSTNAME=127.0.0.1 PORT=3010 node --env-file=.env.local .next/standalone/server.js
```

Run `curl -I http://127.0.0.1:3010/login` in a second terminal to verify that the application responds. Use a process manager to run the last command from the repository root. Forward HTTPS requests through a reverse proxy to local port 3010, preserving the original Host header and setting X-Forwarded-Proto. Keep the application and database ports private.

Before upgrading, back up the database and uploaded files. Review schema changes on a copy first. Avoid resetting a live database or replaying historical migrations against it.

### Optional services

| Feature | Configuration |
| --- | --- |
| AI assistant | Set the relevant provider key, such as `QWEN_API_KEY` or `DEEPSEEK_API_KEY`, and configure the corresponding model in the application. |
| Document vector search | Set `DASHSCOPE_API_KEY` or `QWEN_API_KEY` and enable the vector extension in PostgreSQL. |
| Object storage and SMS | Supply Tencent Cloud credentials and the relevant `TENCENT_COS_*` and `TENCENT_SMS_*` settings. |
| Optional navigation items | Set `NEXT_PUBLIC_STARTNOOW_DISABLE_OPTIONAL_FEATURES=1` before building to hide entries such as Clients and the AI console. |

Core project and task management works without model keys. Review data sharing and pricing before enabling external services.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| `extension "vector" is not available` | Install pgvector on the database server. A standard PostgreSQL image may lack the extension. |
| Sign-in redirects repeatedly | Match the scheme, host, and port in `AUTH_URL` to the browser URL. Use 127.0.0.1 consistently during development. |
| Images or styles are missing in production | Copy both public and .next/static after building and start the server from the repository root. |
| The dashboard has no projects | Setup leaves business data empty. Complete onboarding, then choose **Projects → New project**. |

## Development and testing

```sh
npm run hooks:install
npm run typecheck
npm run test:run
node --test scripts/auto-prisma-migrate.test.cjs
```

Browser tests write data. Use an isolated environment with explicit `PLAYWRIGHT_BASE_URL` and `E2E_EMAIL` settings. Login tests also require `E2E_PASSWORD`. Database tests require `E2E_DATABASE_URL` and `E2E_AUTH_SECRET`. For mention notifications, set `E2E_WORKSPACE_ID`, `E2E_WORKSPACE_NAME`, `E2E_NAME`, `E2E_RECIPIENT_EMAIL`, and `E2E_RECIPIENT_NAME`. Create the corresponding members before running `npx playwright test`.

## License

StartNoow’s own code is distributed under the [MIT + NO CLAUDE License 1.0](LICENSE) (LicenseRef-MITNC-1.0). The license excludes Anthropic and other specified parties. Redistributed copies and derivative works must retain the applicable restrictions. Third-party dependencies retain their respective licenses.
