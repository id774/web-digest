// The only module that speaks to Claude.
//
// Nothing else knows the endpoint, the header, the body or the shape of the
// answer. The credential is a parameter: it is never stored here, never
// logged here and never returned from here.
//
// This uses Anthropic's native Messages API, never an OpenAI-compatible
// endpoint or a compatibility layer. No tool, no web search or fetch, no
// prompt caching, no service tier selection, no sampling tuning and no
// streaming is used. No model-specific thinking configuration is sent: the
// selected model uses whichever thinking default Anthropic has defined for
// it, and this adapter never branches its behaviour on the model name.

import { ErrorKind, ProviderErrorDetail } from "../common/errors.js";
import { sendRequest, REQUEST_TIMEOUT_MS } from "./transport.js";

export const ANTHROPIC_BASE_URL = "https://api.anthropic.com/v1";
export const ANTHROPIC_VERSION = "2023-06-01";

// The Messages API requires `max_tokens`, so this extension sends 32768 on
// every request. This is this extension's own fixed request-level output
// limit — not a reader-facing setting, not a summary target length, not the
// Messages API's own hard output ceiling, and not the selected Claude
// model's maximum output capability (that capability is Anthropic's own,
// provider-side, and is not what this constant describes). The prompt's own
// "no target length" instruction is what actually governs how long a
// summary is.
export const MAX_OUTPUT_TOKENS = 32768;

// Match recognized error messages. Report an unrecognized refusal as
// provider-error rather than risk an incorrect classification.
// A bare "too long" / "too large" is deliberately absent: those words also
// appear in validation errors unrelated to size, so a generic marker would
// misclassify them as too-much-text. "prompt is too long" and
// "request_too_large" are Anthropic's own documented wordings and stay as
// exact phrases. `SIZE_TARGET_TOO_LONG` below covers other free-form size
// refusals that still name what is too long.
const LENGTH_MARKERS = [
  "context_length",
  "context length",
  "maximum context",
  "prompt is too long",
  "request_too_large",
];

// A free-form message counts as a size refusal only when it names a size
// target — context, input, prompt or request — close to "too long" / "too
// large". "input too long" matches, but "identifier is too long" does not, since
// "identifier" is not a size target.
const SIZE_TARGET_TOO_LONG =
  /\b(context|input|prompt|request)\b[\s\S]{0,20}\b(too long|too large)\b/;

// The trusted instruction becomes the top-level `system`. The material — the
// page, chunk or integration text — becomes the one user message. Nothing of
// this project's own protocol is invented: this is the documented shape of a
// Messages request.
export function buildRequest({ model, instruction, content, credential }) {
  return {
    url: `${ANTHROPIC_BASE_URL}/messages`,
    method: "POST",
    headers: {
      "x-api-key": credential,
      "anthropic-version": ANTHROPIC_VERSION,
      // Anthropic refuses a request sent from a browser origin, such as this
      // extension's service worker, unless this header is present. It carries
      // no credential and no page content.
      "anthropic-dangerous-direct-browser-access": "true",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model,
      system: instruction,
      max_tokens: MAX_OUTPUT_TOKENS,
      messages: [{ role: "user", content }],
    }),
  };
}

function namesALengthProblem(data) {
  const error = data && data.error ? data.error : {};
  const haystack = `${error.type || ""} ${error.message || ""}`.toLowerCase();
  return (
    LENGTH_MARKERS.some((marker) => haystack.includes(marker)) ||
    SIZE_TARGET_TOO_LONG.test(haystack)
  );
}

