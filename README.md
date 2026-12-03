# RayzHost VPS Manager

Telegram bot for creating and managing OS containers in each user's own Railway account.

## Included

- RichMessage HTML menus with inline dropdown-style OS selection.
- Image slideshow with three RayzHost banners and Previous / Next buttons.
- Ubuntu 24.04, Ubuntu 22.04, Debian 12 image build workflow.
- Per-user Railway Account API Token validation.
- AES-256-GCM encryption for stored Railway tokens.
- Create project/service, set root password, deploy, list, restart, delete.
- Root SSH password generated as `ByRayz-...`.

## Important Railway limitation

This bot creates the Railway project, Docker-image service, variables, and deployment through the Railway Public GraphQL API. The current implementation does **not** create the TCP Proxy automatically. After deployment, open the service in Railway and create a TCP Proxy for internal port `22` under Settings → Networking. Railway assigns the public host and port.

This is a container with SSH access, not a full virtual machine. Root access is inside the container, not the Railway host. Railway resource limits, account limits, billing, and acceptable-use rules still apply.

## 1. Build the three OS images

1. Push this repository to GitHub.
2. Open Actions and run **Publish RayzHost OS images**.
3. In GitHub Packages, make the three `rayzhost-*` packages public, or configure image-pull authentication if using private images.
4. Copy the image names into `.env`.

## 2. Configure the bot

```bash
cp .env.example .env
```

Set:
- `BOT_TOKEN`: token from BotFather.
- `TOKEN_ENCRYPTION_KEY`: generate with `openssl rand -hex 32`.
- `IMAGE_UBUNTU_2404`, `IMAGE_UBUNTU_2204`, `IMAGE_DEBIAN_12`: your published GHCR images.

Install and run:

```bash
npm install
npm start
```

Use Node.js 20 or newer.

## 3. User flow

1. User starts the bot in a private chat.
2. User connects their own Railway **Account API Token**.
3. Bot validates the token using `me { id name email }`.
4. User selects an OS.
5. Bot creates a project and image service, sets `ROOT_PASSWORD` and deploys.
6. User enables TCP Proxy on port 22 in Railway.
7. User connects with `ssh root@HOST -p PORT`.

## Security notes

- Never ask users to send tokens in a group.
- The bot deletes the token message after processing when Telegram permits it.
- Tokens are stored encrypted in `database/data.json`.
- Keep `.env` and `database/data.json` private and back them up securely.
- Do not share Railway deployment logs or SSH passwords publicly.
- Use a dedicated persistent host and restrict access to the bot's filesystem.
- For production, use Railway OAuth instead of collecting long-lived account tokens.

## Known limitations / next steps

- TCP Proxy creation is manual in Railway Settings → Networking.
- The bot stores VPS passwords in its local database so the owner can view them again; protect that database and consider adding per-user re-authentication.
- Deployment status polling and public TCP endpoint retrieval are not included yet.
- Railway API schemas may evolve. If a mutation fails, inspect the GraphQL error returned by Railway.
