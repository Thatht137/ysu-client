import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"
import type { MarketplaceFeaturedItem, MarketplacePlugin } from "@orahako/sdk"
import { FeaturedSpotlightSection } from "../src/featured-cards"
import { resolveLocalizedMarketText, selectActiveFeaturedItems } from "../src/market-helpers"

const SHA = "a".repeat(64)

function makePlugin(id: string, name: string, withdrawn?: boolean): MarketplacePlugin {
  return {
    id,
    name,
    summary: `${name} summary`,
    author: "Orahako Community",
    trust: "verified",
    categories: ["campus"],
    ...(withdrawn ? { withdrawn: { reason: "Archived" } } : {}),
    versions: [
      {
        version: "1.0.0",
        apiVersion: 1,
        platforms: ["*"],
        zipUrl: `https://example.com/${id}.zip`,
        sha256: SHA,
        size: 1024,
        publishedAt: "2026-12-18T00:00:00Z",
      },
    ],
  }
}

describe("marketplace featured spotlight", () => {
  it("resolves localized text with exact, prefix, and fallback matching", () => {
    expect(resolveLocalizedMarketText({ zh: "年末特辑", en: "Year in Review" }, "zh")).toBe(
      "年末特辑"
    )
    expect(resolveLocalizedMarketText({ zh: "年末特辑", en: "Year in Review" }, "en")).toBe(
      "Year in Review"
    )
    expect(resolveLocalizedMarketText({ "en-US": "Featured" }, "en")).toBe("Featured")
    expect(resolveLocalizedMarketText({ zh: "仅中文" }, "en")).toBe("仅中文")
    expect(resolveLocalizedMarketText(undefined, "zh")).toBeUndefined()
  })

  it("filters featured entries by schedule window, school scope, compatibility, and withdrawal", () => {
    const recap = makePlugin("orahako.semester-recap", "学期终总结")
    const tuition = makePlugin("community.tuition-roi", "学费回本")
    const archived = makePlugin("community.old", "旧插件", true)

    const featured: MarketplaceFeaturedItem[] = [
      {
        id: "active-global",
        pluginId: recap.id,
        eyebrow: { zh: "年末特辑", en: "Featured" },
        tagline: { zh: "回顾本学期的早八与考试", en: "Relive your semester" },
        coverImage: "/dev-preview/semester-recap-cover.jpg",
        startsAt: "2026-12-01T00:00:00Z",
        expireAt: "2027-02-01T00:00:00Z",
      },
      {
        id: "school-matched",
        pluginId: tuition.id,
        tagline: { zh: "算算单节课多少钱" },
        schoolId: "ysu",
      },
      {
        id: "school-mismatched",
        pluginId: tuition.id,
        tagline: { zh: "其他学校专属" },
        schoolId: "other-school",
      },
      {
        id: "not-started",
        pluginId: recap.id,
        tagline: { zh: "未来生效" },
        startsAt: "2027-01-01T00:00:00Z",
      },
      {
        id: "expired",
        pluginId: recap.id,
        tagline: { zh: "已过期" },
        expireAt: "2026-12-01T00:00:00Z",
      },
      {
        id: "withdrawn-target",
        pluginId: archived.id,
        tagline: { zh: "已下架" },
      },
      {
        id: "missing-target",
        pluginId: "unknown.plugin",
        tagline: { zh: "不兼容或不存在" },
      },
    ]

    const nowMs = Date.parse("2026-12-19T00:00:00Z")
    const active = selectActiveFeaturedItems(featured, [recap, tuition, archived], {
      scopeId: "ysu",
      nowMs,
    })

    expect(active.map((entry) => entry.item.id)).toEqual(["active-global", "school-matched"])
  })

  it("renders editorial cover cards and gradient fallback cleanly", () => {
    const recap = makePlugin("orahako.semester-recap", "学期终总结")
    const items = selectActiveFeaturedItems(
      [
        {
          id: "recap-2026",
          pluginId: recap.id,
          eyebrow: { zh: "年末特辑" },
          title: { zh: "2026 学期终总结" },
          tagline: { zh: "看看这学期上了多少课、考了多少试" },
          coverImage: "/dev-preview/semester-recap-cover.jpg",
        },
      ],
      [recap]
    )

    const html = renderToStaticMarkup(
      <FeaturedSpotlightSection
        items={items}
        locale="zh"
        appVersion="0.15.0"
        platform="web"
        nativeCapabilities={[]}
        installedById={new Map()}
        installing={[]}
        busyId={null}
        locked={false}
        t={(key) => String(key)}
        renderIcon={() => <span data-test-icon="">icon</span>}
        onInstallRelease={() => {}}
      />
    )

    expect(html).toContain('data-market-featured=""')
    expect(html).toContain('data-market-featured-card="recap-2026"')
    expect(html).toContain("/dev-preview/semester-recap-cover.jpg")
    expect(html).toContain("年末特辑")
    expect(html).toContain("2026 学期终总结")
    expect(html).toContain("看看这学期上了多少课、考了多少试")
  })
})