export function mapHttpFailure(status, data) {
  if (status === 401) {
    return { ok: false, kind: ErrorKind.CREDENTIAL_REJECTED, status };
  }
  if (
    (status === 400 || status === 413 || status === 422) &&
    namesALengthProblem(data)
  ) {
    return { ok: false, kind: ErrorKind.TOO_MUCH_TEXT, status };
  }
  // Anthropic's own documented meaning for HTTP 402: a billing_error, which
  // only the provider account's billing/usage settings can resolve.
  if (status === 402) {
    return {
      ok: false,
      kind: ErrorKind.PROVIDER_ERROR,
      detail: ProviderErrorDetail.ACCOUNT_LIMIT,
      status,
    };
  }
  // Anthropic's own documented meaning for HTTP 504: a timeout_error. The
  // reader's next action is the same as any other timeout, so this is kept
  // as ErrorKind.TIMEOUT rather than provider-error/unavailable.
  if (status === 504) {
    return { ok: false, kind: ErrorKind.TIMEOUT, status };
  }
  // Anthropic's own documented meaning for HTTP 403: a permission_error, the
  // API key lacking permission for a resource — not an unknown model, so it
  // is kept distinct from `refused`, whose message sends the reader to the
  // model setting.
  if (status === 403) {
    return {
      ok: false,
      kind: ErrorKind.PROVIDER_ERROR,
      detail: ProviderErrorDetail.ACCESS_DENIED,
      status,
    };
  }
  if (status === 404) {
    return {
      ok: false,
      kind: ErrorKind.PROVIDER_ERROR,
      detail: ProviderErrorDetail.REFUSED,
      status,
    };
  }
  if (status === 429) {
    return {
      ok: false,
      kind: ErrorKind.PROVIDER_ERROR,
      detail: ProviderErrorDetail.RATE_LIMITED,
      status,
    };
  }
  // 529 is Anthropic's own "overloaded" status, alongside the ordinary 5xx
  // range: both are the provider reporting that it, not the request, failed.
  if (status === 529 || status >= 500) {
    return {
      ok: false,
      kind: ErrorKind.PROVIDER_ERROR,
      detail: ProviderErrorDetail.UNAVAILABLE,
      status,
    };
  }
  return {
    ok: false,
    kind: ErrorKind.PROVIDER_ERROR,
    detail: ProviderErrorDetail.UNSPECIFIED,
    status,
  };
}

// The concatenation of every text block's text, trimmed, is the summary —
// but only once `stop_reason` positively confirms the documented
// normal-completion marker, `"end_turn"`. A missing, unknown, or otherwise
// non-"end_turn" reason is no-usable-summary even when it carries non-empty
// text: `"max_tokens"` and `"model_context_window_exceeded"` are truncated
// responses that ended at a ceiling rather than completing normally, and a
// continuation reason such as `"pause_turn"` or `"tool_use"` is not a
// completed answer either — a cut-off or unfinished fragment shown as a
// summary is worse than being told the run failed. A positive check for the
// one marker a completed answer actually carries, rather than excluding
// known non-success reasons one at a time, is what keeps an unrecognized
// stop reason from slipping through as success. A response with no text
// block at all, or only empty ones, is the same no-usable-summary case.
//
// `stop_reason: "refusal"` is Claude explicitly declining to answer, which
// this design returns as its own HTTP-200 response — a provider-side
// refusal, not the no-usable-summary case, and never shown as a summary even
// if the response also carries text. It is checked first, before the
// normal-completion marker, exactly as OpenAI's own explicit refusal
// content is.
export function readAnswer(data) {
  if (!data || typeof data !== "object") {
    return { ok: false, kind: ErrorKind.NO_USABLE_SUMMARY };
  }
  if (data.stop_reason === "refusal") {
    return {
      ok: false,
      kind: ErrorKind.PROVIDER_ERROR,
      detail: ProviderErrorDetail.PROVIDER_REFUSAL,
    };
  }
  if (data.stop_reason !== "end_turn") {
    return { ok: false, kind: ErrorKind.NO_USABLE_SUMMARY };
  }
  const blocks = Array.isArray(data.content) ? data.content : [];
  const text = blocks
    .filter((block) => block && block.type === "text" && typeof block.text === "string")
    .map((block) => block.text)
    .join("")
    .trim();
  if (text === "") return { ok: false, kind: ErrorKind.NO_USABLE_SUMMARY };
  return { ok: true, summary: text };
}

export async function callClaude(
  { model, instruction, content, credential },
  { fetchImpl, timeoutMs = REQUEST_TIMEOUT_MS, signal } = {},
) {
  const request = buildRequest({ model, instruction, content, credential });
  const result = await sendRequest(request, { fetchImpl, timeoutMs, signal });
  if (result.cancelled) return null;
  if (result.timedOut) return { ok: false, kind: ErrorKind.TIMEOUT };
  if (result.unreachable) {
    return { ok: false, kind: ErrorKind.PROVIDER_UNREACHABLE };
  }
  if (!result.ok) return mapHttpFailure(result.status, result.data);
  return readAnswer(result.data);
}
