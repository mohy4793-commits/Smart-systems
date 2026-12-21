import assert from "node:assert/strict";
import { once } from "node:events";
import { readdir } from "node:fs/promises";
import { test } from "node:test";
import { acceptStep, getTask, loadLibrary, newSession, selectS16Chapters } from "./engine.mjs";
import { mechanisms, references, skills, systems } from "./catalog.mjs";
import { overlaps, pixelBox, transparentBounds } from "./geometry.mjs";
import { openAIProvider } from "./openai.mjs";
import { makeStudio } from "./server.mjs";

const png = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACklEQVR42mNgAAIAAAUAAen63NgAAAAASUVORK5CYII=";
const library = await loadLibrary();
const box = { x: 65, y: 680, w: 240, h: 140 };
const personBox = { x: 400, y: 150, w: 190, h: 720 };

function analysis() {
  return {
    observations: [
      { id: 1, source: 1, where: "أمام منتصف الصورة", visible: "طفلة تنظر إلى اليسار" },
      { id: 2, source: 1, where: "الأرض أسفل الصورة", visible: "حجارة يصعب تتبّع مسار بينها" },
      { id: 3, source: 1, where: "الجهة اليسرى", visible: "مساحة خالية تمتد مع اتجاه النظرة" },
    ],
    readings: [
      { reading: "قد تحمل النظرة العين إلى المساحة الخالية", evidence: [1, 3], uncertainty: "سبب النظرة غير معروف" },
      { reading: "اختلاف الملمس يبرز موضع الوقوف", evidence: [1, 2], uncertainty: "وجهة المشي غير معروفة" },
    ],
    unknown: ["المكان", "سبب وجود الطفلة"],
    insight: "خطّ النظرة يصل مساحة الحصى بجسم الطفلة.",
    goal: "اقتراح بصري عن مساحة للعب.",
    audience: "الجمهور العام",
    system: "s09", routingReason: "طلب تدخل على صورة إنسانية.", needs: ["color"],
    references: ["wall-distance", "single-color"], peopleInOriginal: true,
    protected: [{ label: "الطفلة كاملة", box: personBox }],
  };
}

function board(session) {
  return {
    expected: ["قلب وردي", "مربع وردي على الحصى"],
    ideas: Array.from({ length: session.route.system.count }, (_, index) => ({
      id: index + 1,
      title: ["زمن القفزة", "مسار الكرة", "قدم وخط", "لعبة الحصى", "حدود اللعب", "ممر مضاء", "رقعة وردية", "حبل لعبة"][index] ?? "اتجاه " + index,
      mechanism: mechanisms[index],
      action: "اختبار فعل مرئي " + index,
      scene: index === 6 ? "مربع وردي ساكن فوق الحصى" : "اختبار مشهد مرئي " + index,
      meaning: "مساحة مأمونة للحركة.",
      evidence: session.analysis.observations.slice(-2).map(({ id }) => id),
      reference: session.route.references[0].id,
      adaptation: "نقل العلاقة بين العائق والمسار الذي تقرؤه العين.",
      risk: "تضيع حدود الفعل في التكوين.",
      placement: session.route.overlay ? index === 2 ? personBox : box : null,
    })),
  };
}

function proof(session) {
  return { reads: session.board.ideas.map(({ id }) => ({
    id, literal: id === 7 ? "أرى مربعًا ورديًا فوق الحصى." : "أرى فعلًا مرئيًا في المشهد.",
    seesAction: id !== 7, readsSmall: true,
  })) };
}

function reviews(session, winner) {
  return { reviews: session.board.ideas.map(({ id }) => ({
    id, clarity: id === winner ? 5 : 3, fit: 5, meaning: 5, originality: 4, feasibility: 4, dignity: 5,
    needsCaption: id === 7, grounded: true, reason: "قراءة المشهد كما يظهر.", fix: "تحديد علاقة الفعل بالمساحة.",
  })) };
}

