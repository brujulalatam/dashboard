import { useI18n } from "@/lib/i18n"
function save(data: BlobPart, name: string, type: string) {
  const url = URL.createObjectURL(new Blob([data], { type }))
  const a = document.createElement("a")
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 10000)
}
export function EvidenceFiles({ json, zip }: { json: string; zip?: Uint8Array<ArrayBuffer> }) {
  const { t } = useI18n()
  return (
    <div className="pay-actions">
      <button
        type="button"
        className="market-link"
        onClick={() => save(json, "evidence.json", "application/json")}
      >
        {t("proof.downloadJson")} ↓
      </button>
      {zip && (
        <button
          type="button"
          className="market-link"
          onClick={() => save(zip, "delivery.zip", "application/zip")}
        >
          {t("proof.downloadZip")} ↓
        </button>
      )}
    </div>
  )
}
