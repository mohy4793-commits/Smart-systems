import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { familyLabels, mechanisms, references, skills, systems } from "./catalog.mjs";
import { overlaps, validBox } from "./geometry.mjs";
import { schemas, validateShape } from "./schemas.mjs";

const systemById = new Map(systems.map((system) => [system.id, system]));
const refById = new Map(references.map((ref) => [ref.id, ref]));
const sourceUrl = (file) => new URL("../" + file, import.meta.url);
const readSource = (file) => readFile(sourceUrl(file), "utf8");
const unique = (values) => new Set(values).size === values.length;
const filled = (value) => value.trim().length > 0;
const requireValue = (condition, message) => { if (!condition) throw new Error(message); };
const normalized = (value) => value.toLowerCase().normalize("NFKC").replace(/[^\p{L}\p{N}]+/gu, "");

const additionalOutputs = {
  s14: ["المادة", "الحال", "الموقف", "الملصق"],
  s16: ["سجل الحقائق", "الزاوية التحريرية", "الاتجاه الأول", "الاتجاه الثاني", "الاتجاه الثالث"],
  s17a: ["المعالجة الأولى", "المعالجة الثانية", "المعالجة الثالثة"],
  s17b: ["الاتجاه الأول", "الاتجاه الثاني", "الاتجاه الثالث"],
  "s18-director": ["عُدّة الهوية", "الاتجاه الأول", "الاتجاه الثاني", "الاتجاه الثالث", "خريطة التصميم"],
  "s18-campaign": ["الوعد ودليله", "الاتجاه الأول", "الاتجاه الثاني", "الاتجاه الثالث"],
  "s18-voice": ["لوحة الألوان", "خريطة التصميم", "النص المعتمد"],
};

const s16ChaptersByStage = {
  ideas: new Set([0, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]),
  deliver: new Set([0, 10, 11, 13, 15, 16, 17, 21]),
};

