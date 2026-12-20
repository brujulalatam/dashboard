import LocalPayments from "@/screens/local-payments"
import { localDemo, testnetPreview } from "@/lib/local-demo"
import { appIsland } from "@/islands/providers"
import EscrowsPage from "@/screens/escrows"

export default appIsland(localDemo || testnetPreview ? LocalPayments : EscrowsPage)