function delivery(session) {
  return {
    title: "مسار الكرة", why: "يتجه لمساحة خالية بلا حجب.", artDirection: "اجعل الفعل مقروءًا إلى اليسار.",
    placementNotes: "الحصى في الجزء الأيسر.", caption: "", approvedCopy: [], outputs: [],
    skillChecks: session.route.skills.map(({ id }) => ({ id, decision: "إبراز خط الفعل.", check: "قراءة المصغّر." })),
    prompt: "Isolated chalk line tracing a ball path on transparent background.",
  };
}

function photoSession() {
  return newSession({ photos: [png], brief: "أريد تدخلًا رمزيًا يقترح فسحة للعب." });
}

test("the catalogue covers the repository's active systems, project guides, skills, and references", async () => {
  const index = await readdir(new URL("../systems/", import.meta.url), { recursive: true });
  const active = index.filter((file) => file.endsWith(".md")).map((file) => "systems/" + file.replaceAll("\\", "/")).sort();
  assert.deepEqual(systems.map(({ file }) => file).sort(), active);
  const guideFiles = (await readdir(new URL("../project-instructions/", import.meta.url)))
    .filter((file) => file !== "README.md").map((file) => "project-instructions/" + file).sort();
  assert.deepEqual(systems.flatMap(({ project }) => project ? [project] : []).sort(), guideFiles);
  assert.equal(skills.length, 6);
  assert.equal(library.visuals.size, references.length);
  assert.ok([...library.visuals.values()].every(({ bytes }) => bytes.length > 10));
});

test("S09 uses knowledge and references, passes a result through independent reading, and keeps placement", () => {
  const session = photoSession();
  acceptStep(session, analysis());
  assert.equal(session.route.system.id, "s09");
  assert.equal(session.route.overlay, true);
  assert.deepEqual(session.route.skills.map(({ need }) => need), ["composition", "color"]);
  const packet = getTask(session, library);
  assert.match(packet.prompt, /project-instructions\/S09-human-touch-v4/);
  assert.match(packet.prompt, /Vignelli/);
  assert.match(packet.prompt, /Albers/);
  assert.deepEqual(packet.references.map(({ id }) => id), ["wall-distance", "single-color"]);
  acceptStep(session, board(session));
  const blind = getTask(session, library);
  assert.doesNotMatch(blind.prompt, /مساحة مأمونة|فسحة للعب|زمن القفزة/);
  assert.equal(blind.references.length, 0);
  acceptStep(session, proof(session));
  const graded = reviews(session, 2);
  graded.reviews[2].clarity = 5;
  graded.reviews[6].clarity = 5;
  acceptStep(session, graded);
  assert.equal(session.winner.id, 2);
  assert.deepEqual(session.winner.placement, box);
  assert.match(session.audit[0].reviews.find(({ id }) => id === 3).blocks.join(), /محمية/);
  assert.match(session.audit[0].reviews.find(({ id }) => id === 7).blocks.join(), /مقروء/);
  acceptStep(session, delivery(session));
  assert.equal(session.stage, "complete");
});

test("two failed boards leave a trace and never create a render prompt", () => {
  const session = photoSession();
  acceptStep(session, analysis());
  for (let attempt = 1; attempt <= 2; attempt++) {
    acceptStep(session, board(session));
    acceptStep(session, proof(session));
    acceptStep(session, reviews(session));
    if (attempt === 1) assert.match(getTask(session, library).prompt, /تحديد علاقة الفعل/);
  }
  assert.equal(session.stage, "rejected");
  assert.equal(getTask(session, library), null);
  assert.equal(session.delivery, undefined);
  assert.equal(session.audit.length, 2);
});

