# Deployment

FitCheck runs as six containers with Docker Compose: `postgres`, `redis`, `api`, `ml`, `worker` and `web` (Nginx with the React build and TLS). Only the `web` container is reachable from outside, on ports 80 and 443.

## 1. Prepare the server (Arch Linux)

```bash
sudo pacman -Syu docker docker-compose openssl
sudo systemctl enable --now docker
sudo usermod -aG docker $USER
```

Log out and back in so the `docker` group applies.

## 2. Copy the project

From a development machine:

```bash
rsync -av --exclude node_modules --exclude .venv --exclude dist --exclude .git ./ user@server:~/fitcheck/
```

Or clone the repository on the server and copy `.env` separately. Never commit `.env`.

## 3. Configure

In `.env` on the server:

- Add `SERVER_NAME` and set it to the domain (for example `fitcheck.example.com`) or the server's IP address.
- Make sure `JWT_SECRET`, `DATA_ENCRYPTION_KEY`, `INTERNAL_SERVICE_TOKEN` and `POSTGRES_PASSWORD` are long random values. Generate them with `openssl rand -hex 48`, `openssl rand -base64 32`, `openssl rand -hex 32` and `openssl rand -hex 16`.
- Keep `DATA_ENCRYPTION_KEY` safe. Without it, encrypted mood notes can't be read.

## 4. TLS certificate

Without a public domain (lab network or IP address):

```bash
./deploy/make-selfsigned-cert.sh <SERVER_NAME>
```

Browsers show a warning once. Accept it to continue. Web Serial and the camera work over HTTPS after that.

With a public domain pointing at the server:

```bash
sudo pacman -S certbot
sudo certbot certonly --standalone -d fitcheck.example.com
sudo cp /etc/letsencrypt/live/fitcheck.example.com/fullchain.pem deploy/certs/
sudo cp /etc/letsencrypt/live/fitcheck.example.com/privkey.pem deploy/certs/
sudo chown $USER deploy/certs/*.pem
```

Run certbot before starting the stack, because it needs port 80.

## 5. Start

```bash
docker compose up -d --build
docker compose ps
curl -k https://<SERVER_NAME>/api/health
```

The API applies database migrations automatically on start.

## Operations

| Task | Command |
|------|---------|
| Logs | `docker compose logs -f api worker` |
| Update after code changes | `docker compose up -d --build` |
| Stop | `docker compose down` |
| Database backup | `docker compose exec postgres pg_dump -U fitcheck fitcheck > backup-$(date +%F).sql` |
| Restore | `docker compose exec -T postgres psql -U fitcheck fitcheck < backup.sql` |

For encryption at rest (NFR2), keep Docker's data directory (`/var/lib/docker`) on a LUKS-encrypted disk.
