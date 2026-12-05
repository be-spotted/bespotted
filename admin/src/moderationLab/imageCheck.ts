import { ApiRequestError } from "@shared/lib/api/ApiRequestError";
import { readJson, type ApiRequest } from "@shared/lib/api/request";

export type ImageCategory = {
  name: string;
  score: number;
  limit: number | null;
  overLimit: boolean;
  providerFlag: boolean;
  appliesToImage: boolean | null;
};

export type ImageDecider =
  | { kind: "provider_flag"; categories: string[] }
  | { kind: "score_limit"; category: string; score: number; limit: number };

export type ImageCheckResult = {
  decision: "published" | "blocked" | "unavailable" | "invalid";
  authorAnswer: { status: number; body: { error?: string; reason?: string; field?: string } } | null;
  providerOutcome: string | null;
  decidedBy: ImageDecider | null;
  categories: ImageCategory[];
  model: string;
  image: { width: number; height: number; bytes: number; mime: string } | null;
  millis: { decode: number; filter: number; total: number };
};

// A post accepts the same types and size; the server checks both again.
export const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const IMAGE_CHECK_TIMEOUT_MS = 60_000;

export const IMAGE_COPY = {
  title: "Tester zdjęć",
  hint: "Zdjęcie przechodzi tę samą drogę co we wpisie: dekodowanie, ponowne zakodowanie, filtr i decyzja. Nic nie jest zapisywane: ani plik, ani wynik.",
  noWatchCases: "Zdjęć nie da się dodać do przypadków obserwowanych: testowe zdjęcia nie są nigdzie przechowywane.",
  noVideo: "Filmów tester nie sprawdza.",
  pick: "Zdjęcie (JPEG, PNG, WebP, do 10 MB)",
  check: "Sprawdź zdjęcie",
  wrongType: "To nie jest zdjęcie JPEG, PNG ani WebP.",
  tooBig: "Zdjęcie jest za duże (maksymalnie 10 MB).",
  unsupported: "Ten serwer nie ma jeszcze testera zdjęć.",
  failed: "Nie udało się sprawdzić zdjęcia.",
  proxyTooBig: "Serwer panelu odrzucił plik jako za duży, zanim dotarł do API. Spróbuj mniejszego zdjęcia.",
  filterOff: "Filtr zdjęć jest wyłączony: tester nie ma czego sprawdzić.",
  perMinute: (count: number) => `Najwyżej ${count} sprawdzeń na minutę, jedno naraz.`,
  decisions: {
    published: "opublikowane",
    blocked: "zablokowane",
    unavailable: "filtr niedostępny, autor ponawia",
    invalid: "odrzucone przez walidację",
  },
  providerFlag: (categories: string[]) => `flaga dostawcy: ${categories.join(", ") || "bez kategorii"}`,
  scoreLimit: (category: string, score: number, limit: number) => `${category} ${score.toFixed(3)} ≥ próg ${limit}`,
  nothingDecided: "żadna kategoria nie przekroczyła progu",
  category: "Kategoria",
  score: "Wynik",
  limit: "Próg dla zdjęć",
  flag: "Flaga dostawcy",
  imageOnly: "Tylko kategorie z dopiskiem „zdjęcie” są oceniane na zdjęciach.",
  forImage: "zdjęcie",
  afterEncode: (width: number, height: number, kb: number) => `${width} × ${height}, ${kb} kB po ponownym zakodowaniu`,
  timings: (decode: number, filter: number) => `dekodowanie ${decode} ms, filtr ${filter} ms`,
} as const;

export function imageFileProblem(file: Pick<File, "type" | "size">): string | null {
  if (!(IMAGE_TYPES as readonly string[]).includes(file.type)) return IMAGE_COPY.wrongType;
  if (file.size > MAX_IMAGE_BYTES) return IMAGE_COPY.tooBig;
  return null;
}

/** `null` when the server has no image tester yet. */
export async function checkImage(request: ApiRequest, file: Blob, name: string): Promise<ImageCheckResult | null> {
  const form = new FormData();
  form.append("media", file, name);
  try {
    const response = await request(
      "/api/admin/moderation/lab/image-check",
      { method: "POST", body: form },
      { timeoutMs: IMAGE_CHECK_TIMEOUT_MS },
    );
    return await readJson<ImageCheckResult>(response);
  } catch (error) {
    if (error instanceof ApiRequestError && (error.status === 404 || error.status === 405)) return null;
    if (error instanceof ApiRequestError && error.status === 413) throw new Error(IMAGE_COPY.proxyTooBig);
    throw error;
  }
}
