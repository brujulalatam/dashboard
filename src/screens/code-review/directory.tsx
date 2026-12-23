import { OrbitIcon } from "@/components/orbit-icon"
import { useI18n } from "@/lib/i18n"

export function DirectorySearch({ label, query, onChange, count }: {
  label: string
  query: string
  onChange: (value: string) => void
  count: number
}) {
  const { t } = useI18n()
  return (
    <div className="cw-search">
      <OrbitIcon name="search" />
      <input type="search" aria-label={label} placeholder={label} value={query} onChange={(e) => onChange(e.target.value)} />
      <span role="status">{t("cr.directory.results", { count })}</span>
    </div>
  )
}

export function NoMatches({ reset }: { reset: () => void }) {
  const { t } = useI18n()
  return (
    <div className="state">
      <p className="state-title">{t("cr.directory.empty")}</p>
      <button type="button" className="btn-ghost btn-sm btn-inline" onClick={reset}>
        {t("cr.directory.reset")}
      </button>
    </div>
  )
}
