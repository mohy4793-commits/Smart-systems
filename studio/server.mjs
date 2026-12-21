import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { spawn } from "node:child_process";
import { familyLabels, systems } from "./catalog.mjs";
import { acceptStep, decodeImage, getTask, loadLibrary, newSession, publicSession } from "./engine.mjs";
import { geminiProvider } from "./gemini.mjs";
import { openAIProvider } from "./openai.mjs";

const assets = new Map([
  ["/", ["index.html", "text/html; charset=utf-8"]],
  ["/app.mjs", ["app.mjs", "text/javascript; charset=utf-8"]],
  ["/geometry.mjs", ["geometry.mjs", "text/javascript; charset=utf-8"]],
  ["/studio.css", ["studio.css", "text/css; charset=utf-8"]],
]);
const maximumRequest = 34 * 1024 * 1024;
const sessionLifetime = 4 * 60 * 60 * 1000;

class RequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

async function json(request, max = 256 * 1024) {
  if (!/^application\/json(?:;|$)/i.test(request.headers["content-type"] ?? "")) {
    throw new RequestError(415, "يجب إرسال الطلب بصيغة JSON.");
  }
  if (Number(request.headers["content-length"]) > max) throw new RequestError(413, "الطلب أكبر من الحد المسموح.");
  let length = 0;
  const chunks = [];
  for await (const chunk of request) {
    length += chunk.length;
    if (length > max) throw new RequestError(413, "الطلب أكبر من الحد المسموح.");
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new RequestError(400, "صيغة JSON غير صالحة.");
  }
}

function headers(response) {
  response.setHeader("Cache-Control", "no-store");
  response.setHeader("X-Content-Type-Options", "nosniff");
  response.setHeader("Referrer-Policy", "no-referrer");
  response.setHeader("Content-Security-Policy", "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'");
}

function selectProviders({ provider, mediaProvider }) {
  const gemini = mediaProvider ?? geminiProvider();
  const openai = openAIProvider();
  const preferred = (process.env.STUDIO_PROVIDER || "").toLowerCase();
  const primary = provider ?? (
    preferred === "openai" ? openai
      : preferred === "gemini" ? gemini
      : gemini.available ? gemini : openai
  );
  const splitEngine = typeof primary?.split === "function" && primary.available
    ? primary
    : (gemini.available ? gemini : null);
  const videoEngine = typeof primary?.animate === "function" && primary.available
    ? primary
    : (gemini.available ? gemini : null);
  return { primary, splitEngine, videoEngine };
}

