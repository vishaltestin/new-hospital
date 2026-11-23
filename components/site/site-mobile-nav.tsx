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
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button variant="ghost" size="icon" className="lg:hidden" aria-label="Open menu">
          <Menu className="size-5" />
        </Button>
      </SheetTrigger>
      <SheetContent side="right" className="w-[300px] p-0">
        <SheetHeader className="border-b px-5 py-4">
          <SheetTitle className="text-left">Menu</SheetTitle>
        </SheetHeader>
        <nav aria-label="Mobile" className="flex flex-col p-3">
          <Link href="/" onClick={() => setOpen(false)} className="rounded-md px-3 py-2.5 text-[15px] font-medium hover:bg-slate-100">
            Home
          </Link>
          {items.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setOpen(false)}
              className="rounded-md px-3 py-2.5 text-[15px] font-medium hover:bg-slate-100"
            >
              {item.label}
            </Link>
          ))}
        </nav>
        <div className="flex flex-col gap-2 border-t p-5">
          <Button asChild onClick={() => setOpen(false)}>
            <Link href="/book">Book appointment</Link>
          </Button>
          <Button asChild variant="outline" onClick={() => setOpen(false)}>
            <Link href={account?.href ?? "/login"}>{account?.label ?? "Sign in"}</Link>
          </Button>
          {phone ? (
            <a
              href={`tel:${phone.replace(/\s/g, "")}`}
              className="mt-2 flex items-center justify-center gap-2 rounded-md bg-red-50 px-3 py-2.5 text-sm font-medium text-red-700"
            >
              <Phone className="size-4" aria-hidden /> Emergency {phone}
            </a>
          ) : null}
        </div>
      </SheetContent>
    </Sheet>
  )
}
