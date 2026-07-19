# VoiceHub Auth Broker

这是一个轻量级的 OAuth 回调中转服务，专门用于解决 VoiceHub 项目在多环境部署时，GitHub OAuth App 只能配置单一回调地址的问题。

## 🚀 一键部署到 Vercel

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2FVoiceHub%2FVoiceHub-Auth-Broker&env=OAUTH_STATE_SECRET&project-name=voicehub-auth-broker&repository-name=voicehub-auth-broker)

## 🛠 配置说明

部署后，你需要在 Vercel 的项目设置中配置以下环境变量：

| 变量名               | 说明                                                                          |
| :------------------- | :---------------------------------------------------------------------------- |
| `OAUTH_STATE_SECRET` | **必须**。用于解密 State 参数的密钥。必须与 VoiceHub 主项目中的配置完全一致。 |

> VoiceHub 的 OAuth 配置已经迁移到管理员后台数据库。这里的 `OAUTH_STATE_SECRET`
> 必须与 VoiceHub 管理员后台“OAuth State 密钥”保持一致，而不是要求 VoiceHub 主项目继续使用同名环境变量。

## 🔗 连接 GitHub App

1. 部署完成后，获得你的 Broker 域名，例如 `https://your-broker.vercel.app`。
2. 前往 GitHub Developer Settings -> OAuth Apps。
3. 将 **Authorization callback URL** 设置为：
   `https://your-broker.vercel.app/callback`

## 🔗 连接 VoiceHub 主项目

在 VoiceHub 管理员后台的 OAuth 配置页面中填写：

- **OAuth 重定向 URI**：`https://your-broker.vercel.app/callback`
- **OAuth State 密钥**：与 Broker 环境变量 `OAUTH_STATE_SECRET` 完全一致的强随机字符串

## 📦 项目结构

- `api/callback.js`: 核心 Serverless Function，处理回调转发。
- `vercel.json`: Vercel 路由配置，将 `/callback` 映射到 API。

## 🛡 安全原理

1. **标准 OAuth State**：GitHub 等提供商继续使用 AES 加密 State，Broker 解密后获取目标 URL。
2. **聚合登录短 State**：聚合登录会限制 State 长度，VoiceHub 改用不超过 100 字符、带随机数和 HMAC 签名的短 State。
3. **防伪造转发**：Broker 使用与 VoiceHub 后台一致的密钥验证 HMAC，拒绝伪造目标地址。
4. **完整状态校验**：完整 AES State 只保存在 VoiceHub 的 HttpOnly Cookie 中，回调后仍会验证 CSRF、有效期、Provider 和返回路径。
