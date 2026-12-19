import type { ComponentType } from "react"
import { cn } from "@orahako/ui-primitives"

export interface CategoryCardItem {
  readonly id: string
  readonly label: string
  readonly count: number
  readonly Icon: ComponentType<{ className?: string }>
}

const CATEGORY_CARD_GRADIENTS: Readonly<Record<string, string>> = {
  all: "from-zinc-600/90 via-slate-600/85 to-zinc-700/85 dark:from-zinc-700/85 dark:via-slate-800/82 dark:to-zinc-900/85",
  appearance:
    "from-violet-500/90 via-purple-500/85 to-fuchsia-500/80 dark:from-violet-600/80 dark:via-purple-700/78 dark:to-fuchsia-800/72",
  campus:
    "from-lime-500/90 via-emerald-500/85 to-teal-500/80 dark:from-lime-600/78 dark:via-emerald-700/76 dark:to-teal-800/72",
  academic:
    "from-lime-500/90 via-emerald-500/85 to-teal-500/80 dark:from-lime-600/78 dark:via-emerald-700/76 dark:to-teal-800/72",
  toybox:
    "from-amber-500/92 via-orange-500/86 to-yellow-500/80 dark:from-amber-600/80 dark:via-orange-700/78 dark:to-amber-800/74",
  entertainment:
    "from-amber-500/92 via-orange-500/86 to-yellow-500/80 dark:from-amber-600/80 dark:via-orange-700/78 dark:to-amber-800/74",
  game: "from-amber-500/92 via-orange-500/86 to-yellow-500/80 dark:from-amber-600/80 dark:via-orange-700/78 dark:to-amber-800/74",
  redshitone:
    "from-rose-500/90 via-red-500/85 to-pink-600/80 dark:from-rose-600/80 dark:via-red-700/78 dark:to-pink-900/74",
  tools:
    "from-sky-500/90 via-blue-500/86 to-indigo-500/82 dark:from-sky-600/80 dark:via-blue-700/78 dark:to-indigo-800/74",
  utility:
    "from-sky-500/90 via-blue-500/86 to-indigo-500/82 dark:from-sky-600/80 dark:via-blue-700/78 dark:to-indigo-800/74",
  lifestyle:
    "from-rose-500/88 via-pink-500/84 to-fuchsia-500/80 dark:from-rose-600/78 dark:via-pink-700/76 dark:to-fuchsia-800/70",
}

const FALLBACK_CARD_GRADIENTS = [
  "from-sky-500/90 via-cyan-500/85 to-teal-500/80 dark:from-sky-600/78 dark:via-cyan-700/76 dark:to-teal-800/72",
  "from-rose-500/88 via-pink-500/84 to-fuchsia-500/78 dark:from-rose-600/78 dark:via-pink-700/76 dark:to-fuchsia-800/72",
  "from-amber-500/90 via-orange-500/85 to-yellow-500/78 dark:from-amber-600/78 dark:via-orange-700/76 dark:to-yellow-800/70",
  "from-indigo-500/90 via-blue-500/85 to-sky-500/80 dark:from-indigo-600/78 dark:via-blue-700/76 dark:to-sky-800/72",
  "from-emerald-500/90 via-teal-500/85 to-cyan-500/80 dark:from-emerald-600/78 dark:via-teal-700/76 dark:to-cyan-800/72",
] as const

function resolveCategoryCardGradient(categoryId: string): string {
  const key = categoryId.toLowerCase()
  if (CATEGORY_CARD_GRADIENTS[key]) return CATEGORY_CARD_GRADIENTS[key]
  let hash = 0
  for (let i = 0; i < key.length; i += 1) {
    hash = (hash * 31 + key.charCodeAt(i)) >>> 0
  }
  return FALLBACK_CARD_GRADIENTS[hash % FALLBACK_CARD_GRADIENTS.length]!
}

export interface CategoryCardsGridProps {
  readonly items: readonly CategoryCardItem[]
  readonly onSelectCategory: (categoryId: string) => void
}

export function CategoryCardsGrid({ items, onSelectCategory }: CategoryCardsGridProps) {
  if (items.length === 0) return null

  return (
    <div data-market-category-cards="" className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      {items.map((item) => {
        const Icon = item.Icon
        const gradient = resolveCategoryCardGradient(item.id)
        return (
          <button
            key={item.id}
            type="button"
            data-market-category-card={item.id}
            {...(item.id === "all" ? { "data-market-browse-all": "" } : {})}
            onClick={() => onSelectCategory(item.id)}
            className={cn(
              "group relative flex h-[92px] cursor-pointer flex-col justify-end overflow-hidden rounded-[18px] bg-gradient-to-br p-3.5 text-left shadow-xs ring-1 ring-black/6 transition-transform duration-200 ease-out active:scale-[0.97] sm:h-[100px] sm:p-4 dark:ring-white/10",
              gradient
            )}
          >
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-2 -right-2 flex size-18 items-center justify-center rounded-full bg-white/14 text-white/30 transition-transform duration-300 ease-out group-hover:scale-108 sm:size-20"
            >
              <Icon className="size-10 -rotate-10 sm:size-11" />
            </div>
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-black/28 to-transparent"
            />
            <div className="relative z-10 flex items-baseline gap-1.5">
              <span className="line-clamp-1 text-[15px] leading-snug font-semibold tracking-tight text-white drop-shadow-xs">
                {item.label}
              </span>
              <span className="shrink-0 text-xs font-medium text-white/80"> {item.count}</span>
            </div>
          </button>
        )
      })}
    </div>
  )
}
