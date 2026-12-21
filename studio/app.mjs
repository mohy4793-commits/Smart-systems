import { overlaps, pixelBox, transparentBounds } from "./geometry.mjs";

const $ = (id) => document.getElementById(id);
const stageNames = {
  analyze: "قراءة المدخل",
  ideas: "لوحة الأفكار",
  proof: "قراءة المصغّر",
  review: "مراجعة الأفكار",
  deliver: "خطة الإخراج",
  complete: "الفكرة المعتمدة",
  rejected: "تقرير المراجعة",
};
const stages = ["analyze", "ideas", "proof", "review", "deliver"];
const ratings = {
  clarity: "وضوح", fit: "انتماء", meaning: "معنى", originality: "أصالة", feasibility: "تنفيذ", dignity: "كرامة",
};
let catalog, session, task, busy = false, activePhotos = [], resultUrl;
let thumbnailUrls = [];

function node(tag, value = "", className) {
  const element = document.createElement(tag);
  if (value) element.textContent = value;
  if (className) element.className = className;
  return element;
}

function details(title, children, open = false) {
  const block = node("details");
  block.open = open;
  block.append(node("summary", title), ...children);
  return block;
}

function list(values) {
  const ul = node("ul", "", "readings");
  for (const value of values) ul.append(node("li", value));
  return ul;
}

function message(id, text = "") {
  $(id).hidden = !text;
  $(id).textContent = text;
}

async function api(path, body, method = body === undefined ? "GET" : "POST") {
  const response = await fetch(path, {
    method,
    ...(body === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error);
  return result;
}

function setBusy(next) {
  busy = next;
  for (const id of ["start", "photos", "brief", "system", "photo-use", "run-live", "accept", "generate", "artwork", "close-session"]) {
    $(id).disabled = next;
  }
}

async function run(action, progress = "") {
  if (busy) return;
  message("error");
  message("status", progress);
  setBusy(true);
  try {
    await action();
  } catch (error) {
    message("error", error.message);
  } finally {
    message("status");
    setBusy(false);
  }
}

function fileAsData(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error("تعذّرت قراءة الملف."));
    reader.readAsDataURL(file);
  });
}

function referenceCards(refs) {
  const row = node("div", "", "ref-list");
  for (const ref of refs) {
    const a = node("a");
    a.href = "/api/references/" + ref.id;
    a.download = ref.path.split("/").at(-1);
    const img = node("img");
    img.src = a.href;
    img.alt = ref.label;
    a.append(img, node("span", ref.label));
    row.append(a);
  }
  return row;
}

function showAnalysis() {
  const section = $("analysis");
  section.replaceChildren();
  if (!session.analysis) return;
  const { analysis, route } = session;
  const role = route.overlay ? "تركيب طبقة فوق الأصل" : "إخراج جديد";
  const needs = node("div", "", "chip-row");
  for (const skill of route.skills) needs.append(node("span", skill.label, "chip"));
  const sightings = analysis.observations.map(({ id, source, where, visible }) =>
    `[${id}] ${source ? "صورة " + source : "النص"} · ${where} · ${visible}`);
  const readings = analysis.readings.map(({ reading, evidence, uncertainty }) =>
    `${reading} · دليل ${evidence.join("، ")} · ${uncertainty}`);
  const notes = [node("h4", "ما يظهر"), list(sightings), node("h4", "ما يحتمل أن يعنيه"), list(readings)];
  if (analysis.unknown.length) notes.push(node("h4", "معطيات ناقصة"), list(analysis.unknown));
  section.append(
    node("p", analysis.insight, "result"),
    node("p", analysis.goal + " · " + analysis.audience),
    node("p", `${route.system.label} · ${role} · ${route.reason}`, "fine"),
    needs, details("الأدلة والقراءات", notes),
    details("المراجع البصرية المختارة", [
      referenceCards(route.references),
      list(route.references.map(({ label, lesson }) => label + " · " + lesson)),
    ]),
  );
}

function showConcepts() {
  const section = $("concepts");
  section.replaceChildren();
  for (const entry of session.audit) {
    const cells = entry.board.ideas.map((idea) => {
      const review = entry.reviews.find(({ id }) => id === idea.id);
      return ideaCard(idea, review);
    });
    const approved = entry.reviews.filter(({ blocks }) => !blocks.length).length;
    section.append(details(`لوحة ${entry.attempt} · ${approved} من ${cells.length} اجتازت الفحص`, cells, session.stage === "rejected"));
  }
  const pending = session.board && !session.audit.some(({ attempt }) => attempt === session.attempt);
  if (pending && ["proof", "review"].includes(session.stage)) {
    section.append(details("مقترحات قيد المراجعة", session.board.ideas.map((idea) => ideaCard(idea))));
  }
}