test("invalid inputs and a shallow reworded idea leave the current stage intact", () => {
  assert.throws(() => newSession({ systemId: "s09", brief: "صورة" }), /يحتاج صورة/);
  assert.throws(() => newSession({ photos: ["data:image/png;base64,AAAA"] }), /لا يطابق/);
  const session = photoSession();
  const badAnalysis = analysis();
  badAnalysis.readings[0].evidence = [9];
  assert.throws(() => acceptStep(session, badAnalysis), /سجل الملاحظات/);
  assert.equal(session.stage, "analyze");
  acceptStep(session, analysis());
  const duplicate = board(session);
  duplicate.ideas[1].scene = duplicate.ideas[0].scene;
  assert.throws(() => acceptStep(session, duplicate), /مكررة/);
  assert.equal(session.stage, "ideas");
});

test("explicit map selection enables wayfinding and requires all four S14 outputs", () => {
  const session = newSession({ brief: "خريطة لمسار يربط مدخل الحديقة بالنافورة.", systemId: "s14" });
  const findings = {
    ...analysis(), observations: [
      { id: 1, source: 0, where: "النص", visible: "المسار يبدأ بمدخل الحديقة" },
      { id: 2, source: 0, where: "النص", visible: "المسار ينتهي بالنافورة" },
    ], peopleInOriginal: false, protected: [],
  };
  findings.readings[0].evidence = [1, 2];
  acceptStep(session, findings);
  assert.equal(session.route.system.id, "s14");
  assert.equal(session.route.overlay, false);
  assert.ok(session.route.skills.some(({ need }) => need === "wayfinding"));
  acceptStep(session, board(session));
  acceptStep(session, proof(session));
  acceptStep(session, reviews(session, 1));
  assert.throws(() => acceptStep(session, delivery(session)), /المخرجات/);
  const result = delivery(session);
  result.outputs = ["المادة", "الحال", "الموقف", "الملصق"].map((name) => ({ name, specification: "مرحلة مقروءة من الخطة." }));
  acceptStep(session, result);
  assert.equal(session.stage, "complete");
});

test("layer geometry rejects opaque artwork and respects the normalized photo boundary", () => {
  const rgba = new Uint8Array(64).fill(255);
  assert.equal(transparentBounds(rgba, 4, 4), null);
  const alpha = new Uint8Array(64);
  assert.equal(transparentBounds(alpha, 4, 4), null);
  alpha[(4 + 2) * 4 + 3] = 128;
  assert.deepEqual(transparentBounds(alpha, 4, 4), { x: 2, y: 1, w: 1, h: 1 });
  const region = pixelBox(box, 2768, 1848);
  assert.deepEqual(region, { x: 180, y: 1257, w: 664, h: 258 });
  assert.equal(overlaps(region, pixelBox(personBox, 2768, 1848, true)), false);
});

test("OpenAI transport sends references to analysis tasks as data and renders isolated artwork without the photo", async () => {
  const session = photoSession();
  acceptStep(session, analysis());
  const calls = [];
  const provider = openAIProvider({ key: "test-key", fetcher: async (url, init) => {
    const body = JSON.parse(init.body);
    calls.push({ url, body });
    const data = body.input
      ? { status: "completed", output: [{ type: "message", content: [{ type: "output_text", text: "{}" }] }] }
      : { data: [{ b64_json: png.split(",")[1] }] };
    return Response.json(data);
  } });
  await provider.respond(getTask(session, library), session, library);
  assert.equal(calls[0].body.store, false);
  assert.equal(calls[0].body.text.format.strict, true);
  assert.equal(calls[0].body.input[0].content.filter(({ type }) => type === "input_image").length, 3);
  session.delivery = delivery(session);
  assert.equal(await provider.render(session), png);
  assert.equal(calls[1].body.background, "transparent");
  assert.doesNotMatch(JSON.stringify(calls[1].body), /base64/);
});

