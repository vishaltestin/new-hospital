import { redirect } from "next/navigation"

import { getSessionContext } from "@/lib/auth/session"

export default async function RootPage() {
  const context = await getSessionContext()
  if (!context) redirect("/login")
  redirect(context.can("dashboard:view") ? "/dashboard" : "/portal")
}
