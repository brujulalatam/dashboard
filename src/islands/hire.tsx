import { appIsland } from "@/islands/providers"
import { useSearchParams } from "@/lib/navigation"
import { localDemo, testnetPreview } from "@/lib/local-demo"
import ExplorePage from "@/screens/explore"
import HirePage from "@/screens/hire"

function HireEntry() {
  const selected = useSearchParams().has("agent")
  if (selected || localDemo || testnetPreview) return <ExplorePage preview={selected} />
  return <HirePage />
}
export default appIsland(HireEntry)