test("localhost manual flow runs end-to-end and requires a review before rendering", async (t) => {
  const server = await makeStudio({ library, provider: { available: false, render: async () => png } });
  t.after(() => new Promise((resolve) => server.close(resolve)));
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const origin = "http://127.0.0.1:" + server.address().port;
  const request = (path, body, originHeader = origin) => fetch(origin + path, body === undefined ? undefined : {
    method: "POST", headers: { Origin: originHeader, "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  assert.equal((await request("/")).status, 200);
  assert.equal((await request("/api/references/wall-distance")).headers.get("content-type"), "image/webp");
  assert.equal((await request("/api/sessions", { photos: [png] }, "https://example.invalid")).status, 403);
  const created = await request("/api/sessions", { photos: [png], brief: "تجربة استوديو" });
  assert.equal(created.status, 201);
  let state = await created.json();
  const path = "/api/sessions/" + state.id;
  assert.equal((await request(path + "/render", { confirm: true })).status, 409);
  const previous = { source: "manual", stage: state.stage, attempt: state.attempt, answer: analysis() };
  for (const response of [analysis, board, proof, (data) => reviews(data, 2), delivery]) {
    const result = await request(path + "/advance", {
      source: "manual", stage: state.stage, attempt: state.attempt, answer: response(state),
    });
    state = await result.json();
    assert.equal(result.status, 200, state.error);
  }
  assert.equal(state.stage, "complete");
  assert.equal((await request(path + "/advance", previous)).status, 409);
  const exported = await request(path + "/render", { confirm: true });
  assert.equal((await exported.json()).image, png);
  assert.ok(!(await (await request(path)).text()).includes(png));
  const closed = await fetch(origin + path, { method: "DELETE", headers: { Origin: origin } });
  assert.equal(closed.status, 200);
  assert.equal((await closed.json()).closed, true);
  assert.equal((await request(path)).status, 404);
});

test("S16 selects stage-appropriate chapters with intact headings", () => {
  const source = library.text.get("systems/05-engines/S16-critique-of-the-pure-image-v3.md");
  const ideasSlice = selectS16Chapters(source, "ideas");
  assert.ok(ideasSlice.startsWith("# PART 0 — "));
  assert.match(ideasSlice, /^# PART 8 — /m);
  assert.match(ideasSlice, /^# PART 9 — /m);
  assert.match(ideasSlice, /^# PART 10 — /m);
  assert.doesNotMatch(ideasSlice, /^# PART 22 — /m);

  const deliverSlice = selectS16Chapters(source, "deliver");
  assert.ok(deliverSlice.startsWith("# PART 0 — "));
  assert.match(deliverSlice, /^# PART 15 — /m);
  assert.match(deliverSlice, /^# PART 17 — /m);
  assert.match(deliverSlice, /^# PART 21 — /m);
  assert.doesNotMatch(deliverSlice, /^# PART 22 — /m);
});

test("s17b and s18-director enforce their named deliverable outputs", () => {
  for (const [systemId, requiredNames] of [
    ["s17b", ["الاتجاه الأول", "الاتجاه الثاني", "الاتجاه الثالث"]],
    ["s18-director", ["عُدّة الهوية", "الاتجاه الأول", "الاتجاه الثاني", "الاتجاه الثالث", "خريطة التصميم"]],
  ]) {
    const session = newSession({ brief: "مهمة تصميم متعددة الاتجاهات لمنتج واضح.", systemId });
    const findings = {
      ...analysis(),
      observations: [
        { id: 1, source: 0, where: "النص", visible: "موضوع واضح ومحدد" },
        { id: 2, source: 0, where: "النص", visible: "جمهور مستهدف محدد" },
      ],
      peopleInOriginal: false,
      protected: [],
    };
    findings.readings[0].evidence = [1, 2];
    findings.readings[1].evidence = [1, 2];
    acceptStep(session, findings);
    acceptStep(session, board(session));
    acceptStep(session, proof(session));
    acceptStep(session, reviews(session, 1));
    assert.throws(() => acceptStep(session, delivery(session)), /المخرجات/);
    const result = delivery(session);
    result.outputs = requiredNames.map((name) => ({ name, specification: "مواصفة واضحة ومحددة." }));
    acceptStep(session, result);
    assert.equal(session.stage, "complete");
  }
});