export function selectS16Chapters(source, stage) {
  const allowed = s16ChaptersByStage[stage] ?? s16ChaptersByStage.ideas;
  return source
    .split(/(?=^# PART \d+ — )/m)
    .filter((chapter) => {
      const match = /^# PART (\d+) — /.exec(chapter);
      return match && allowed.has(Number(match[1]));
    })
    .join("\n")
    .trim();
}

const familyNeeds = {
  "03-text": ["color"],
  "04-maps": ["wayfinding"],
  "06-real-estate": ["color", "type"],
};
const scoreNames = ["clarity", "fit", "meaning", "originality", "feasibility", "dignity"];
export const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
export const steps = ["analyze", "ideas", "proof", "review", "deliver"];

function detectImageMime(bytes) {
  if (bytes.length >= 8 && bytes.subarray(0, 8).toString("hex") === "89504e470d0a1a0a") return "image/png";
  if (bytes.length >= 3 && bytes.subarray(0, 3).toString("hex") === "ffd8ff") return "image/jpeg";
  if (bytes.length >= 12 && bytes.subarray(0, 4).toString("ascii") === "RIFF" && bytes.subarray(8, 12).toString("ascii") === "WEBP") {
    return "image/webp";
  }
  return null;
}

export function decodeImage(image) {
  const maxEncoded = Math.ceil(MAX_IMAGE_BYTES / 3) * 4;
  requireValue(typeof image === "string" && image.length <= maxEncoded + 32, "الحد الأقصى لكل صورة 8 ميغابايت.");
  const match = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(image);
  requireValue(match && match[2].length % 4 === 0, "أرفق صورة PNG أو JPEG أو WebP.");
  const bytes = Buffer.from(match[2], "base64");
  requireValue(bytes.length <= MAX_IMAGE_BYTES, "الحد الأقصى لكل صورة 8 ميغابايت.");
  const detected = detectImageMime(bytes);
  requireValue(detected !== null, "ملف الصورة لا يطابق صيغته.");
  return `data:${detected};base64,${match[2]}`;
}

export function buildMotionPrompt(session) {
  if (!session?.delivery) return "";
  const base = session.delivery.prompt || "";
  const title = session.delivery.title || "";
  return [
    "One continuous, subtle 6-second shot animating this finished visual without cutting or altering the core architecture or identity.",
    title ? `Concept focus: ${title}.` : "",
    "Keep the camera steady with a slow, natural atmospheric motion (gentle light shift, drifting mist or wind, and one subtle physical movement of the hero element).",
    "Natural ambient sound only; no speech, no added text, no logos, no sudden scene transitions.",
    base ? `Visual context: ${base}` : "",
  ].filter(Boolean).join(" ");
}

export async function loadLibrary() {
  const files = new Set(["studio/INSTRUCTIONS.md", ...systems.flatMap(({ file, project }) => project ? [file, project] : [file]),
    ...skills.map((skill) => skill.file)]);
  const text = new Map(await Promise.all([...files].map(async (file) => [file, await readSource(file)])));
  const visuals = new Map(await Promise.all(references.map(async ({ id, path }) => {
    const extension = path.split(".").at(-1);
    const mime = "image/" + (extension === "jpeg" ? "jpeg" : extension);
    return [id, { mime, bytes: await readFile(sourceUrl(path)) }];
  })));
  return { text, visuals };
}

export function newSession(input) {
  requireValue(input && typeof input === "object", "مدخلات المهمة غير صالحة.");
  const { brief = "", systemId = "", photoUse = "auto", photos = [] } = input;
  requireValue(typeof brief === "string" && brief.length <= 12000, "الحد الأقصى للنص 12000 حرف.");
  requireValue(systemId === "" || systemById.has(systemId), "اختر نظامًا متاحًا.");
  requireValue(["auto", "original", "reference"].includes(photoUse), "اختر طريقة استخدام الصورة.");
  requireValue(Array.isArray(photos) && photos.length <= 3, "يمكن إرفاق ثلاث صور.");
  requireValue(filled(brief) || photos.length > 0, "أرفق صورة أو صف المهمة.");
  requireValue(photos.length || (!systemById.get(systemId)?.image && photoUse !== "original"), "هذا المسار يحتاج صورة.");
  return {
    id: randomUUID(), brief: brief.trim(), systemId, photoUse, photos: photos.map(decodeImage),
    stage: "analyze", attempt: 1, exclusions: [], audit: [], busy: false,
  };
}

function route(session, analysis) {
  const suggested = systemById.get(analysis.system);
  const validSuggestion = !suggested.image || session.photos.length;
  const system = systemById.get(session.systemId) ?? (validSuggestion ? suggested : systemById.get("s08"));
  const overlay = session.photos.length > 0 && (session.photoUse === "original" ||
    (system.image && system.family === "02-photo"));
  const needs = new Set(["composition", ...analysis.needs, ...(familyNeeds[system.family] ?? [])]);
  const selectedSkills = skills.filter((skill) => needs.has(skill.need));
  const suitable = references.filter((ref) => ref.families.includes(system.family));
  const preferred = analysis.references.map((id) => refById.get(id)).filter((ref) => suitable.includes(ref));
  const selectedRefs = [...new Set([...preferred, ...suitable])].slice(0, 2);
  const reason = session.systemId ? "النظام الذي اخترته." : validSuggestion ? analysis.routingReason :
    "اقتُرح نظام يحتاج صورة. اختير نظام الصورة المحسوسة للمدخل النصي.";
  return { system, reason, overlay, skills: selectedSkills, references: selectedRefs };
}

function checkObservations(result, session) {
  requireValue(result.observations.length >= 2 && result.observations.length <= 12, "يلزم تسجيل ملاحظتين إلى 12 ملاحظة.");
  requireValue(unique(result.observations.map((observation) => observation.id)), "معرّفات الملاحظات يجب أن تكون مختلفة.");
  requireValue(result.observations.every(({ source, where, visible }) =>
    source <= session.photos.length && (source > 0 || filled(session.brief)) && filled(where) && filled(visible)),
  "اربط كل ملاحظة بصورة موجودة أو بموضع في النص.");
  if (session.photos.length) {
    requireValue(result.observations.some(({ source }) => source === 1), "يلزم تحليل الصورة الأولى.");
    requireValue(!result.peopleInOriginal || result.protected.length, "عيّن حدود الأشخاص الظاهرين في الصورة الأولى.");
  } else {
    requireValue(!result.peopleInOriginal && !result.protected.length, "لا توجد صورة أصلية لتحديد مناطق حمايتها.");
  }
  requireValue(result.protected.every(({ label, box }) => filled(label) && validBox(box)), "حدود الحماية خارج الصورة.");
  requireValue(result.readings.length >= 2 && result.readings.length <= 6, "سجّل قراءتين ممكنتين مع دليل وحدود الاستنتاج.");
  for (const { evidence, reading, uncertainty } of result.readings) {
    checkEvidence(evidence, result.observations, 1);
    requireValue(filled(reading) && filled(uncertainty), "أضف قراءة وحدودًا واضحة للاستنتاج.");
  }
  requireValue([result.insight, result.goal, result.audience, result.routingReason].every(filled), "أكمل البصيرة والغرض والجمهور وسبب اختيار النظام.");
}

function checkEvidence(ids, observations, minimum) {
  requireValue(ids.length >= minimum && unique(ids) && ids.every((id) => observations.some((item) => item.id === id)),
    "استعمل معرّفات مختلفة من سجل الملاحظات.");
}

function checkIdeas(result, session) {
  const { system, overlay, references: routeRefs } = session.route;
  requireValue(result.ideas.length === system.count, `يلزم تقديم ${system.count} أفكار.`);
  requireValue(new Set(result.ideas.map(({ mechanism }) => mechanism)).size >= system.mechanisms,
    `يلزم استخدام ${system.mechanisms} آليات بصرية مختلفة على الأقل.`);
  for (const key of ["id", "title", "action", "scene"]) {
    const values = result.ideas.map((idea) => typeof idea[key] === "string" ? normalized(idea[key]) : idea[key]);
    requireValue(unique(values) && values.every(Boolean), "اللوحة تتضمن أفكارًا مكررة أو حقولًا ناقصة.");
  }
  for (const idea of result.ideas) {
    checkEvidence(idea.evidence, session.analysis.observations, 2);
    requireValue(routeRefs.some((ref) => ref.id === idea.reference), "استعمل مرجعًا من المراجع المختارة لهذه المهمة.");
    requireValue([idea.meaning, idea.adaptation, idea.risk].every(filled), "بيّن معنى الفكرة وما تعلمته من المرجع وخطر التنفيذ.");
    requireValue(overlay ? validBox(idea.placement) : idea.placement === null,
      "حدّد موضعًا داخل الصورة الأصلية عند تركيب طبقة فقط.");
  }
}

function coverIdeas(items, session) {
  requireValue(items.length === session.board.ideas.length && unique(items.map(({ id }) => id)) &&
    items.every(({ id }) => session.board.ideas.some((idea) => idea.id === id)), "أرسل نتيجة منفصلة لكل فكرة في اللوحة.");
}

function evaluate(session, reviews) {
  return reviews.map((review) => {
    const idea = session.board.ideas.find(({ id }) => id === review.id);
    const proof = session.proof.reads.find(({ id }) => id === review.id);
    const total = scoreNames.reduce((sum, score) => sum + review[score], 0);
    const blocks = [];
    if (review.needsCaption || !proof.seesAction || !proof.readsSmall) blocks.push("الفعل غير مقروء وحده بحجم صغير.");
    if (!review.grounded) blocks.push("الفكرة تحتاج معلومة أو واقعة غير مؤكدة.");
    if (review.dignity < 5 && (session.analysis.peopleInOriginal || session.route.system.id === "s09")) blocks.push("الكرامة غير مستوفاة.");
    if (session.route.overlay && session.analysis.protected.some(({ box }) => overlaps(idea.placement, box))) {
      blocks.push("الطبقة تتقاطع مع منطقة محمية.");
    }
    const clarity = session.route.system.id === "s09" ? 5 : 4;
    if (review.clarity < clarity || review.fit < 4 || review.meaning < 4 || review.feasibility < 4 ||
        review.originality < 3 || review.dignity < 4 || total < 24) blocks.push("الدرجات دون حد التنفيذ.");
    return { ...review, total, blocks, literal: proof.literal };
  }).sort((a, b) => a.blocks.length - b.blocks.length || b.total - a.total ||
    b.clarity - a.clarity || b.originality - a.originality || a.id - b.id);
}

export function acceptStep(session, answer) {
  const stage = session.stage;
  requireValue(steps.includes(stage), "انتهت هذه المهمة.");
  validateShape(answer, schemas[stage]);
  switch (stage) {
    case "analyze":
      checkObservations(answer, session);
      session.route = route(session, answer);
      session.analysis = answer;
      session.stage = "ideas";
      break;
    case "ideas":
      checkIdeas(answer, session);
      session.board = answer;
      session.stage = "proof";
      break;
    case "proof":
      coverIdeas(answer.reads, session);
      requireValue(answer.reads.every(({ literal }) => filled(literal)), "اكتب قراءة حرفية لكل فكرة.");
      session.proof = answer;
      session.stage = "review";
      break;
    case "review": {
      coverIdeas(answer.reviews, session);
      requireValue(answer.reviews.every(({ reason, fix }) => filled(reason) && filled(fix)), "علّل كل نتيجة وحدّد تحسينًا.");
      const evaluated = evaluate(session, answer.reviews);
      session.audit.push({ attempt: session.attempt, board: session.board, reviews: evaluated });
      const winner = evaluated.find((review) => review.blocks.length === 0);
      if (winner) {
        session.winner = session.board.ideas.find(({ id }) => id === winner.id);
        session.stage = "deliver";
      } else if (session.attempt === 1) {
        session.exclusions = evaluated.map(({ id, blocks, fix }) => ({
          scene: session.board.ideas.find((idea) => idea.id === id).scene, blocks, fix,
        }));
        session.attempt++;
        session.stage = "ideas";
      } else {
        session.stage = "rejected";
      }
      break;
    }
    case "deliver": {
      const needingChecks = session.route.skills.map(({ id }) => id);
      requireValue(answer.skillChecks.length === needingChecks.length && unique(answer.skillChecks.map(({ id }) => id)) &&
        answer.skillChecks.every(({ id, decision, check }) => needingChecks.includes(id) && filled(decision) && filled(check)),
      "أضف قرارًا وفحصًا لكل مهارة مستخدمة.");
      const neededOutputs = additionalOutputs[session.route.system.id] ?? [];
      requireValue(neededOutputs.every((name) => answer.outputs.some((entry) => entry.name === name && filled(entry.specification))),
        "أكمل المخرجات المسماة في تعليمات النظام.");
      requireValue([answer.title, answer.why, answer.artDirection, answer.placementNotes, answer.prompt].every(filled),
        "أكمل وصف التنفيذ وبرومبت التوليد.");
      session.delivery = answer;
      session.stage = "complete";
      break;
    }
  }
}

const format = (data) => JSON.stringify(data, null, 2);

function stagePrompt(session, library) {
  const { stage, analysis, route: selected, winner } = session;
  if (stage === "analyze") {
    const input = {
      brief: session.brief, imageCount: session.photos.length, photoUse: session.photoUse,
      requestedSystem: session.systemId || "auto",
      systems: systems.map(({ id, label, family, image, delivery }) => ({
        id, label, family: familyLabels[family], requiresPhoto: image, output: delivery,
      })),
      skills: skills.map(({ need, job }) => ({ need, job })),
      references: references.map(({ id, label, families, lesson }) => ({ id, label, families, lesson })),
    };
    return `اقرأ المهمة والمرفقات. اربط كل ملاحظة بموضع واضح، source=0 للنص و1 إلى 3 للصور حسب ترتيبها.
أعط ملاحظتين على الأقل وقراءتين محتملتين. فرّق الغرض الذي صرّح به المستخدم عن الغرض المقترح.
اجعل unknown للأسئلة والحقائق الناقصة. استخرج التناقض أو العلاقة التي يمكن تحويلها إلى فعل بصري.
الصورة الأولى هي الأصل المحتمل. إذا ظهر شخص، عيّن نطاق جسمه كاملًا مع هامش للحماية. عيّن النص والشعار والأشياء الجوهرية أيضا.
كل إحداثي من 0 إلى 1000، والصفر أعلى اليسار. اقترح نظامًا ومهارات ومراجع بحسب الحاجة الفعلية.

${format(input)}`;
  }

  if (stage === "proof") {
    const scenes = session.board.ideas.map(({ id, scene, placement }) => ({ id, scene, placement }));
    return `مهمة قراءة مستقلة. تخيّل المشهد في مصغّر بعرض 240 بكسل. تجاهل أي نص مكتوب في المشهد.
لكل مشهد اذكر الأشياء والفعل الذي يمكن رؤيته فعلًا في جملة حرفية واحدة. إذا بقي شكل أو لون دون فعل مقروء، اجعل seesAction=false.
لا تخمّن الهدف من المشهد. الصورة الأصلية أول مرفق إن وجدت.

${format(scenes)}`;
  }

  const selectedInputs = {
    brief: session.brief, analysis, systemId: selected.system.id, overlay: selected.overlay,
  };
  if (stage === "review") {
    return `راجع مستقلاً علاقة القراءة الحرفية بكل فكرة. readsSmall يقيس بقاء الفعل في المصغّر.
clarity: من 1 لعنصر غير مقروء إلى 5 لفعل يُقرأ فورًا بلا عنوان.
fit: من 1 لفكرة عامة قابلة للنقل لأي مشهد إلى 5 لفكرة تعتمد على تفاصيل المدخل.
meaning: من 1 لتعارض المعنى إلى 5 لعلاقة بصرية تنقل الغرض فعلًا.
originality: من 1 لكليشيه جاهز إلى 5 لبناء مفاجئ صالح لهذا الطلب.
feasibility: من 1 لموضع أو مادة لا يمكن ضبطها إلى 5 لتنفيذ معلوم العناصر والحدود.
dignity: من 1 لاختزال الإنسان إلى 5 لاحترامه وترك سماته وسياقه سليمين.
اجعل grounded=false إذا احتاج نجاح الفكرة واقعة غير مؤكدة أو سهّل الخلط مع توثيق حقيقي.
اذكر سببًا وتحسينًا محددًا لكل نتيجة. ارفض أصحاب الدرجات العالية الذين لا تحمل صورتهم الرسالة.

${format({ ...selectedInputs, board: session.board, blindReading: session.proof })}`;
  }

  const knowledge = selected.system.id === "s16"
    ? selectS16Chapters(library.text.get(selected.system.file), stage)
    : library.text.get(selected.system.file);
  const info = {
    ...selectedInputs,
    skills: selected.skills.map(({ id, job }) => ({ id, job })),
    references: selected.references.map(({ id, label, lesson }, index) => ({
      id, label, lesson, attachment: session.photos.length + index + 1,
    })),
  };
  const docs = [[selected.system.file, knowledge]];
  if (selected.system.project) docs.push([selected.system.project, library.text.get(selected.system.project)]);
  for (const { file } of selected.skills) docs.push([file, library.text.get(file)]);
  const libraryText = docs.map(([file, source]) => `\n--- مادة مرجعية ${file} ---\n${source}\n--- نهاية المادة ---`).join("\n");

  if (stage === "ideas") {
    const { count, mechanisms: minimum } = selected.system;
    return `استعمل المرفقات ومواد المعرفة بوصفها مرجعًا لتأليف أفكار هذه المهمة.
اقترح ${count} أفكار من ${minimum} آليات مختلفة على الأقل: ${mechanisms.join("، ")}.
اكتب الحلول المتوقعة لتتجنبها. لكل فكرة مشهد مرئي وفعل واحد مختلفان فعليًا عن سائر الأفكار.
اربطها بمعرّفين من سجل الملاحظات. في adaptation صف ما رأيته في المرجع، وما الذي نقلته إلى المعالجة الجديدة.
أبق scene وصفًا حرفيًا للفعل من دون نتيجة مقصودة أو عناوين. الخانة meaning للتفسير.
${selected.overlay ? "ضع كل إضافة في مربع على الصورة الأولى، واجعل الإحداثيات بين 0 و1000 بدءًا من أعلى اليسار. لا تتداخل مع أي منطقة حماية." : "اجعل placement=null، لأن المطلوب عمل جديد."}
${selected.system.delivery}

${format({ ...info, priorFailures: session.exclusions })}
${libraryText}`;
  }

  return `جهّز الفكرة الفائزة للإنتاج. اذكر لماذا اجتازت الفحص وأعط وصفًا عمليًا للمقياس والترتيب والإضاءة والملمس.
أخرج قرارًا وإجراء تحقق لكل مهارة مختارة. اجعل caption نصًا مرافقًا اختياريًا، وapprovedCopy نصوصًا حرفية ذكرها المستخدم فقط.
${selected.overlay ? "اكتب prompt بالإنجليزية لتوليد الإضافة وحدها مع الظل الخاص بها، معزولة على شفافية وبهوامش. صف زاوية الإضاءة والمنظور. لا تطلب مشهدًا خلفها أو أشخاصًا أو نصًا. لا تغيّر الموضع الذي اجتاز المراجعة." : "اكتب prompt بالإنجليزية لصورة كاملة. عند وجود نص معتمد، احجز له موضعًا فارغًا وفق الشبكة. ضع مواصفات الحروف خارج البرومبت."}
${selected.system.delivery}
أسماء المخرجات الملزمة: ${(additionalOutputs[selected.system.id] ?? []).join("، ") || "المرئي الرئيسي"}.

${format({ ...info, winner, review: session.audit.at(-1).reviews.find(({ id }) => id === winner.id) })}
${libraryText}`;
}

export function getTask(session, library) {
  if (!steps.includes(session.stage)) return null;
  const useRefs = ["ideas", "deliver"].includes(session.stage);
  const refs = useRefs ? session.route.references : [];
  return {
    stage: session.stage, instructions: library.text.get("studio/INSTRUCTIONS.md"),
    prompt: stagePrompt(session, library), schema: schemas[session.stage], references: refs,
  };
}

export function publicSession(session) {
  return {
    id: session.id, stage: session.stage, attempt: session.attempt, analysis: session.analysis,
    route: session.route, board: session.board, proof: session.proof, audit: session.audit,
    winner: session.winner, delivery: session.delivery, motionPrompt: buildMotionPrompt(session),
  };
}
