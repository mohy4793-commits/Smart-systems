const system = (id, label, family, file, count, mechanisms, image = false, project = null, delivery = "") => ({
  id, label, family, file: `systems/${family}/${file}.md`, count, mechanisms, image,
  project: project && `project-instructions/${project}.md`, delivery,
});

export const systems = [
  system("s03", "لقطة التوأم", "01-twin", "S03-PRO-twin-shot", 4, 3, true, null, "صورة توأم واحدة تخلو من العنوان"),
  system("s04", "التوأم التحريري", "01-twin", "S04-PRO-twin-editorial", 6, 3, false, null, "تشابه بنيوي يحمل موقفًا مفهومًا"),
  system("s05", "استوديو التوأم", "01-twin", "S05-PRO-twin-studio-v2", 8, 4, false, null, "اتجاه تصويري قابل للتوسيع إلى سلسلة"),
  system("twin", "محرّك التوأم", "01-twin", "TWIN-ENGINE-v6", 12, 6, false, "TWIN-ENGINE-v6", "صِف التطابق في البنية والمعنى معًا"),
  system("ultra-1", "استوديو التوأم الشامل", "01-twin", "ULTRA-1-twin-studio", 8, 4),
  system("s06", "الخطوط الحيّة", "02-photo", "S06-living-lines", 5, 3, true, null, "طبقة خطوط تتصل بشيء موجود في الصورة"),
  system("s07", "نصف مرسوم", "02-photo", "S07-half-drawn", 5, 3, true, null, "انتقال موضعي من عناصر الصورة إلى الخطوط"),
  system("s09", "اللمسة الإنسانية", "02-photo", "S09-human-touch-v4", 8, 4, true, "S09-human-touch-v4", "تدخّل مادي واحد في سياق إنساني. الكرامة والوضوح شرطا قبول"),
  system("s10", "العين المفكّرة", "02-photo", "S10-thinking-eye-v3", 8, 4, true, null, "عنصر تصميم مادي يكشف علاقة موجودة"),
  system("s12-layer", "الطبقة المرسومة", "02-photo", "S12-drawn-layer-v3", 9, 9, true, "S12-drawn-layer-v3", "رسم مستقل يكشف ما لم تلتقطه الكاميرا"),
  system("s12-dream", "خطوط الحلم", "02-photo", "S12-dream-lines-v3", 6, 4, true, null, "رسم يكمل جملة الصورة من دليل بصري"),
  system("s13", "موضوع في الواقع", "02-photo", "S13-placed-in-the-real-v3", 9, 9, true, "S13-placed-in-the-real-v3", "عنصر رمزي واحد في مكان حقيقي"),
  system("ultra-2", "كيمياء الصورة", "02-photo", "ULTRA-2-photo-alchemy", 8, 4, true, null, "بيّن عدسة التعديل المختارة وسببها"),
  system("s08", "الصورة المحسوسة", "03-text", "S08-felt-image-v4", 6, 4, false, null, "مشهد يترجم معنى النص وشعوره إلى فعل يُرى"),
  system("ultra-3", "الصورة المحسوسة والبلاغة", "03-text", "ULTRA-3-felt-image", 8, 4),
  system("s11", "الأطلس الحيّ", "04-maps", "S11-living-atlas-v2", 6, 4, false, null, "أثبت ما تحتاجه الجغرافيا قبل رسمها"),
  system("s14", "الموقف", "04-maps", "S14-the-stance-v2", 8, 4, false, "S14-the-stance-v2", "خطة متتابعة لأربع مراحل: المادة، الحال، الموقف، الملصق"),
  system("s16", "نقد الصورة المحضة", "05-engines", "S16-critique-of-the-pure-image-v3", 12, 6, false, "S16-critique-of-the-pure-image-v3", "سجل حقائق، زاوية تحريرية، وثلاثة اتجاهات"),
  system("s17a", "لوحة الحدث", "05-engines", "S17-event-canvas", 8, 4, false, "S17A-event-canvas", "قارن ثلاثة معالجات بصرية مختلفة قبل التنفيذ"),
  system("s17b", "العين الغريبة", "05-engines", "S17B-strange-eye", 12, 6, false, "S17B-strange-eye", "استبعد الحلول المتوقعة وابحث عن ثلاث قراءات للمشهد"),
  system("s18-director", "المدير الفني العقاري", "06-real-estate", "S18-property-art-director-v2", 6, 4, false, "S18-property-art-director-v2", "عنصر مشتق من الهوية له وظيفة في التكوين"),
  system("s18-campaign", "استوديو الحملات العقارية", "06-real-estate", "S18-property-campaign-studio-v3", 6, 4, false, "S18-property-campaign-studio-v3", "ثلاثة مفاهيم مختلفة تخدم وعدًا واحدًا بدليل ودعوة واضحة"),
  system("s18-voice", "صوت العقار", "06-real-estate", "S18-property-voice", 6, 4, false, "S18-property-voice-v1", "الصورة أولًا ونسخ الحروف المعتمدة بدقة"),
];

