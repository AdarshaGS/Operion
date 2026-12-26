# Operion production deployment (one VM, Docker Compose, HTTPS)

Stack: Caddy (HTTPS, ports 80/443) -> backend (Spring Boot) + frontend (nginx) -> MySQL 8.4. Only Caddy is reachable
from the internet. Caddy sends `/api/*`, `/ws` and `/uploads/*` to the backend and everything else to the frontend.
`docker-compose.yml` in the repo root is for local development only; do not use it here.

## 1. Launch the server (AWS)
1. EC2 console, region **Asia Pacific (Mumbai) ap-south-1**, Ubuntu Server 24.04 LTS, 4 GB RAM or more
   (e.g. t4g.medium arm64 or t3.medium x86; both work), **30 GB** gp3 disk.
2. Security group inbound: **22 only from your own IP**, 80 and 443 from anywhere. Nothing else (never 3306).
3. Allocate an **Elastic IP** and attach it (so the IP survives reboots).
4. Create a billing alert (Billing > Budgets) so a surprise cost reaches you.

## 2. Install Docker
```
ssh ubuntu@<elastic-ip>
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker ubuntu && exit        # log in again so the group applies
sudo apt-get install -y awscli git || sudo snap install aws-cli --classic   # for S3 backups
```

## 3. DNS
At your domain provider add an **A record**: `app.example.com` -> the Elastic IP. Wait until
`dig +short app.example.com` shows that IP (HTTPS certificate issuance fails before this).

## 4. Configure and start
```
git clone <repo-url> operion && cd operion
cp deploy/.env.example deploy/.env && chmod 600 deploy/.env
nano deploy/.env           # fill every value; generation commands are in the file
docker compose -f deploy/docker-compose.prod.yml --env-file deploy/.env up -d --build
```
The first build takes several minutes (and ~1 GB RAM for Gradle/npm; if it runs out of memory add 2 GB swap:
`sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile && sudo mkswap /swapfile && sudo swapon /swapfile`).

Check it:
```
docker compose -f deploy/docker-compose.prod.yml --env-file deploy/.env ps
docker compose -f deploy/docker-compose.prod.yml --env-file deploy/.env logs -f backend   # wait for "Started"
curl -I https://app.example.com
```
- "Refusing to start: ... secret(s)" in the backend log lists the variables to fix in `.env`; then re-run `up -d`.
- The MySQL init script (`mysql-init/01-databases.sh`) runs **only the first time**, when the data volume is empty.
  Changing DB passwords in `.env` later does not change them inside MySQL (alter the user by hand, or wipe the
  volume on a fresh install: `docker compose ... down -v`, which DELETES all data).
- The app user has GRANT OPTION and CREATE USER because the school baseline migration creates/grants `reporting_ro`.
  `reporting_ro` is pre-created with `REPORTING_DB_PASSWORD` and only gets SELECT on the reporting views.

## 5. First login
Open `https://app.example.com/platform/login` and sign in to the platform console as `admin@operion.platform` with
the password you put in `PLATFORM_ADMIN_PASSWORD`. Change it from the console right away. Then check
**System health > Secrets**.
Note: the in-app scheduled backup is switched off (the backend image has no `mysqldump`), so System health will
show "Backups" as down; the host backup below replaces it.

## 6. Backups (daily, off the machine)
1. Create an S3 bucket (private, ap-south-1) and an **IAM role** for the EC2 instance with `s3:PutObject` and
   `s3:ListBucket` on that bucket; attach it to the instance (Actions > Security > Modify IAM role). No keys on the VM.
2. Set `BACKUP_S3_BUCKET` in `deploy/.env`. Add an S3 lifecycle rule to expire old objects.
3. Test: `sudo mkdir -p /var/backups/operion && sudo chown $USER /var/backups/operion && deploy/backup.sh`
4. Cron (`crontab -e`), daily 02:00 India time (the server clock is UTC, so 20:30 UTC):
```
30 20 * * * /home/ubuntu/operion/deploy/backup.sh >> /var/log/operion-backup.log 2>&1
```
(`sudo touch /var/log/operion-backup.log && sudo chown ubuntu /var/log/operion-backup.log`.) Last 14 backups are kept locally.

**Test a restore** before you rely on it (ideally on a spare VM with the same `.env`): 
`deploy/restore.sh /var/backups/operion/operion-<timestamp>` and type `RESTORE`. Then log in and spot-check data.
To fetch from S3: `aws s3 cp --recursive s3://<bucket>/operion/operion-<timestamp> ./restore-me`.

## 7. Update and rollback
Update: `cd operion && git pull && docker compose -f deploy/docker-compose.prod.yml --env-file deploy/.env up -d --build`
(Flyway migrates both databases on start. Run `deploy/backup.sh` first.)

Rollback: `git log --oneline`, `git checkout <previous-commit>`, run the same `up -d --build`. If the bad release
already ran a migration, schema changes are not undone; restore the pre-update backup with `deploy/restore.sh`
before starting the older code.

## Operations cheat sheet
Alias: `dc() { docker compose -f deploy/docker-compose.prod.yml --env-file deploy/.env "$@"; }`
- Logs: `dc logs -f --tail=200 backend` / `caddy` / `mysql`
- Restart one service: `dc restart backend`
- Disk: `docker system df`; prune old images: `docker image prune -f`
