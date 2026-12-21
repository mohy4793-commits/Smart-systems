const API_ORIGIN = "https://generativelanguage.googleapis.com";
const API_BASE = API_ORIGIN + "/v1beta";
const VALID_RATIOS = new Set(["9:16", "16:9"]);
const VALID_RESOLUTIONS = new Set(["360p", "720p", "1080p", "4k"]);

function parseDataUrl(dataUrl) {
  const match = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(dataUrl);
  if (!match) throw new Error("أرفق صورة PNG أو JPEG أو WebP صالحة.");
  return { mime_type: match[1], data: match[2] };
}

function modelOutputItems(body) {
  const fromSteps = (body?.steps ?? [])
    .filter((step) => step?.type === "model_output")
    .flatMap((step) => step.content ?? step.outputs ?? []);
  if (fromSteps.length) return fromSteps;
  return body?.outputs ?? [];
}

function extractFileName(uri) {
  if (typeof uri !== "string") throw new Error("رابط ملف Gemini غير صالح.");
  let parsed;
  try {
    parsed = new URL(uri);
  } catch {
    throw new Error("رابط ملف Gemini غير صالح.");
  }
  if (parsed.origin !== API_ORIGIN) {
    throw new Error("رُفض رابط ملف من نطاق خارج Google Gemini API.");
  }
  const match = /^\/v1beta\/(files\/[A-Za-z0-9._-]+)(?::download)?$/.exec(parsed.pathname);
  if (!match) throw new Error("مسار ملف Gemini غير صالح.");
  return match[1];
}