export const skills = [
  { id: "studio-graphic-composition", label: "التكوين", book: "The Vignelli Canon", need: "composition", job: "حدّد نقطة الدخول ثم ترتيب القراءة وموقع الإضافة." },
  { id: "studio-color-interaction", label: "تفاعل الألوان", book: "Interaction of Color", need: "color", job: "اختبر اللون في موضعه الفعلي وتباينه مع الخلفية." },
  { id: "studio-typography", label: "معالجة الحروف", book: "Thinking with Type", need: "type", job: "ضبط الهرمية والعربية وكسر السطور والتحقق من النص الحرفي." },
  { id: "studio-palette-translation", label: "نقل لوحة معتمدة", book: "Interaction of Color", need: "palette", job: "احفظ العلاقات بين أدوار الألوان عند تغيير ظروف العرض." },
  { id: "studio-wayfinding", label: "الإرشاد والتنقّل", book: "The Vignelli Canon", need: "wayfinding", job: "مثّل نقاط القرار والوصلات واختبر رحلة كاملة." },
  { id: "studio-comparison-tables", label: "جداول المقارنة", book: "Thinking with Type", need: "table", job: "وحّد أساس القياس وميّز الصفر عن المعلومة الغائبة." },
].map((skill) => ({ ...skill, file: `skills/${skill.id}/SKILL.md` }));

export const familyLabels = {
  "01-twin": "التوأم البنيوي", "02-photo": "التدخّل على صورة", "03-text": "النص إلى صورة",
  "04-maps": "الخرائط والرموز", "05-engines": "الأحداث والتفكير التحريري", "06-real-estate": "التصميم العقاري",
};

const reference = (id, label, path, families, lesson) => ({ id, label, path: `references/${path}`, families, lesson });

