# {{NAME}} セットアップ

## 開発環境セットアップ

### 1. 前提

- WSL Ubuntu
- Node 24 (nvm)
- corepack pnpm 9.15
- Docker (compose v2)
- GitHub CLI (`gh`)

### 2. リポジトリ取得

```bash
wsl bash -lc 'cd /mnt/c/code && git clone <repo-url> {{NAME}}'
```

### 3. 依存インストール

```bash
wsl bash -lc 'source ~/.nvm/nvm.sh && cd /mnt/c/code/{{NAME}} && corepack pnpm install'
```

### 4. 環境変数

`.env.example` を `.env.local` にコピーして埋める。

### 5. ローカル DB / ストレージ

```bash
docker compose -f docker/docker-compose.dev.yml up -d
```

## デプロイ

<!-- TBD: EC2 / Vercel / Cloudflare / etc. -->

## Secrets 管理

<!-- TBD -->
