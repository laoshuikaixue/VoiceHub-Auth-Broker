const { handleCallback } = require("../../lib/broker");

// Netlify Serverless 函数处理程序，只做 event 适配
exports.handler = async (event) => {
  const { statusCode, headers, body } = handleCallback({
    method: event.httpMethod,
    query: event.queryStringParameters,
  });

  return { statusCode, headers, body };
};
