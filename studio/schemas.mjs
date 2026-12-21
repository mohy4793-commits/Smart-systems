import { mechanisms, references, skills, systems } from "./catalog.mjs";

const str = { type: "string" };
const bool = { type: "boolean" };
const int = (minimum, maximum) => ({ type: "integer", minimum, maximum });
const oneOf = (values) => ({ type: "string", enum: values });
const arr = (items) => ({ type: "array", items });
const obj = (properties) => ({
  type: "object", properties, additionalProperties: false, required: Object.keys(properties),
});

const box = obj({ x: int(0, 1000), y: int(0, 1000), w: int(1, 1000), h: int(1, 1000) });
const evidence = arr(int(1, 12));
const skillId = oneOf(skills.map((skill) => skill.id));

export const schemas = {
  analyze: obj({
    observations: arr(obj({ id: int(1, 12), source: int(0, 3), where: str, visible: str })),
    readings: arr(obj({ reading: str, evidence, uncertainty: str })),
    unknown: arr(str),
    insight: str,
    goal: str,
    audience: str,
    system: oneOf(systems.map((system) => system.id)),
    routingReason: str,
    needs: arr(oneOf(skills.map((skill) => skill.need))),
    references: arr(oneOf(references.map((ref) => ref.id))),
    peopleInOriginal: bool,
    protected: arr(obj({ label: str, box })),
  }),
  ideas: obj({
    expected: arr(str),
    ideas: arr(obj({
      id: int(1, 12), title: str, mechanism: oneOf(mechanisms), action: str, scene: str,
      meaning: str, evidence, placement: { anyOf: [box, { type: "null" }] }, risk: str,
      reference: oneOf(references.map((ref) => ref.id)), adaptation: str,
    })),
  }),
  proof: obj({
    reads: arr(obj({ id: int(1, 12), literal: str, seesAction: bool, readsSmall: bool })),
  }),
  review: obj({
    reviews: arr(obj({
      id: int(1, 12), clarity: int(1, 5), fit: int(1, 5), meaning: int(1, 5),
      originality: int(1, 5), feasibility: int(1, 5), dignity: int(1, 5),
      needsCaption: bool, grounded: bool, reason: str, fix: str,
    })),
  }),
  deliver: obj({
    title: str, why: str, artDirection: str, placementNotes: str, caption: str, approvedCopy: arr(str),
    outputs: arr(obj({ name: str, specification: str })),
    skillChecks: arr(obj({ id: skillId, decision: str, check: str })),
    prompt: str,
  }),
};

export function validateShape(value, schema, path = "$") {
  if (schema.anyOf) {
    for (const option of schema.anyOf) {
      try {
        validateShape(value, option, path);
        return;
      } catch {
        // Try the next allowed type.
      }
    }
    throw new Error(`${path}: قيمة خارج الصيغة المطلوبة.`);
  }
  const invalid = () => { throw new Error(`${path}: قيمة خارج الصيغة المطلوبة.`); };
  switch (schema.type) {
    case "object":
      if (!value || typeof value !== "object" || Array.isArray(value) ||
        Object.keys(value).length !== schema.required.length ||
        schema.required.some((key) => !Object.hasOwn(value, key))) invalid();
      for (const [key, property] of Object.entries(schema.properties)) {
        validateShape(value[key], property, `${path}.${key}`);
      }
      break;
    case "array":
      if (!Array.isArray(value) || value.length > 32) invalid();
      value.forEach((item, index) => validateShape(item, schema.items, `${path}[${index}]`));
      break;
    case "string":
      if (typeof value !== "string" || value.length > 6500 || (schema.enum && !schema.enum.includes(value))) invalid();
      break;
    case "boolean":
      if (typeof value !== "boolean") invalid();
      break;
    case "integer":
      if (!Number.isInteger(value) || value < schema.minimum || value > schema.maximum) invalid();
      break;
    case "null":
      if (value !== null) invalid();
      break;
  }
}
