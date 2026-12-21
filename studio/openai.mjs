export function openAIProvider({
  key = process.env.OPENAI_API_KEY,
  model = process.env.STUDIO_MODEL || "gpt-6.2-sol",
  imageModel = process.env.STUDIO_IMAGE_MODEL || "gpt-image-2.6-flare",
  fetcher = fetch,
} = {}) {
  async function post(path, body) {
    if (!key) throw new Error("اضبط OPENAI_API_KEY قبل تشغيل الاتصال البرمجي.");
    const response = await fetcher("https://api.openai.com/v1/" + path, {
      method: "POST",
      headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(240000),
    });
    if (!response.ok) {
      throw new Error(`تعذّر اتصال نموذج OpenAI (HTTP ${response.status}). تحقق من صلاحيات النموذج أو استخدم الوضع اليدوي.`);
    }
    return response.json();
  }

  return {
    name: "openai",
    available: Boolean(key),
    model,
    imageModel,
    async respond(task, session, library) {
      const photos = ["proof", "review"].includes(task.stage) ? session.photos.slice(0, 1) : session.photos;
      const visualInputs = task.references.map(({ id }) => {
        const { mime, bytes } = library.visuals.get(id);
        return "data:" + mime + ";base64," + bytes.toString("base64");
      });
      const body = await post("responses", {
        model, store: false, instructions: task.instructions,
        input: [{ role: "user", content: [
          { type: "input_text", text: task.prompt },
          ...[...photos, ...visualInputs].map((image_url) => ({ type: "input_image", image_url, detail: "high" })),
        ] }],
        text: { format: { type: "json_schema", name: "studio_" + task.stage, schema: task.schema, strict: true } },
        max_output_tokens: 12000,
      });
      const content = (body.output ?? []).filter(({ type }) => type === "message").flatMap((message) => message.content ?? []);
      if (content.some(({ type }) => type === "refusal")) {
        throw new Error("تعذّر إكمال هذه المرحلة مع النموذج. راجع المدخلات واستخدم معالجة بصرية ملائمة.");
      }
      if (body.status !== "completed") throw new Error("توقفت الاستجابة قبل اكتمال المرحلة. أعد المحاولة.");
      const answer = content.filter(({ type }) => type === "output_text").map(({ text }) => text).join("");
      try {
        return JSON.parse(answer);
      } catch {
        throw new Error("لم يرجع النموذج نتيجة قابلة للقراءة. أعد المحاولة أو استخدم الإدخال اليدوي.");
      }
    },
    async render(session) {
      const overlay = session.route.overlay;
      const direction = overlay
        ? "Isolated artwork only. Fully transparent negative space and margins. No photograph, backdrop, people, letters, or frame."
        : "One finished artwork. Preserve clearly reserved space for approved typography when applicable.";
      const body = await post("images/generations", {
        model: imageModel, prompt: session.delivery.prompt + "\n" + direction,
        size: overlay ? "auto" : "1024x1536", background: overlay ? "transparent" : "opaque",
        output_format: "png", n: 1,
      });
      const bytes = body.data?.[0]?.b64_json;
      if (typeof bytes !== "string" || !bytes.startsWith("iVBORw0KGgo")) throw new Error("لم يرجع المولّد ملف PNG.");
      return "data:image/png;base64," + bytes;
    },
  };
}