function ideaCard(idea, review) {
  const card = node("article", "", "idea");
  if (review && !review.blocks.length) card.classList.add("approved");
  card.append(node("h4", idea.title), node("p", idea.scene), node("p", idea.meaning, "fine"));
  card.append(node("p", `${idea.mechanism} · دليل ${idea.evidence.join("، ")} · ${idea.adaptation}`, "fine"));
  if (review) {
    card.append(node("p", "قراءة المصغّر · " + review.literal));
    card.append(node("p", Object.entries(ratings).map(([key, label]) => label + " " + review[key]).join(" · ") +
      `  —  ${review.total}/30`, "fine"));
    card.append(node("p", review.reason + " · " + review.fix, "fine"));
    if (review.blocks.length) card.append(list(review.blocks));
  }
  return card;
}

function showDelivery() {
  const section = $("deliverable");
  section.replaceChildren();
  if (session.stage === "rejected") {
    section.append(node("p", "لم تجتز أي فكرة المراجعة بعد محاولتين. ستجد أسباب الرفض والتحسينات داخل اللوحتين.", "notice"));
  }
  if (!session.delivery) return;
  const { delivery, route } = session;
  const result = node("article", "", "result");
  result.append(node("h3", delivery.title), node("p", delivery.why), node("p", delivery.artDirection),
    node("p", delivery.placementNotes, "fine"));
  if (delivery.caption) result.append(node("p", delivery.caption));
  if (delivery.approvedCopy.length) result.append(details("النص المعتمد للتركيب", [list(delivery.approvedCopy)]));
  if (delivery.outputs.length) {
    result.append(details("مخرجات النظام", [list(delivery.outputs.map(({ name, specification }) => name + " · " + specification))]));
  }
  result.append(details("تطبيق المهارات", [list(delivery.skillChecks.map(({ id, decision, check }) => {
    const skill = route.skills.find((item) => item.id === id);
    return `${skill.label} · ${skill.book} · ${decision} · ${check}`;
  }))]));
  const prompt = node("p", delivery.prompt, "prompt");
  prompt.dir = "ltr";
  prompt.lang = "en";
  const copyPrompt = node("button", "نسخ برومبت التنفيذ", "quiet");
  copyPrompt.type = "button";
  copyPrompt.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(delivery.prompt);
      message("status", "نُسخ برومبت التنفيذ.");
    } catch {
      message("error", "تعذّر النسخ تلقائيًا. حدّد النص وانسخه يدويًا.");
    }
  });
  result.append(details("برومبت التنفيذ", [prompt, copyPrompt], true));
  section.append(result);
}

function showSession() {
  $("welcome").hidden = true;
  $("work").hidden = false;
  $("stage-title").textContent = stageNames[session.stage];
  $("report").hidden = !session.analysis;
  $("close-session").hidden = false;
  $("steps").replaceChildren(...stages.map((stage) => {
    const item = node("li", stageNames[stage]);
    if (stage === session.stage) item.setAttribute("aria-current", "step");
    return item;
  }));
  const ongoing = stages.includes(session.stage);
  $("controls").hidden = !ongoing;
  $("render").hidden = session.stage !== "complete";
  $("generate").hidden = !catalog.live;
  $("run-live").hidden = !catalog.live;
  $("live-note").textContent = catalog.live
    ? "التشغيل عبر API يرسل المدخلات والمراجع المختارة إلى OpenAI وقد يستهلك رصيد الحساب."
    : "التشغيل اليدوي يعمل دون مفتاح API.";
  if (session.delivery) {
    $("render-note").textContent = session.route.overlay
      ? "استخدم ملف PNG شفافًا للإضافة. يُركّب محليًا داخل المربع المعتمد وبأبعاد الأصل. راجع النتيجة قبل استخدامها."
      : "استخدم مولّد الصور أو حمّل الصورة الناتجة لمراجعتها وحفظها.";
  }
  showAnalysis();
  showConcepts();
  showDelivery();
}

