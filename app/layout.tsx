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
  authors: [{ name: "Thatht137" }, { name: "Orahako contributors" }],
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
    { media: "(prefers-color-scheme: light)", color: "#f4f4f6" },
    { media: "(prefers-color-scheme: dark)", color: "#1c1c1e" },
  ],
  viewportFit: "cover",
}

// Conditional ES2024 Promise.withResolvers polyfill for legacy WebViews (Chrome < 119).
// Tracked for removal in https://github.com/Youwenqwq/orahako/issues/51.
const PROMISE_WITH_RESOLVERS_POLYFILL =
  'if(typeof Promise.withResolvers!=="function"){Object.defineProperty(Promise,"withResolvers",{configurable:true,writable:true,value:function withResolvers(){var resolve,reject,promise=new this(function(res,rej){resolve=res;reject=rej});return{promise:promise,resolve:resolve,reject:reject}}})}'

// Disable page-level pinch-to-zoom only inside native shells (Android/HarmonyOS WebView),
// preserving native browser pinch-zoom on Web / PWA / touchscreen laptops (e.g. Surface Pro).
const NATIVE_VIEWPORT_LOCK =
  'if(globalThis.__ORAHAKO_NATIVE_HOST__){document.documentElement.dataset.nativeHost="true";var lockViewport=function(){var vp=document.querySelector(\'meta[name="viewport"]\');if(!vp)return false;var c=vp.getAttribute("content")||"";if(!/user-scalable/i.test(c)){vp.setAttribute("content",(c?c+", ":"")+"maximum-scale=1, user-scalable=no")}return true};if(!lockViewport()){document.addEventListener("DOMContentLoaded",lockViewport,{once:true})}}'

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
        <script dangerouslySetInnerHTML={{ __html: NATIVE_VIEWPORT_LOCK }} />
      </head>
      <body>{children}</body>
    </html>
  )
}
