import { appIsland } from "@/islands/providers"
import { useSearchParams } from "@/lib/navigation"
import { localDemo, testnetPreview } from "@/lib/local-demo"
import ExplorePage from "@/screens/explore"
import { trustlessWork } from "@/lib/payments/provider"
import HirePage from "@/screens/hire"
import HirePayment from "@/screens/payments/hire"

function HireEntry() {
  const selected = useSearchParams().has("agent")
  if (localDemo || testnetPreview) return <ExplorePage preview={selected} />
  return trustlessWork ? <HirePayment /> : <HirePage />
}
export default appIsland(HireEntry)
