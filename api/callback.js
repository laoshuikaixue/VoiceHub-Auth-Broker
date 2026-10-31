const { handleCallback } = require("../lib/broker");

// Vercel Serverless 函数处理程序，只做 req/res 适配
module.exports = (req, res) => {
  const { statusCode, headers, body } = handleCallback({
    method: req.method,
    query: req.query,
  });

  Object.entries(headers).forEach(([key, value]) => res.setHeader(key, value));
  res.statusCode = statusCode;
  res.end(body);
};
