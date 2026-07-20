import CryptoJS from "crypto-js";

const SUPPORTED_PROVIDERS = new Set([
  "github",
  "casdoor",
  "google",
  "oauth2",
  "aggregate",
]);

const encoder = new TextEncoder();

const base64UrlToBytes = (value) => {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/").padEnd(
    Math.ceil(value.length / 4) * 4,
    "=",
  );
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
};

const base64UrlToString = (value) => {
  const bytes = base64UrlToBytes(value);
  return new TextDecoder().decode(bytes);
};

const timingSafeEqual = (left, right) => {
  if (left.length !== right.length) return false;

  let diff = 0;
  for (let i = 0; i < left.length; i += 1) {
    diff |= left[i] ^ right[i];
  }
  return diff === 0;
};

const hmacSha256 = async (payload, secretKey) => {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secretKey),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return new Uint8Array(
    await crypto.subtle.sign("HMAC", key, encoder.encode(payload)),
  );
};

const validateTarget = (target, label) => {
  const targetUrl = new URL(target);
  if (
    !["http:", "https:"].includes(targetUrl.protocol) ||
    ![target, target.replace(/\/$/, "")].includes(targetUrl.origin)
  ) {
    throw new Error(`${label}目标地址无效`);
  }

  return targetUrl.origin;
};

const parseCompactState = async (state, secretKey) => {
  const parts = state.split(".");
  if (parts.length !== 4 || parts[0] !== "v1") {
    throw new Error("短 state 格式无效");
  }

  const [, encodedTarget, nonce, signature] = parts;
  const payload = `v1.${encodedTarget}.${nonce}`;
  const expectedSignature = (await hmacSha256(payload, secretKey)).slice(0, 12);
  const providedSignature = base64UrlToBytes(signature);

  if (!timingSafeEqual(providedSignature, expectedSignature)) {
    throw new Error("短 state 签名无效");
  }

  const target = validateTarget(base64UrlToString(encodedTarget), "短 state ");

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

  const normalizedTarget = validateTarget(target, "旧版 state ");

  return { target: normalizedTarget, provider, forwardedState: rawState };
};

const jsonResponse = (body, status) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Content-Type": "application/json; charset=utf-8",
    },
  });

const handleCallback = async (request, env) => {
  if (request.method !== "GET") {
    return jsonResponse({ error: "方法不允许" }, 405);
  }

  const secretKey = env.OAUTH_STATE_SECRET;
  if (!secretKey) {
    console.error("配置错误：缺少 OAUTH_STATE_SECRET");
    return jsonResponse({ error: "服务器配置错误" }, 500);
  }

  const requestUrl = new URL(request.url);
  const code = requestUrl.searchParams.get("code");
  const state = requestUrl.searchParams.get("state");
  const loginType = requestUrl.searchParams.get("type");

  if (!code || !state) {
    return jsonResponse({ error: "缺少 code 或 state 参数" }, 400);
  }

  try {
    const parsed = state.startsWith("v1.")
      ? await parseCompactState(state, secretKey)
      : parseLegacyState(state, secretKey);
    const forwardedState = parsed.forwardedState || state;
    const redirectUrl = new URL(
      `/api/auth/${parsed.provider}/callback`,
      `${parsed.target}/`,
    );
    redirectUrl.searchParams.set("code", code);
    redirectUrl.searchParams.set("state", forwardedState);
    if (loginType) redirectUrl.searchParams.set("type", loginType);

    return new Response(null, {
      status: 302,
      headers: {
        "Access-Control-Allow-Origin": "*",
        Location: redirectUrl.toString(),
      },
    });
  } catch (error) {
    console.error("Broker 逻辑错误:", error.message);

    return jsonResponse(
      {
        error: "无效请求",
        details: "无法验证 state 参数。链接可能已过期或无效。",
      },
      400,
    );
  }
};

export default {
  fetch(request, env) {
    const requestUrl = new URL(request.url);
    if (requestUrl.pathname !== "/callback") {
      return jsonResponse({ error: "未找到" }, 404);
    }

    return handleCallback(request, env);
  },
};

export { handleCallback };