export function geminiProvider({
  key = process.env.GEMINI_API_KEY,
  model = process.env.STUDIO_GEMINI_MODEL || "gemini-helium",
  imageModel = process.env.STUDIO_GEMINI_IMAGE_MODEL || "gemini-nano-banana-3",
  videoModel = process.env.STUDIO_GEMINI_VIDEO_MODEL || "gemini-omni-1.2-flash",
  fetcher = fetch,
  pollIntervalMs = 4000,
  maxPolls = 45,
} = {}) {
  async function requestJson(path, { method = "POST", body, timeoutMs = 240000 } = {}) {
    if (!key) throw new Error("اضبط GEMINI_API_KEY قبل تشغيل اتصال Google Gemini.");
    const response = await fetcher(API_BASE + path, {
      method,
      headers: {
        "x-goog-api-key": key,
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!response.ok) {
      throw new Error(`تعذّر اتصال Gemini API (HTTP ${response.status}). تحقق من المفتاح وصلاحيات النموذج.`);
    }
    return response.json();
  }

  async function downloadFileBytes(uri) {
    const fileName = extractFileName(uri);
    for (let attempt = 0; attempt < maxPolls; attempt++) {
      const meta = await requestJson("/" + fileName, { method: "GET", timeoutMs: 30000 });
      const state = meta?.state?.name ?? meta?.state ?? "ACTIVE";
      if (state === "ACTIVE") break;
      if (state === "FAILED") throw new Error("فشلت معالجة ملف الوسائط في Gemini API.");
      if (attempt === maxPolls - 1) throw new Error("انتهت مهلة انتظار جاهزية الملف في Gemini API.");
      if (pollIntervalMs > 0) await new Promise((resolve) => setTimeout(resolve, pollIntervalMs));
    }
    const response = await fetcher(`${API_BASE}/${fileName}:download?alt=media`, {
      method: "GET",
      headers: { "x-goog-api-key": key },
      signal: AbortSignal.timeout(180000),
    });
    if (!response.ok) {
      throw new Error(`تعذّر تنزيل الملف الناتج من Gemini API (HTTP ${response.status}).`);
    }
    return Buffer.from(await response.arrayBuffer());
  }

  async function readImageItem(item) {
    if (typeof item?.data === "string" && item.data.length > 0) {
      const mime = item.mime_type || "image/png";
      return `data:${mime};base64,${item.data}`;
    }
    if (typeof item?.uri === "string") {
      const bytes = await downloadFileBytes(item.uri);
      const mime = item.mime_type || "image/png";
      return `data:${mime};base64,${bytes.toString("base64")}`;
    }
    return null;
  }

  return {
    name: "gemini",
    available: Boolean(key),
    model,
    imageModel,
    videoModel,
    capabilities: {
      live: Boolean(key),
      render: Boolean(key),
      split: Boolean(key),
      animate: Boolean(key),
    },

    async respond(task, session, library) {
      const photos = ["proof", "review"].includes(task.stage) ? session.photos.slice(0, 1) : session.photos;
      const visualParts = [
        ...photos.map((photo) => ({ type: "image", ...parseDataUrl(photo) })),
        ...task.references.map(({ id }) => {
          const { mime, bytes } = library.visuals.get(id);
          return { type: "image", mime_type: mime, data: bytes.toString("base64") };
        }),
      ];
      const body = await requestJson("/interactions", {
        body: {
          model,
          store: false,
          system_instruction: task.instructions,
          input: [{ type: "text", text: task.prompt }, ...visualParts],
          response_format: { type: "text", mime_type: "application/json", schema: task.schema },
        },
      });
      if (body.status && body.status !== "completed") {
        throw new Error("توقفت استجابة Gemini قبل اكتمال المرحلة. أعد المحاولة.");
      }
      const items = modelOutputItems(body);
      const text = items.filter((item) => item?.type === "text" && typeof item.text === "string")
        .map((item) => item.text).join("");
      try {
        return JSON.parse(text);
      } catch {
        throw new Error("لم يرجع Gemini نتيجة JSON قابلة للقراءة. أعد المحاولة أو استخدم الإدخال اليدوي.");
      }
    },

    async render(session) {
      const overlay = session.route.overlay;
      const direction = overlay
        ? "Generate the isolated added artwork only as a PNG with a fully transparent RGBA background and clean margins. No photograph, no backdrop, no people, no letters, no frame."
        : "Generate one finished high-fidelity PNG artwork. Preserve clearly reserved negative space for approved typography when applicable.";
      const body = await requestJson("/interactions", {
        body: {
          model: imageModel,
          store: false,
          input: [{ type: "text", text: `${session.delivery.prompt}\n\n${direction}` }],
          response_format: { type: "image", mime_type: "image/png" },
        },
      });
      const imageItem = modelOutputItems(body).find((item) => item?.type === "image");
      const imageUrl = await readImageItem(imageItem);
      if (!imageUrl || !imageUrl.startsWith("data:image/")) {
        throw new Error("لم يرجع نموذج Nano Banana صورة صالحة.");
      }
      return imageUrl;
    },

    async split(imageDataUrl, { targets } = {}) {
      const source = parseDataUrl(imageDataUrl);
      const requested = Array.isArray(targets) && targets.length
        ? targets.slice(0, 4)
        : [
            { id: "background", label: "الخلفية المعزولة", instruction: "Return only the clean background environment with the main foreground subject and added elements cleanly removed and naturally reconstructed. Output PNG." },
            { id: "subject", label: "العنصر الرئيسي المعزول", instruction: "Extract only the primary foreground subject or focal landmark on a fully transparent RGBA PNG background with crisp edges and no backdrop." },
            { id: "accent", label: "الطبقة الرمزية / المضافة", instruction: "Extract only the symbolic added visual element (or primary foreground object) on a fully transparent RGBA PNG background ready for separate animation." },
          ];
      const layers = [];
      for (const layer of requested) {
        const body = await requestJson("/interactions", {
          body: {
            model: imageModel,
            store: false,
            input: [
              { type: "text", text: layer.instruction },
              { type: "image", ...source },
            ],
            response_format: { type: "image", mime_type: "image/png" },
          },
        });
        const imageItem = modelOutputItems(body).find((item) => item?.type === "image");
        const image = await readImageItem(imageItem);
        if (!image) throw new Error(`تعذّر استخراج الطبقة: ${layer.label}`);
        layers.push({ id: layer.id, label: layer.label, image });
      }
      return { layers };
    },

    async animate({
      prompt,
      image,
      lastFrame = null,
      duration = 6,
      aspectRatio = "9:16",
      resolution = "720p",
      previousInteractionId = "",
    }) {
      if (typeof prompt !== "string" || !prompt.trim()) {
        throw new Error("اكتب وصف الحركة المطلوبة للفيديو.");
      }
      if (!VALID_RATIOS.has(aspectRatio)) throw new Error("النسبة المدعومة للفيديو هي 9:16 أو 16:9.");
      if (!VALID_RESOLUTIONS.has(resolution)) throw new Error("الدقة المدعومة هي 360p أو 720p أو 1080p أو 4k.");
      const maxSeconds = lastFrame ? 10 : 15;
      const clampedDuration = Math.max(3, Math.min(maxSeconds, Math.round(Number(duration) || 6)));

      const inputParts = [];
      if (previousInteractionId) {
        inputParts.push({ type: "text", text: prompt.trim() });
      } else {
        const guidance = lastFrame
          ? "Animate a smooth continuous transition starting from the first attached image and ending cleanly on the second attached image. "
          : image
            ? "Use the attached image as the opening frame and preserve its architecture, colours, lighting, and subject identity faithfully. "
            : "";
        inputParts.push({ type: "text", text: guidance + prompt.trim() });
        if (image) inputParts.push({ type: "image", ...parseDataUrl(image) });
        if (lastFrame) inputParts.push({ type: "image", ...parseDataUrl(lastFrame) });
      }

      const payload = {
        model: videoModel,
        store: true,
        input: inputParts,
        response_format: {
          type: "video",
          delivery: "uri",
          duration: `${clampedDuration}s`,
          aspect_ratio: aspectRatio,
          resolution,
        },
      };
      if (previousInteractionId) payload.previous_interaction_id = previousInteractionId;

      const body = await requestJson("/interactions", { body: payload, timeoutMs: 300000 });
      if (body.status && body.status !== "completed") {
        throw new Error("لم يكتمل توليد الفيديو في Gemini Omni. أعد المحاولة.");
      }
      const videoItem = modelOutputItems(body).find((item) => item?.type === "video");
      if (!videoItem) throw new Error("لم يرجع Gemini Omni ملف فيديو في الاستجابة.");

      let bytes;
      if (typeof videoItem.data === "string" && videoItem.data.length > 0) {
        bytes = Buffer.from(videoItem.data, "base64");
      } else if (typeof videoItem.uri === "string") {
        bytes = await downloadFileBytes(videoItem.uri);
      } else {
        throw new Error("استجابة الفيديو لا تحتوي على بيانات أو رابط ملف صالح.");
      }

      return {
        bytes,
        mime: videoItem.mime_type || "video/mp4",
        interactionId: body.id || "",
        duration: clampedDuration,
        aspectRatio,
        resolution,
      };
    },
  };
}
