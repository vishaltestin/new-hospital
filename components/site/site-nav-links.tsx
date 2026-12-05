"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"

import { cn } from "@/lib/utils"

export function SiteNavLinks({ items }: { items: readonly { href: string; label: string }[] }) {
  const pathname = usePathname()
  return (
    <nav aria-label="Main" className="hidden h-full items-stretch gap-7 lg:flex">
      {items.map((item) => {
        const active = pathname === item.href || pathname.startsWith(`${item.href}/`)
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "relative flex items-center text-[14.5px] font-medium text-slate-600 transition-colors hover:text-[#0B1F3A]",
              "after:absolute after:inset-x-0 after:bottom-0 after:h-[2px] after:scale-x-0 after:bg-primary after:transition-transform hover:after:scale-x-100",
              active && "text-[#0B1F3A] after:scale-x-100"
            )}
          >
            {item.label}
          </Link>
        )
      })}
    </nav>
  )
}
