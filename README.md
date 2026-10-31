# VoiceHub Auth Broker

这是一个轻量级的 OAuth 回调中转服务，专门用于解决 VoiceHub 项目在多环境部署时，GitHub OAuth App 只能配置单一回调地址的问题。

## 🚀 一键部署

| 平台                | 按钮                                                                                                            | 回调地址                          |
| :------------------ | :-------------------------------------------------------------------------------------------------------------- | :-------------------------------- |
| Vercel              | [![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2FVoiceHub%2FVoiceHub-Auth-Broker&env=OAUTH_STATE_SECRET&project-name=voicehub-auth-broker&repository-name=voicehub-auth-broker) | `https://your-broker.vercel.app/callback` |
| Netlify             | [![Deploy to Netlify](https://www.netlify.com/img/deploy/button.svg)](https://app.netlify.com/start/deploy?repository=https://github.com/VoiceHub/VoiceHub-Auth-Broker) | `https://your-broker.netlify.app/callback` |
| Cloudflare Workers  | [![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https%3A%2F%2Fgithub.com%2Flaoshuikaixue%2FVoiceHub-Auth-Broker) | `https://voicehub-auth-broker.example.workers.dev/callback` |

Vercel 和 Netlify 共用 `lib/broker.js` 这一份中转逻辑，两个平台的配置文件互不影响：Vercel 读取 `vercel.json` + `api/`，Netlify 读取 `netlify.toml` + `netlify/functions/`。Cloudflare Workers 走 `api/worker.mjs`，它是面向 Workers 运行时的独立实现，用 WebCrypto 代替 Node 的 `crypto` 模块。

> Netlify 部署时请把 Build command 保持为 `netlify.toml` 中的默认值，Base directory 为仓库根目录。
> 拖拽上传（Deploy manually）不会安装依赖，函数会因缺少 `crypto-js` 失败，请通过 Git 仓库连接部署。

## 🛠 手动部署到 Cloudflare Workers

### 1. 安装依赖

```bash
npm install
```

### 2. 配置密钥

本地开发时复制示例文件：

```bash
cp .dev.vars.example .dev.vars
```

然后把 `.dev.vars` 中的 `OAUTH_STATE_SECRET` 改成与 VoiceHub 管理员后台“OAuth State 密钥”完全一致的强随机字符串。

部署到 Cloudflare Workers 前，使用 Wrangler 写入生产密钥：

```bash
npx wrangler secret put OAUTH_STATE_SECRET
```

### 3. 本地运行

```bash
npm run dev:worker
```

默认回调地址为：

```text
http://localhost:8787/callback
```

### 4. 部署

```bash
npm run deploy:worker
```

部署完成后会获得类似下面的 Workers 域名：

```text
https://voicehub-auth-broker.<your-subdomain>.workers.dev
```

## 🛠 配置说明

部署后，你需要在部署平台中配置以下环境变量或 Secret：

| 变量名               | 说明                                                                          |
| :------------------- | :---------------------------------------------------------------------------- |
| `OAUTH_STATE_SECRET` | **必须**。用于解密 State 参数的密钥。必须与 VoiceHub 主项目中的配置完全一致。 |

> VoiceHub 的 OAuth 配置已经迁移到管理员后台数据库。这里的 `OAUTH_STATE_SECRET`
> 必须与 VoiceHub 管理员后台“OAuth State 密钥”保持一致，而不是要求 VoiceHub 主项目继续使用同名环境变量。

各平台的配置入口：

- **Vercel**：Project Settings -> Environment Variables
- **Netlify**：Site configuration -> Environment variables
- **Cloudflare Workers**：Settings -> Variables and Secrets（或 `npx wrangler secret put OAUTH_STATE_SECRET`）

## 🔗 连接 GitHub App

1. 部署完成后，获得你的 Broker 域名，例如 `https://your-broker.vercel.app`、`https://your-broker.netlify.app` 或 `https://voicehub-auth-broker.example.workers.dev`。
2. 前往 GitHub Developer Settings -> OAuth Apps。
3. 将 **Authorization callback URL** 设置为你的 Broker 回调地址，例如：

```text
https://your-broker.vercel.app/callback
```

或：

```text
https://your-broker.netlify.app/callback
```

或：

```text
https://voicehub-auth-broker.example.workers.dev/callback
```

## 🔗 连接 VoiceHub 主项目

在 VoiceHub 管理员后台的 OAuth 配置页面中填写：

- **OAuth 重定向 URI**：你的 Broker `/callback` 地址，例如 `https://your-broker.vercel.app/callback`、`https://your-broker.netlify.app/callback` 或 `https://voicehub-auth-broker.example.workers.dev/callback`
- **OAuth State 密钥**：与 Broker 环境变量或 Workers Secret `OAUTH_STATE_SECRET` 完全一致的强随机字符串

## 📦 项目结构

- `lib/broker.js`: 中转核心逻辑，与托管平台无关，负责校验 State 并生成重定向结果。
- `api/callback.js`: Vercel Serverless Function 入口，把核心逻辑适配为 `req`/`res`。
- `netlify/functions/callback.js`: Netlify Function 入口，把核心逻辑适配为 `event`。
- `netlify.toml`: Netlify 构建与路由配置，将 `/callback` 映射到中转函数。
- `vercel.json`: Vercel 路由配置，将 `/callback` 映射到 API。
- `public/index.html`: Netlify 要求的静态发布目录内容，同时充当服务说明页。
- `api/worker.mjs`: Cloudflare Worker 入口，处理回调转发。
- `wrangler.jsonc`: Wrangler 配置。
- `.dev.vars.example`: Cloudflare Workers 本地开发环境变量示例。

## 🛡 安全原理

1. **标准 OAuth State**：GitHub 等提供商继续使用 AES 加密 State，Broker 解密后获取目标 URL。
2. **聚合登录短 State**：聚合登录会限制 State 长度，VoiceHub 改用不超过 100 字符、带随机数和 HMAC 签名的短 State。
3. **防伪造转发**：Broker 使用与 VoiceHub 后台一致的密钥验证 HMAC，拒绝伪造目标地址。
4. **完整状态校验**：完整 AES State 只保存在 VoiceHub 的 HttpOnly Cookie 中，回调后仍会验证 CSRF、有效期、Provider 和返回路径。
