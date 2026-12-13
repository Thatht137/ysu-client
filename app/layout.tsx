import type { Metadata, Viewport } from "next"
import { Geist, Geist_Mono } from "next/font/google"

import "./globals.css"
import { appIdentity } from "./composition/identity"

const geist = Geist({
  subsets: ["latin"],
  variable: "--font-sans",
  preload: false,
})

const fontMono = Geist_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
  preload: false,
})

export const metadata: Metadata = {
  title: {
    default: appIdentity.name,
    template: `%s · ${appIdentity.name}`,
  },
  description: appIdentity.descriptionEn,
  applicationName: appIdentity.name,
  authors: [{ name: "orahako contributors" }],
  keywords: [appIdentity.name, appIdentity.nameEn],
  icons: {
    icon: `${process.env.NEXT_PUBLIC_APP_BASE_PATH ?? ""}/icon.svg`,
    apple: `${process.env.NEXT_PUBLIC_APP_BASE_PATH ?? ""}/icons/icon-192.png`,
  },
  appleWebApp: {
    capable: true,
    title: appIdentity.name,
    statusBarStyle: "default",
  },
}

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#0a0a0a" },
  ],
  viewportFit: "cover",
}

// Conditional ES2024 Promise.withResolvers polyfill for legacy WebViews (Chrome < 119).
// Tracked for removal in https://github.com/Youwenqwq/orahako/issues/51.
const PROMISE_WITH_RESOLVERS_POLYFILL =
  'if(typeof Promise.withResolvers!=="function"){Object.defineProperty(Promise,"withResolvers",{configurable:true,writable:true,value:function withResolvers(){var resolve,reject,promise=new this(function(res,rej){resolve=res;reject=rej});return{promise:promise,resolve:resolve,reject:reject}}})}'

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html
      lang="zh-CN"
      suppressHydrationWarning
      className={`font-sans antialiased ${fontMono.variable} ${geist.variable}`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: PROMISE_WITH_RESOLVERS_POLYFILL }} />
      </head>
      <body>{children}</body>
    </html>
  )
}
