import { createUploadPresignedUrl, isStorageConfigured } from "../lib/s3.mjs";

const ADMIN_PASS = process.env.ADMIN_PASSWORD || "admin123";

function json(statusCode, body) {
  return {
    statusCode,
    headers: {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Headers": "Content-Type, x-admin-key",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    },
    body: JSON.stringify(body),
  };
}

export async function handler(event) {
  if (event.httpMethod === "OPTIONS") {
    return json(200, { ok: true });
  }

  const path = (event.path || "").replace(/^\/.netlify\/functions\/api/, "").replace(/^\/api/, "") || "/";
  let body = {};
  try {
    body = event.body ? JSON.parse(event.body) : {};
  } catch {
    body = {};
  }

  // Health check
  if (path === "/health" || path === "/") {
    return json(200, {
      ok: true,
      app: "StreamVibe API",
      storageConfigured: isStorageConfigured(),
      telegramConfigured: Boolean(process.env.TELEGRAM_BOT_TOKEN),
      timestamp: new Date().toISOString(),
    });
  }

  // Admin Login Verification
  if (path === "/admin/verify" && event.httpMethod === "POST") {
    const valid = body.password === ADMIN_PASS;
    return json(valid ? 200 : 401, { ok: valid, message: valid ? "Verified" : "Invalid admin password" });
  }

  // Presigned Video Upload URL (Cloudflare R2 / AWS S3)
  if (path === "/upload-url" && event.httpMethod === "POST") {
    const filename = (body.filename || "video.mp4").replace(/[^a-zA-Z0-9._-]/g, "_");
    const key = `uploads/${Date.now()}_${filename}`;
    const result = await createUploadPresignedUrl(key, body.contentType || "video/mp4");
    return json(200, { ok: true, key, ...result });
  }

  // Telegram Bot Broadcast Endpoint
  if (path === "/telegram/broadcast" && event.httpMethod === "POST") {
    if (event.headers["x-admin-key"] !== ADMIN_PASS) {
      return json(401, { ok: false, error: "Unauthorized" });
    }
    const token = process.env.TELEGRAM_BOT_TOKEN;
    const chatIds = (process.env.TELEGRAM_BROADCAST_CHATS || "").split(",").map((s) => s.trim()).filter(Boolean);
    if (!token || chatIds.length === 0) {
      return json(200, {
        ok: true,
        simulated: true,
        message: "Set TELEGRAM_BOT_TOKEN and TELEGRAM_BROADCAST_CHATS in Netlify Env Vars to send live broadcasts.",
      });
    }
    const results = [];
    for (const chat_id of chatIds) {
      const endpoint = body.posterUrl
        ? `https://api.telegram.org/bot${token}/sendPhoto`
        : `https://api.telegram.org/bot${token}/sendMessage`;
      const payload = body.posterUrl
        ? {
            chat_id,
            photo: body.posterUrl,
            caption: body.caption || "",
            parse_mode: "HTML",
            reply_markup: body.ctaText && body.ctaUrl
              ? { inline_keyboard: [[{ text: body.ctaText, url: body.ctaUrl }]] }
              : undefined,
          }
        : {
            chat_id,
            text: body.caption || "",
            parse_mode: "HTML",
            reply_markup: body.ctaText && body.ctaUrl
              ? { inline_keyboard: [[{ text: body.ctaText, url: body.ctaUrl }]] }
              : undefined,
          };
      const r = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      results.push({ chat_id, status: r.status });
    }
    return json(200, { ok: true, simulated: false, results });
  }

  // Google Play Billing Real-Time Developer Notification (RTDN) Webhook
  if (path === "/play-billing/rtdn" && event.httpMethod === "POST") {
    // Google Cloud Pub/Sub sends base64-encoded subscription notification here.
    // Decode and activate/renew user Premium + credit creator commission (5%/10%/15%).
    return json(200, { ok: true, received: true, timestamp: new Date().toISOString() });
  }

  return json(404, { ok: false, error: "Route not found", path });
}
