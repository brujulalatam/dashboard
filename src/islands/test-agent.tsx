import { Providers, type PageProps } from "@/islands/providers"
import TestAgentPage from "@/screens/test-agent"

export default function TestAgentIsland({ name, ...page }: PageProps & { name: string }) {
  return (
    <Providers {...page}>
      <TestAgentPage name={name} />
    </Providers>
  )
}
