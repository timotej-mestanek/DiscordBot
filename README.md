# Discord Bot - For dev

A simple Discord bot built with TypeScript.

This project is still in development and not finished yet.  
It currently includes a basic roulette game feature.

---

## 🛠️ Tech Stack

- Node.js
- TypeScript
- Discord.js

---

## 📦 Installation

Clone the repository:
```bash
git clone https://github.com/timotej-mestanek/DiscordBot
```
Navigate to the project folder:
```bash
cd repo
``` 
## ⚙️ Configuration
Create `bot/.env` for the bot credentials:
```bash 
DISCORD_BOT_TOKEN = <token>
```
Install all dependencies 
```bash
pnpm install 
``` 
For local development, `pnpm dev` loads `bot/.env.dev` over `bot/.env`.
The development file points `DATABASE_URL` to the local Postgres service and
`WEB_BASE_URL` to `http://localhost:3000`; provide the bot credentials and
channel settings in `bot/.env`. Start Postgres from the repository root with
`docker compose -f docker-compose.db.yml up -d`.

To announce Twitch streams in Discord, set
`DISCORD_STREAM_ANNOUNCEMENT_CHANNEL_ID` to the Discord channel ID in `bot/.env`.
The bot reads `APP_INTERNAL_URL` (use `http://app:3000` with Docker Compose) and
the same `STREAMERBOT_INGEST_TOKEN` configured in `nextapp/.env`. Next.js checks
the broadcaster configured by `TWITCH_BROADCASTER_LOGIN` in `nextapp/.env` using
its existing Twitch API credentials; no Twitch credentials need to be copied to
the bot. The bot checks through this authenticated app endpoint at startup and
every 60 seconds, and posts an announcement when it detects a live stream.

## 🚀 Running the bot
Running the bot via tsx
```bash
tsx bot.ts
```
# Discord bot - for usage

Clone repository 
```bash
git clone https://github.com/timotej-mestanek/DiscordBot
```
Build and start the bot using Docker compose 
```bash
docker compose up --build
```
Compose runs the `migrate` service (`prisma migrate deploy`) before starting
the app and bot. It applies pending migrations to the existing database; it
does not recreate the database volume. Keep `db_data` when deploying existing
data (do not use `docker compose down -v`).
To stop the bot 
```bash
docker compose down
```