export const references = [
  reference("wall-distance", "الجدار والخبز", "causes/wall-barbed-wire-bread-cartoon.webp", ["02-photo", "04-maps", "05-engines"],
    "اقرأ المسافة والعائق كفعل يربط شيئين. انقل العلاقة فقط إلى تفاصيل الطلب."),
  reference("pencil-sequence", "تتابع التحوّل", "concept-ads/pencil-to-graduation-cap-bookstore.png", ["01-twin", "02-photo", "03-text", "05-engines"],
    "اقرأ اتّصال الشكل عند نقطة التحول. استخرج دليله من المدخل الجديد ثم اختر مادة وفعلًا مختلفين."),
  reference("single-color", "بروز عنصر واحد", "concept-ads/palette-chameleon-stand-out.jpeg", ["01-twin", "02-photo", "03-text"],
    "اعزل سمة واحدة بفرق اللون بينما تبقى المجموعة متماسكة. جرّب القراءة بعد إزالة اللون أيضًا."),
  reference("path-decision", "مسار ونقطة قرار", "concept-ads/palette-maze-gaming-path.jpeg", ["04-maps", "05-engines", "06-real-estate"],
    "اجعل نقطة البداية ونقطة القرار والوجهة قابلة للتتبّع. افحص وضوح المعلومة قبل المنعطف."),
  reference("clear-property", "الصورة والعرض العقاري", "real-estate/casablanca-compound-duhok-installments.jpeg", ["06-real-estate"],
    "افصل صورة المبنى، عرضًا واحدًا واضحًا، ونص الإثبات بحيث لا يغطي أي منها الأخرى."),
  reference("location-scale", "ذكر المكان وتسلسل القراءة", "real-estate/medad-seafront-towers-dammam-national-day.jpeg", ["06-real-estate"],
    "راجع مقياس الصورة أمام اسم المشروع. اجعل لكل سطر دورًا يمكن العثور عليه في الحجم المصغّر."),
  reference("protective-form", "اتجاه الذراعين وشكل الاحتواء", "causes/stop-the-genocide-mother-child-poster.jpeg", ["02-photo", "05-engines"],
    "اقرأ موقع الشخصين واتجاه الإيماءة. استخلص وظيفة الإطار حول العلاقة واترك سياق الملصق في مصدره."),
  reference("surface-comfort", "الملمس ينقل صفة", "concept-ads/palette-mattress-on-cloud.jpeg", ["01-twin", "03-text"],
    "حوّل الصفة المجردة إلى ملمس قابل للتعرّف. راجع كيف يتصل الملمس بالشكل."),
  reference("time-vessel", "وعاء يوضح مرور الزمن", "concept-ads/palette-hourglass-time.jpeg", ["01-twin", "03-text", "05-engines"],
    "إذا كانت الفكرة عن تحوّل، اختر أثرًا يتركه التحول في المادة نفسها."),
  reference("unfolding-shape", "تكرار يوضح حركة", "concept-ads/palette-book-birds-reading.jpeg", ["01-twin", "03-text"],
    "تابع اتجاه العناصر من نقطة خروج واحدة. جرّب إبانة الفعل بمراحل متمايزة في مشهد واحد."),
  reference("unexpected-weight", "تعارض الثقل والخفة", "concept-ads/palette-hippo-balloon-heavy-brand.jpeg", ["01-twin", "03-text", "05-engines"],
    "اجعل علاقة الثقل والمقياس تُرى على شيء معروف بأثر واحد ملموس."),
  reference("color-action", "اللون يوجّه النظر", "concept-ads/palette-bull-red-cloth-one-color.jpeg", ["01-twin", "02-photo", "03-text"],
    "اربِط مساحة اللون بمنظر أو حركة. افحص وضوح العلاقات من دون اللون."),
  reference("size-fit", "الاحتواء والمقياس", "concept-ads/palette-cat-in-box-fit.jpeg", ["01-twin", "02-photo", "03-text"],
    "أظهر عدم الملاءمة عند حافة الوعاء. اعتمد على شكل يمكن فهم حالته في المصغّر."),
  reference("amplify", "إظهار أثر القوة على المقياس", "concept-ads/palette-mouse-megaphone-lion-louder.jpeg", ["01-twin", "03-text", "05-engines"],
    "اختبر أثر اختلاف الحجم على ترتيب الفاعل والمفعول. اجعل اتجاه الفعل يحسم القراءة."),
  reference("barrier-line", "الفاصل والنظرة", "concept-ads/palette-fishbowl-cat-hooks.png", ["02-photo", "04-maps", "05-engines"],
    "استعمل اتجاه النظر لإظهار العلاقة عبر فاصل واضح. حافظ على تمييز الشيء عن محيطه."),
  reference("missing-condition", "غياب شرط يغيّر المعنى", "concept-ads/palette-fish-in-bucket-digital-marketing.jpeg", ["01-twin", "03-text", "05-engines"],
    "جرّب إظهار ما ينقص المشهد بأثر مرئي في الشيء نفسه. اختبر فهم القرار دون عنوان."),
  reference("large-offer", "الهرمية حول رقم مثبت", "real-estate/osus-alinsha-national-day-offer-jeddah.jpeg", ["06-real-estate"],
    "اجعل القيمة المثبتة تُقرأ أولًا، ثم شروطها والموقع. اربط الأرقام ببيانات هذا المشروع."),
  reference("facade-rhythm", "إيقاع الواجهة والتكوين", "real-estate/mudon-emlak-turkey-investment.jpeg", ["06-real-estate"],
    "اقرأ تكرار الشرفات كشبكة محاذاة. حافظ على سمات المشروع المعروضة عند تشكيل الإعلان."),
  reference("entry-promise", "الوعد عند مدخل المبنى", "real-estate/design-concept-villa-handover.jpeg", ["06-real-estate"],
    "استخرج وظيفة العتبة أو المدخل لترتيب الوعد والفعل المطلوب حول نقطة معمارية واضحة."),
];

export const mechanisms = [
  "مرسوم", "مبني", "عنصر موضوع", "خط أو مسار", "ترتيب", "ظل", "ضوء", "لون",
  "قص وإطار", "دمج بنيوي", "تتابع", "تكوين", "حروف", "مقياس", "غياب", "ملمس",
];