async function showTask() {
  task = stages.includes(session.stage) ? await api("/api/sessions/" + session.id + "/task") : null;
  if (!task) return;
  $("task-text").value = [
    task.instructions,
    "المهمة الحالية · " + stageNames[task.stage],
    task.prompt,
    "أرجع كائن JSON واحدًا يطابق الصيغة التالية.",
    JSON.stringify(task.schema, null, 2),
  ].join("\n\n");
  const photoCount = ["review", "proof"].includes(task.stage) ? Math.min(activePhotos.length, 1) : activePhotos.length;
  const photos = activePhotos.slice(0, photoCount);
  const attachments = $("attachments");
  attachments.replaceChildren();
  if (photos.length) attachments.append(node("p", "ترتيب صور المهمة"), list(photos.map(({ name }) => name)));
  if (task.references.length) {
    attachments.append(node("p", "أرفق المراجع بعد صور المهمة وبالترتيب المعروض."), referenceCards(task.references));
  }
  $("manual-note").textContent = task.stage === "proof"
    ? "افتح محادثة جديدة لهذه المرحلة. أرفق الصورة الأولى إن وجدت والصق الطلب وحده، ثم ألصق JSON هنا."
    : "انسخ طلب المرحلة وأرفق الصور المبينة بالترتيب. الصق الاستجابة هنا لاستكمال سير العمل.";
}

async function advance(source, answer) {
  session = await api("/api/sessions/" + session.id + "/advance", {
    stage: session.stage, attempt: session.attempt, source, answer,
  });
  showSession();
  $("response").value = "";
  await showTask();
}

async function copyTask() {
  try {
    await navigator.clipboard.writeText($("task-text").value);
    message("status", "نُسخ طلب المرحلة.");
  } catch {
    $("prompt-preview").open = true;
    $("task-text").focus();
    $("task-text").select();
  }
}

