const CryptoJS = require("crypto-js");
const { createHmac, timingSafeEqual } = require("crypto");

const SUPPORTED_PROVIDERS = new Set([
  "github",
  "casdoor",
  "google",
  "oauth2",
  "aggregate",
]);

// 所有响应统一携带的响应头
const BASE_HEADERS = { "Access-Control-Allow-Origin": "*" };

const getSingleQueryValue = (value) =>
  typeof value === "string" ? value : undefined;

const parseCompactState = (state, secretKey) => {
  const parts = state.split(".");
  if (parts.length !== 4 || parts[0] !== "v1") {
    throw new Error("短 state 格式无效");
  }

  const [, encodedTarget, nonce, signature] = parts;
  const payload = `v1.${encodedTarget}.${nonce}`;
  const expectedSignature = createHmac("sha256", secretKey)
    .update(payload)
    .digest()
    .subarray(0, 12);
  const providedSignature = Buffer.from(signature, "base64url");

  if (
    providedSignature.length !== expectedSignature.length ||
    !timingSafeEqual(providedSignature, expectedSignature)
  ) {
    throw new Error("短 state 签名无效");
  }

  const target = Buffer.from(encodedTarget, "base64url").toString("utf8");
  const targetUrl = new URL(target);
  if (
    !["http:", "https:"].includes(targetUrl.protocol) ||
    targetUrl.origin !== target
  ) {
    throw new Error("短 state 目标地址无效");
  }

  return { target, provider: "aggregate" };
};

const parseLegacyState = (state, secretKey) => {
  const rawState = state.replace(/ /g, "+");
  const bytes = CryptoJS.AES.decrypt(rawState, secretKey);
  const jsonStr = bytes.toString(CryptoJS.enc.Utf8);

  if (!jsonStr) {
    throw new Error("解密结果为空字符串");
  }

  const payload = JSON.parse(jsonStr);
  const target = payload.target;
  const provider = payload.provider || "github";
  if (!target || !SUPPORTED_PROVIDERS.has(provider)) {
    throw new Error("旧版 state 负载无效");
  }

  const targetUrl = new URL(target);
  if (
    !["http:", "https:"].includes(targetUrl.protocol) ||
    targetUrl.origin !== target
  ) {
    throw new Error("旧版 state 目标地址无效");
  }

  return { target, provider, forwardedState: rawState };
};

const jsonResponse = (statusCode, payload) => ({
  statusCode,
  headers: { ...BASE_HEADERS, "Content-Type": "application/json; charset=utf-8" },
  body: JSON.stringify(payload),
});

/**
 * 处理 OAuth 回调请求，返回与托管平台无关的响应描述。
 * 入参为 { method, query }，出参为 { statusCode, headers, body }。
 */
const handleCallback = ({ method, query }) => {
  // 检查请求方法
  if (method !== "GET") {
    return jsonResponse(405, { error: "方法不允许" });
  }

  // 获取密钥
  const SECRET_KEY = process.env.OAUTH_STATE_SECRET;
  if (!SECRET_KEY) {
    console.error("配置错误：缺少 OAUTH_STATE_SECRET");
    return jsonResponse(500, { error: "服务器配置错误" });
  }

  // 解析查询参数
  const params = query || {};
  const code = getSingleQueryValue(params.code);
  const state = getSingleQueryValue(params.state);
  const loginType = getSingleQueryValue(params.type);

  if (!code || !state) {
    return jsonResponse(400, { error: "缺少 code 或 state 参数" });
  }

  try {
    const parsed = state.startsWith("v1.")
      ? parseCompactState(state, SECRET_KEY)
      : parseLegacyState(state, SECRET_KEY);
    const forwardedState = parsed.forwardedState || state;
    const redirectUrl = new URL(
      `/api/auth/${parsed.provider}/callback`,
      `${parsed.target}/`,
    );
    redirectUrl.searchParams.set("code", code);
    redirectUrl.searchParams.set("state", forwardedState);
    if (loginType) redirectUrl.searchParams.set("type", loginType);

    // 执行重定向
    return {
      statusCode: 302,
      headers: { ...BASE_HEADERS, Location: redirectUrl.toString() },
      body: "",
    };
  } catch (error) {
    console.error("Broker 逻辑错误:", error.message);

    return jsonResponse(400, {
      error: "无效请求",
      details: "无法验证 state 参数。链接可能已过期或无效。",
    });
  }
};

module.exports = { handleCallback };
