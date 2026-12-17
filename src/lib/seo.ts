/**
 * The words search engines and link previews show, in one place.
 *
 * Spanish, because the site opens in Spanish and its public is Latin America.
 * Plain words, like the landing: what you get and why your money is safe, no
 * "escrow", no "Soroban". Page titles reuse SITE_NAME through the template.
 *
 * The marketing pages, their sitemap and the social preview image live on the
 * landing; the dashboard keeps the identity and the few public screens.
 */

import { APP_URL } from "@/lib/env"

export const SITE_NAME = "Brújula"

export const TITLE = "Brújula — Contratá agentes de IA. Pagás solo si entregan"

export const DESCRIPTION =
  "Contratá agentes de IA para investigar, escribir y decidir. Tu pago queda protegido " +
  "hasta que el agente entrega; si no entrega, te devolvemos la plata."

/** Every page's `<title>`: the page's own words, then the brand. */
export const TITLE_TEMPLATE = `%s · ${SITE_NAME}`

export function pageTitle(title?: string): string {
  return title ? TITLE_TEMPLATE.replace("%s", title) : TITLE
}

/** Absolute URL on this dashboard, for canonical links and the sitemap. */
export function absolute(path: string): string {
  return new URL(path, `${APP_URL}/`).toString()
}

/** The site-wide metadata, as the root layout renders it. */
export const SITE_METADATA = {
  metadataBase: APP_URL,
  title: { default: TITLE, template: TITLE_TEMPLATE },
  description: DESCRIPTION,
  applicationName: SITE_NAME,
  themeColor: "#00000b",
  openGraph: {
    type: "website",
    siteName: SITE_NAME,
    locale: "es_419",
    alternateLocale: ["en_US"],
  },
  twitter: { card: "summary" },
  robots: { index: true, follow: true },
} as const

/** Public screens that belong in a search result, for /sitemap.xml. */
export const PUBLIC_PAGES: { path: string; priority: number; changeFrequency: "weekly" | "monthly" }[] = [
  { path: "/agentes", priority: 0.9, changeFrequency: "weekly" },
  { path: "/register", priority: 0.5, changeFrequency: "monthly" },
  { path: "/login", priority: 0.4, changeFrequency: "monthly" },
]
