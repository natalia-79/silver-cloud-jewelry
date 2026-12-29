export type Service = "valuation" | "gemology" | "ring" | "aftercare";
export type Json = Record<string, unknown>;

export const serviceNames: Record<Service, string> = {
  valuation: "Valuation",
  gemology: "Gemology",
  ring: "Ring atelier",
  aftercare: "Aftercare",
};

export class ServiceError extends Error {
  constructor(
    message: string,
    public readonly kind: "unavailable" | "timeout" | "rejected" | "invalid",
    public readonly status?: number,
  ) {
    super(message);
    this.name = "ServiceError";
  }
}

export type Sourced<T> =
  | { state: "live"; data: T }
  | { state: "offline"; data: T; reason: string }
  | { state: "error"; reason: string };

export const isRecord = (v: unknown): v is Json =>
  typeof v === "object" && v !== null && !Array.isArray(v);

export function normalizeGateway(input: string): string {
  const value = input.trim();
  if (!value) return "/studio-api";
  if (value.startsWith("/") && !value.startsWith("//")) {
    if (!/^\/[A-Za-z0-9/_-]*$/.test(value)) throw new Error("Enter a valid gateway path or URL.");
    return value.replace(/\/+$/, "") || "/studio-api";
  }
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error("Enter a valid gateway path or URL.");
  }
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (url.protocol !== "https:" && !(url.protocol === "http:" && local)) {
    throw new Error("The gateway must use HTTPS, except for local development.");
  }
  if (url.username || url.password || url.search || url.hash) {
    throw new Error("The gateway URL cannot contain credentials, a query, or a fragment.");
  }
  return (url.origin + url.pathname).replace(/\/+$/, "");
}

export interface ClientOptions {
  baseUrl?: string;
  offline?: boolean;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

function aborted(): DOMException {
  return new DOMException("The request was cancelled.", "AbortError");
}

export function isAbort(e: unknown): boolean {
  return e instanceof Error && e.name === "AbortError" ||
    (isRecord(e) && e.name === "AbortError") ||
    (typeof DOMException !== "undefined" && e instanceof DOMException && e.name === "AbortError");
}

export function messageOf(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

function serviceFor(path: string): Service {
  if (path.includes("/gemology/")) return "gemology";
  if (path.includes("/aftercare/")) return "aftercare";
  if (/\/(sizing|engraving|production)\//.test(path)) return "ring";
  return "valuation";
}

export class ApiClient {
  readonly baseUrl: string;
  readonly offline: boolean;
  private readonly timeoutMs: number;
  private readonly fetchImpl: typeof fetch;
  private readonly unavailable = new Map<Service, string>();

  constructor(options: ClientOptions = {}) {
    this.baseUrl = (options.baseUrl ?? "/studio-api").replace(/\/+$/, "");
    this.offline = options.offline ?? false;
    this.timeoutMs = options.timeoutMs ?? 5000;
    this.fetchImpl = options.fetchImpl ?? ((...args) => globalThis.fetch(...args));
  }

  reset(): void {
    this.unavailable.clear();
  }

  async request<T>(
    path: string,
    validate: (value: unknown) => boolean,
    options: { body?: unknown; signal?: AbortSignal } = {},
  ): Promise<T> {
    const { body, signal } = options;
    const service = serviceFor(path);
    const name = serviceNames[service];
    if (signal?.aborted) throw aborted();
    if (this.offline) throw new ServiceError(`${name} is unavailable while the studio is offline.`, "unavailable");

    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let onAbort: (() => void) | undefined;

    const run = async (): Promise<T> => {
      let response: Response;
      try {
        response = await this.fetchImpl(this.baseUrl + path, {
          method: body === undefined ? "GET" : "POST",
          headers: body === undefined ? { Accept: "application/json" } : { Accept: "application/json", "Content-Type": "application/json" },
          body: body === undefined ? undefined : JSON.stringify(body),
          signal: controller.signal,
          credentials: "omit",
        });
      } catch {
        if (signal?.aborted) throw aborted();
        throw new ServiceError(`${name} could not be reached.`, "unavailable");
      }

      let text: string;
      try {
        text = await response.text();
      } catch {
        if (signal?.aborted) throw aborted();
        throw new ServiceError(`The connection to ${name} was interrupted.`, "unavailable");
      }

      let data: unknown;
      try {
        data = JSON.parse(text);
      } catch {
        data = undefined;
      }

      if (!response.ok) {
        if (response.status >= 500 || response.status === 408 || response.status === 429 ||
            (response.status === 404 && (body !== undefined || path.startsWith("/health")))) {
          throw new ServiceError(`${name} is temporarily unavailable (${response.status}).`, "unavailable", response.status);
        }
        const detail = isRecord(data)
          ? (typeof data.message === "string" ? data.message : typeof data.error === "string" ? data.error : undefined)
          : undefined;
        throw new ServiceError(detail || `${name} rejected the request (${response.status}).`, "rejected", response.status);
      }
      if (!validate(data)) {
        throw new ServiceError(`${name} returned an unexpected response.`, "invalid", response.status);
      }
      return data as T;
    };

    try {
      return await new Promise<T>((resolve, reject) => {
        timer = setTimeout(() => {
          controller.abort();
          this.unavailable.set(service, `${name} did not respond in time.`);
          reject(new ServiceError(`${name} did not respond in time.`, "timeout"));
        }, this.timeoutMs);
        onAbort = () => {
          controller.abort();
          reject(aborted());
        };
        signal?.addEventListener("abort", onAbort, { once: true });
        run().then(resolve, reject);
      });
    } finally {
      if (timer !== undefined) clearTimeout(timer);
      if (onAbort) signal?.removeEventListener("abort", onAbort);
    }
  }

  async estimate<T>(
    path: string,
    body: unknown,
    validate: (value: unknown) => boolean,
    fallback: () => T,
    signal?: AbortSignal,
  ): Promise<Sourced<T>> {
    if (signal?.aborted) throw aborted();
    const service = serviceFor(path);
    try {
      const previous = this.unavailable.get(service);
      if (previous) throw new ServiceError(previous, "timeout");
      const data = await this.request<T>(path, validate, { body, signal });
      return { state: "live", data };
    } catch (e) {
      if (isAbort(e) || signal?.aborted) throw aborted();
      if (e instanceof ServiceError && e.kind !== "rejected") {
        if (e.kind === "unavailable" && e.status === undefined) this.unavailable.set(service, e.message);
        return { state: "offline", data: fallback(), reason: e.message };
      }
      return { state: "error", reason: messageOf(e) };
    }
  }
}

export const field = (v: unknown, key: string): unknown => isRecord(v) ? v[key] : undefined;
export const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
export const str = (v: unknown): v is string => typeof v === "string";