function programmaticDownload(blob, filename) {
  const link = node("a");
  const url = URL.createObjectURL(blob);
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function loadImage(source) {
  const img = new Image();
  img.src = source;
  return img.decode().then(() => img);
}

function canvasFor(image) {
  const canvas = node("canvas");
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  if (canvas.width * canvas.height > 40000000) throw new Error("تجاوزت الصورة 40 مليون بكسل.");
  return canvas;
}

function canvasBlob(canvas) {
  return new Promise((resolve, reject) => canvas.toBlob((blob) =>
    blob ? resolve(blob) : reject(new Error("تعذّر تصدير PNG.")), "image/png"));
}

async function compose(artwork) {
  const asset = canvasFor(artwork);
  const assetContext = asset.getContext("2d", { willReadFrequently: true });
  assetContext.drawImage(artwork, 0, 0);
  const rgba = assetContext.getImageData(0, 0, asset.width, asset.height).data;
  const bounds = transparentBounds(rgba, asset.width, asset.height);
  if (!bounds) throw new Error("ارفع طبقة تحتوي عنصرًا مرئيًا ومساحة شفافة.");
  const url = URL.createObjectURL(activePhotos[0]);
  try {
    const original = await loadImage(url);
    const canvas = canvasFor(original);
    const target = pixelBox(session.winner.placement, canvas.width, canvas.height);
    const protectedAreas = session.analysis.protected.map(({ box }) => pixelBox(box, canvas.width, canvas.height, true));
    if (target.w < 1 || target.h < 1 || protectedAreas.some((area) => overlaps(area, target))) {
      throw new Error("مربع التركيب يتداخل مع الحماية على مقاس الصورة الفعلي.");
    }
    const context = canvas.getContext("2d");
    context.drawImage(original, 0, 0);
    const scale = Math.min(target.w / bounds.w, target.h / bounds.h);
    const width = bounds.w * scale;
    const height = bounds.h * scale;
    const x = target.x + (target.w - width) / 2;
    const y = target.y + (target.h - height) / 2;
    context.save();
    context.beginPath();
    context.rect(target.x, target.y, target.w, target.h);
    context.clip();
    context.drawImage(artwork, bounds.x, bounds.y, bounds.w, bounds.h, x, y, width, height);
    context.restore();
    canvas.setAttribute("aria-label", "الصورة الأصلية وطبقة التصميم بعد التركيب");
    return { visual: canvas, blob: await canvasBlob(canvas), size: `${canvas.width} × ${canvas.height}` };
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function showImage(blob) {
  if (blob.type !== "image/png" || blob.size > 24 * 1024 * 1024) throw new Error("استخدم PNG بحجم أقصاه 24 ميغابايت.");
  const local = URL.createObjectURL(blob);
  try {
    const picture = await loadImage(local);
    const result = session.route.overlay
      ? await compose(picture)
      : { visual: picture, blob, size: `${picture.naturalWidth} × ${picture.naturalHeight}` };
    if (resultUrl) URL.revokeObjectURL(resultUrl);
    resultUrl = URL.createObjectURL(result.blob);
    if (!session.route.overlay) {
      result.visual.src = resultUrl;
      result.visual.alt = session.delivery.title;
    }
    $("preview").replaceChildren(result.visual);
    $("download").href = resultUrl;
    $("download").hidden = false;
    $("render-result").textContent = "PNG جاهز · " + result.size;
  } finally {
    URL.revokeObjectURL(local);
  }
}

$("photos").addEventListener("change", () => {
  thumbnailUrls.forEach((url) => URL.revokeObjectURL(url));
  thumbnailUrls = [];
  $("photo-strip").replaceChildren();
  for (const file of [...$("photos").files].slice(0, 3)) {
    const url = URL.createObjectURL(file);
    thumbnailUrls.push(url);
    const img = node("img");
    img.src = url;
    img.alt = file.name;
    $("photo-strip").append(img);
  }
});

$("intake").addEventListener("submit", (event) => {
  event.preventDefault();
  run(async () => {
    const photos = [...$("photos").files];
    if (photos.length > 3 || photos.some((file) => file.size > 8 * 1024 * 1024)) {
      throw new Error("اختر حتى ثلاث صور، كل صورة بحجم أقصاه 8 ميغابايت.");
    }
    const previous = session;
    session = await api("/api/sessions", {
      brief: $("brief").value, systemId: $("system").value, photoUse: $("photo-use").value,
      photos: await Promise.all(photos.map(fileAsData)),
    });
    if (previous) await api("/api/sessions/" + previous.id, undefined, "DELETE");
    activePhotos = photos;
    if (resultUrl) URL.revokeObjectURL(resultUrl);
    resultUrl = undefined;
    $("preview").replaceChildren();
    $("response").value = "";
    $("download").hidden = true;
    $("render-result").textContent = "";
    $("artwork").value = "";
    showSession();
    await showTask();
    $("stage-title").focus();
  });
});

$("copy").addEventListener("click", copyTask);
$("accept").addEventListener("click", () => run(async () => {
  const pasted = $("response").value.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  let answer;
  try {
    answer = JSON.parse(pasted);
  } catch {
    throw new Error("الصق استجابة JSON كاملة.");
  }
  await advance("manual", answer);
  $("stage-title").focus();
}));
$("run-live").addEventListener("click", () => run(async () => {
  while (stages.includes(session.stage)) {
    message("status", stageNames[session.stage] + " قيد التشغيل");
    await advance("live");
  }
  $("stage-title").focus();
}));
$("report").addEventListener("click", () => {
  programmaticDownload(new Blob([JSON.stringify(session, null, 2)], { type: "application/json" }), "smart-systems-report.json");
});
$("close-session").addEventListener("click", () => run(async () => {
  if (session) {
    try {
      await api("/api/sessions/" + session.id, undefined, "DELETE");
    } catch {
      // Session may have expired already; still reset local view.
    }
  }
  session = undefined;
  task = undefined;
  activePhotos = [];
  if (resultUrl) URL.revokeObjectURL(resultUrl);
  resultUrl = undefined;
  $("preview").replaceChildren();
  $("analysis").replaceChildren();
  $("concepts").replaceChildren();
  $("deliverable").replaceChildren();
  $("response").value = "";
  $("download").hidden = true;
  $("render-result").textContent = "";
  $("artwork").value = "";
  $("close-session").hidden = true;
  $("report").hidden = true;
  $("work").hidden = true;
  $("welcome").hidden = false;
  $("brief").focus();
}));
$("generate").addEventListener("click", () => run(async () => {
  const { image } = await api("/api/sessions/" + session.id + "/render", { confirm: true });
  const bytes = Uint8Array.from(atob(image.split(",")[1]), (letter) => letter.charCodeAt(0));
  await showImage(new Blob([bytes], { type: "image/png" }));
}, "توليد الصورة جارٍ"));
$("artwork").addEventListener("change", () => run(async () => {
  const [file] = $("artwork").files;
  if (file) await showImage(file);
}));

try {
  catalog = await api("/api/catalog");
  $("library-info").textContent = `${catalog.systems.length} نظامًا · ${catalog.references} مرجعًا بصريًا`;
  for (const [family, label] of Object.entries(catalog.families)) {
    const group = node("optgroup");
    group.label = label;
    for (const system of catalog.systems.filter((entry) => entry.family === family)) {
      const option = node("option", system.label);
      option.value = system.id;
      group.append(option);
    }
    $("system").append(group);
  }
} catch (error) {
  $("start").disabled = true;
  message("error", "تعذّر تحميل مكتبة الاستوديو. " + error.message);
}
