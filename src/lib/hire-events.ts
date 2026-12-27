/** What a job's events say on screen. The API's own sentences are English, for developers. */

import { ApiError } from "@/lib/api-answer"
import { errorText } from "@/lib/api-error-text"
import type { ApiEvent } from "@/lib/api-events"
import type { useI18n } from "@/lib/i18n"

export function eventText({ type, code, message }: ApiEvent, t: ReturnType<typeof useI18n>["t"]): string {
  switch (type) {
    case "log": return t("hire.event.started")
    case "progress": return t("hire.event.working")
    case "tool_call": return t("hire.event.answered")
    case "delivered":
    case "complete": return t("hire.event.finished")
    case "error": return errorText(new ApiError(0, code ?? "internal_error", message), t)
  }
}
