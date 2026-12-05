"use client"

import Link from "next/link"
import { useState } from "react"
import { Menu, Phone } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet"

export function SiteMobileNav({
  items,
  account,
  phone,
}: {
  items: readonly { href: string; label: string }[]
  account: { href: string; label: string } | null
  phone: string | null
}) {
  const [open, setOpen] = useState(false)
  const close = () => setOpen(false)
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button variant="ghost" size="icon" className="rounded-none lg:hidden" aria-label="Open menu">
          <Menu className="size-5" />
        </Button>
      </SheetTrigger>
      <SheetContent side="right" className="w-[320px] gap-0 rounded-none p-0">
        <SheetHeader className="border-b border-slate-200 px-6 py-5">
          <SheetTitle className="text-left text-[11px] font-semibold uppercase tracking-[0.2em] text-slate-500">Menu</SheetTitle>
        </SheetHeader>
        <nav aria-label="Mobile" className="flex flex-col px-6">
          {[{ href: "/", label: "Home" }, ...items].map((item) => (
            <Link
              key={item.href}
              href={item.href}
              onClick={close}
              className="border-b border-slate-200 py-4 text-[22px] font-editorial font-normal tracking-[-0.015em] text-[#0B1F3A] hover:text-primary"
            >
              {item.label}
            </Link>
          ))}
        </nav>
        <div className="mt-auto flex flex-col gap-3 p-6">
          <Link href="/book" onClick={close} className="flex h-12 items-center justify-center bg-primary font-semibold text-white">
            Book an appointment
          </Link>
          <Link
            href={account?.href ?? "/login"}
            onClick={close}
            className="flex h-12 items-center justify-center border border-[#0B1F3A]/20 font-semibold text-[#0B1F3A]"
          >
            {account?.label ?? "Patient portal"}
          </Link>
          {phone ? (
            <a
              href={`tel:${phone.replace(/\s/g, "")}`}
              className="mt-2 flex items-center justify-center gap-2 bg-[#0B1F3A] py-3 text-sm font-medium text-white"
            >
              <Phone className="size-4" aria-hidden /> Emergency {phone}
            </a>
          ) : null}
        </div>
      </SheetContent>
    </Sheet>
  )
}
