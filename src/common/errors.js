// The error kinds and the reader-facing messages they carry.
//
// Nothing else in the extension composes a message. An ordinary kind has its
// message chosen by the kind alone. `provider-error` is the one exception,
// refined by its fixed `detail` into one of seven messages. A message names
// the cause and what would address it. It carries no raw status, no response
// body, no exception, no stack and no credential, and nothing is
// interpolated into it from the page, the answer or the settings.
//
// The kinds are provider-neutral: a run may use the Sakura AI Engine, OpenAI,
// Claude or Kimi, and the reader is told about "the selected AI provider" rather
// than about one of them by name, whichever one was actually chosen.

export const ErrorKind = {
  CREDENTIAL_MISSING: "credential-missing",
  CREDENTIAL_REJECTED: "credential-rejected",
  PROVIDER_UNREACHABLE: "provider-unreachable",
  TIMEOUT: "timeout",
  PROVIDER_ERROR: "provider-error",
  PAGE_UNREADABLE: "page-unreadable",
  TOO_LITTLE_TEXT: "too-little-text",
  TOO_MUCH_TEXT: "too-much-text",
  NO_USABLE_SUMMARY: "no-usable-summary",
  INTERNAL_ERROR: "internal-error",
  PERMISSION_MISSING: "permission-missing",
};

// The seven fixed values of `detail`, which exists only for `provider-error`.
export const ProviderErrorDetail = {
  REFUSED: "refused",
  PROVIDER_REFUSAL: "provider-refusal",
  ACCESS_DENIED: "access-denied",
  RATE_LIMITED: "rate-limited",
  ACCOUNT_LIMIT: "account-limit",
  UNAVAILABLE: "unavailable",
  UNSPECIFIED: "unspecified",
};

const MESSAGES = {
  [ErrorKind.CREDENTIAL_MISSING]:
    "No API credential is configured for the selected AI provider. Open Settings and enter one.",
  [ErrorKind.CREDENTIAL_REJECTED]:
    "The selected AI provider refused the credential. Check it in Settings.",
  [ErrorKind.PROVIDER_UNREACHABLE]:
    "The selected AI provider could not be reached. Check your connection and try again.",
  [ErrorKind.TIMEOUT]:
    "The selected AI provider took too long to answer. Trying again is reasonable.",
  [ErrorKind.PAGE_UNREADABLE]:
    "The content of this page could not be obtained.",
  [ErrorKind.TOO_LITTLE_TEXT]: "This page has too little text to summarize.",
  [ErrorKind.TOO_MUCH_TEXT]: "This page is too large to process.",
  [ErrorKind.NO_USABLE_SUMMARY]:
    "No summary came back. Trying again is reasonable.",
  [ErrorKind.INTERNAL_ERROR]:
    "The extension failed to complete the run. Trying again is reasonable.",
  [ErrorKind.PERMISSION_MISSING]:
    "Browser permission for the selected AI provider is missing. Open Settings to grant it again.",
};

const PROVIDER_ERROR_MESSAGES = {
  [ProviderErrorDetail.RATE_LIMITED]:
    "The selected AI provider reported a rate limit. Try again later.",
  [ProviderErrorDetail.REFUSED]:
    "The selected AI provider refused the request. Check the model name in Settings.",
  [ProviderErrorDetail.PROVIDER_REFUSAL]:
    "The selected AI provider declined to generate a summary for this request.",
  [ProviderErrorDetail.ACCESS_DENIED]:
    "The selected AI provider denied access for this request. Check the provider account's access to the selected project, workspace and model.",
  [ProviderErrorDetail.ACCOUNT_LIMIT]:
    "The selected AI provider reported a billing or usage-limit problem. Check the provider account's billing and usage limits.",
  [ProviderErrorDetail.UNAVAILABLE]:
    "The selected AI provider reported an error. Trying again later is reasonable.",
  [ProviderErrorDetail.UNSPECIFIED]:
    "The selected AI provider reported an error.",
};

// Return the message for an error kind. Except for `provider-error`, the
// message depends only on the kind. For `provider-error`, use the fixed detail
// to select the message. A kind with no message indicates a repository error,
// so use the internal-error message instead of leaving the panel blank.
export function messageFor(kind, detail) {
  if (kind === ErrorKind.PROVIDER_ERROR) {
    return (
      PROVIDER_ERROR_MESSAGES[detail] ||
      PROVIDER_ERROR_MESSAGES[ProviderErrorDetail.UNSPECIFIED]
    );
  }
  return MESSAGES[kind] || MESSAGES[ErrorKind.INTERNAL_ERROR];
}