export async function makeStudio({ provider, mediaProvider, library } = {}) {
  const { primary, splitEngine, videoEngine } = selectProviders({ provider, mediaProvider });
  const knowledge = library ?? await loadLibrary();
  const sessions = new Map();
  const publicMetadata = {
    families: familyLabels,
    live: Boolean(primary?.available),
    provider: primary?.name ?? "custom",
    model: primary?.model ?? "",
    imageModel: primary?.imageModel ?? "",
    videoModel: videoEngine?.videoModel ?? "",
    capabilities: {
      live: Boolean(primary?.available),
      render: Boolean(primary?.available),
      split: Boolean(splitEngine),
      animate: Boolean(videoEngine),
    },
    references: knowledge.visuals.size,
    systems: systems.map(({ id, label, family, image }) => ({ id, label, family, image })),
  };
  const content = new Map(await Promise.all([...assets].map(async ([path, [file, type]]) =>
    [path, { type, bytes: await readFile(new URL(file, import.meta.url)) }])));

  return createServer(async (request, response) => {
    headers(response);
    const send = (body, status = 200) => {
      response.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
      response.end(JSON.stringify(body));
    };
    try {
      const { method } = request;
      const localPort = request.socket.localPort;
      const host = request.headers.host;
      if (![`127.0.0.1:${localPort}`, `localhost:${localPort}`].includes(host)) {
        throw new RequestError(403, "افتح الأداة من عنوانها المحلي.");
      }
      if (method !== "GET" && request.headers.origin !== "http://" + host) {
        throw new RequestError(403, "ابدأ الطلب من نافذة الاستوديو المحلي.");
      }
      const { pathname } = new URL(request.url, "http://" + host);
      if (method === "GET" && content.has(pathname)) {
        const { type, bytes } = content.get(pathname);
        response.writeHead(200, { "Content-Type": type });
        response.end(bytes);
        return;
      }
      if (method === "GET" && pathname === "/api/catalog") return send(publicMetadata);
      const ref = /^\/api\/references\/([a-z-]+)$/.exec(pathname);
      if (method === "GET" && ref && knowledge.visuals.has(ref[1])) {
        const { mime, bytes } = knowledge.visuals.get(ref[1]);
        response.writeHead(200, { "Content-Type": mime });
        response.end(bytes);
        return;
      }

      for (const [id, session] of sessions) {
        if (!session.busy && Date.now() - session.touched > sessionLifetime) sessions.delete(id);
      }
      if (method === "POST" && pathname === "/api/sessions") {
        if (sessions.size >= 8) throw new RequestError(429, "أغلق جلسة قبل بدء مهمة إضافية.");
        const session = newSession(await json(request, maximumRequest));
        if (sessions.size >= 8) throw new RequestError(429, "أغلق جلسة قبل بدء مهمة إضافية.");
        session.touched = Date.now();
        session.videos = new Map();
        sessions.set(session.id, session);
        return send(publicSession(session), 201);
      }
      const match = /^\/api\/sessions\/([a-f0-9-]+)(?:\/(task|advance|render|split|animate|video)(?:\/([a-f0-9-]+))?)?$/.exec(pathname);
      const session = match && sessions.get(match[1]);
      if (!session) throw new RequestError(404, "الجلسة غير موجودة. ابدأ مهمة جديدة.");
      session.touched = Date.now();
      const action = match[2];
      const itemId = match[3];
      if (method === "GET" && !action) return send(publicSession(session));
      if (method === "GET" && action === "task" && !itemId) return send(getTask(session, knowledge));
      if (method === "GET" && action === "video" && itemId) {
        const clip = session.videos?.get(itemId);
        if (!clip) throw new RequestError(404, "ملف الفيديو غير موجود.");
        response.writeHead(200, { "Content-Type": clip.mime });
        response.end(clip.bytes);
        return;
      }
      if (session.busy) throw new RequestError(409, "انتظر حتى تكتمل المرحلة الحالية.");
      if (method === "DELETE" && !action) {
        sessions.delete(session.id);
        return send({ closed: true });
      }
      if (method !== "POST" || itemId) throw new RequestError(404, "العملية غير متاحة.");

      session.busy = true;
      try {
        const maxBody = ["split", "animate"].includes(action) ? maximumRequest : 256 * 1024;
        const input = await json(request, maxBody);
        if (action === "advance") {
          const task = getTask(session, knowledge);
          if (!task || task.stage !== input?.stage || session.attempt !== input?.attempt) {
            throw new RequestError(409, "انتقلت الجلسة إلى مرحلة أخرى. حدّث الصفحة الحالية.");
          }
          if (input.source !== "live" && input.source !== "manual") throw new RequestError(400, "اختر طريقة تشغيل المرحلة.");
          const result = input.source === "live" ? await primary.respond(task, session, knowledge) : input.answer;
          acceptStep(session, result);
          return send(publicSession(session));
        }
        if (action === "render") {
          if (input?.confirm !== true) throw new RequestError(400, "ابدأ التوليد من زر الإخراج.");
          if (session.stage !== "complete") throw new RequestError(409, "يلزم اعتماد فكرة واستكمال خطة الإخراج.");
          return send({ image: await primary.render(session) });
        }
        if (action === "split") {
          if (input?.confirm !== true) throw new RequestError(400, "ابدأ تقسيم الطبقات من زر التقسيم.");
          if (!splitEngine) throw new RequestError(503, "اضبط GEMINI_API_KEY لتفعيل تقسيم الطبقات بالذكاء الاصطناعي.");
          const sourceImage = input.image ? decodeImage(input.image) : session.photos[0];
          if (!sourceImage) throw new RequestError(400, "أرفق أو ولّد صورة قبل تقسيم الطبقات.");
          return send(await splitEngine.split(sourceImage, { targets: input.targets }));
        }
        if (action === "animate") {
          if (input?.confirm !== true) throw new RequestError(400, "ابدأ توليد الفيديو من زر التحريك.");
          if (!videoEngine) throw new RequestError(503, "اضبط GEMINI_API_KEY لتفعيل توليد الفيديو عبر Gemini Omni.");
          const startImage = input.image ? decodeImage(input.image) : session.photos[0] ?? null;
          const endImage = input.lastFrame ? decodeImage(input.lastFrame) : null;
          const prompt = typeof input.prompt === "string" && input.prompt.trim()
            ? input.prompt.trim()
            : publicSession(session).motionPrompt;
          const clip = await videoEngine.animate({
            prompt,
            image: startImage,
            lastFrame: endImage,
            duration: input.duration,
            aspectRatio: input.aspectRatio || "9:16",
            resolution: input.resolution || "720p",
            previousInteractionId: typeof input.previousInteractionId === "string" ? input.previousInteractionId.trim() : "",
          });
          const videoId = randomUUID();
          session.videos ??= new Map();
          if (session.videos.size >= 4) {
            const oldest = session.videos.keys().next().value;
            session.videos.delete(oldest);
          }
          session.videos.set(videoId, { bytes: clip.bytes, mime: clip.mime });
          return send({
            videoId,
            url: `/api/sessions/${session.id}/video/${videoId}`,
            mime: clip.mime,
            interactionId: clip.interactionId,
            duration: clip.duration,
            aspectRatio: clip.aspectRatio,
            resolution: clip.resolution,
          });
        }
        throw new RequestError(404, "العملية غير متاحة.");
      } finally {
        session.busy = false;
        session.touched = Date.now();
      }
    } catch (error) {
      send({ error: error.message }, error.status ?? 400);
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.STUDIO_PORT ?? 4781);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("STUDIO_PORT يجب أن يكون رقم منفذ صالحًا.");
  const server = await makeStudio();
  server.listen(port, "127.0.0.1", () => {
    const url = "http://127.0.0.1:" + port;
    console.log("Smart Systems Studio · " + url);
    if (process.platform === "win32" && process.argv.includes("--open")) {
      const browser = spawn("explorer.exe", [url], { windowsHide: true, stdio: "ignore" });
      browser.on("error", () => console.log(url));
      browser.unref();
    }
  });
}
