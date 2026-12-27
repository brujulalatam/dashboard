import LocalPayments from "@/screens/local-payments"
import { localDemo, testnetPreview } from "@/lib/local-demo"
import { appIsland } from "@/islands/providers"
import { trustlessWork } from "@/lib/payments/provider"
import EscrowsPage from "@/screens/escrows"
import Payments from "@/screens/payments/list"

export default appIsland(localDemo || testnetPreview ? LocalPayments : trustlessWork ? Payments : EscrowsPage)
