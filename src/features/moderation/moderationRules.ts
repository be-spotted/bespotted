import type { AppLanguage } from "../../app/types";

// The categories of Terms section 05, plus content that is illegal without
// breaking a listed rule. The backend keeps the same list.
export const MODERATION_RULES = [
  "child_safety",
  "threats_harassment",
  "self_harm_encouragement",
  "sexual_fraud_impersonation",
  "paid_sex",
  "illegal_goods",
  "academic_cheating",
  "gambling",
  "health_misinformation",
  "spam",
  "exposing_people",
  "sensitive_data",
  "rights_infringement",
  "illegal_content",
] as const;

export type ModerationRule = (typeof MODERATION_RULES)[number];

export const ILLEGAL_CONTENT_RULE: ModerationRule = "illegal_content";
export const LEGAL_BASIS_MAX = 300;

// What a hide is based on. The legal basis is needed only for illegal content.
export type HideGround = { rule: ModerationRule; legalBasis?: string };

export const RULE_LABELS: Record<AppLanguage, Record<ModerationRule, string>> = {
  pl: {
    child_safety: "Bezpieczeństwo dzieci",
    threats_harassment: "Groźby, przemoc, nękanie lub nienawiść",
    self_harm_encouragement: "Zachęcanie do samookaleczenia",
    sexual_fraud_impersonation: "Treści seksualne bez zgody, oszustwo lub podszywanie się",
    paid_sex: "Seks za pieniądze",
    illegal_goods: "Narkotyki, leki, broń lub nielegalne towary",
    academic_cheating: "Oszukiwanie na studiach",
    gambling: "Reklama hazardu",
    health_misinformation: "Szkodliwe fałszywe informacje o zdrowiu",
    spam: "Spam lub automatyzacja",
    exposing_people: "Ujawnianie danych lub piętnowanie osoby",
    sensitive_data: "Wrażliwe informacje o wskazanej osobie",
    rights_infringement: "Naruszenie praw autorskich, wizerunku lub innych praw",
    illegal_content: "Treść nielegalna",
  },
  en: {
    child_safety: "Child safety",
    threats_harassment: "Threats, violence, harassment or hate",
    self_harm_encouragement: "Encouraging self-harm",
    sexual_fraud_impersonation: "Non-consensual sexual content, fraud or impersonation",
    paid_sex: "Paid sex",
    illegal_goods: "Drugs, medicine, weapons or illegal goods",
    academic_cheating: "Academic cheating",
    gambling: "Gambling promotion",
    health_misinformation: "Harmful health misinformation",
    spam: "Spam or automation",
    exposing_people: "Exposing a person's data or shaming them",
    sensitive_data: "Sensitive data about a named person",
    rights_infringement: "Copyright, image or other rights infringement",
    illegal_content: "Illegal content",
  },
};

export const isModerationRule = (value: unknown): value is ModerationRule =>
  typeof value === "string" && (MODERATION_RULES as readonly string[]).includes(value);

// A hide is ready when it has a rule, and illegal content also has a basis.
export const hideGroundReady = (ground: Partial<HideGround> | null | undefined) =>
  Boolean(ground?.rule) &&
  (ground?.rule !== ILLEGAL_CONTENT_RULE || (ground.legalBasis ?? "").trim().length >= 3);

export const hideGroundPayload = (ground: HideGround) =>
  ground.rule === ILLEGAL_CONTENT_RULE
    ? { rule: ground.rule, legalBasis: (ground.legalBasis ?? "").trim() }
    : { rule: ground.rule };
