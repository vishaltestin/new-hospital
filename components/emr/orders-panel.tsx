"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { Loader2, Plus, X } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  OrderPriorityBadge,
  OrderStatusBadge,
} from "@/components/clinical/status-badges"
import { createClinicalOrder, updateOrderStatus } from "@/lib/actions/emr"
import {
  ORDER_PRIORITIES,
  ORDER_PRIORITY_LABELS,
  ORDER_TYPES,
  ORDER_TYPE_LABELS,
} from "@/lib/validation/clinical"
import { formatDateTime } from "@/lib/format"

export interface OrderRow {
  id: string
  orderNo: string
  type: string
  priority: string
  status: string
  summary: string
  details: string | null
  orderedAt: Date
  orderedBy: { name: string } | null
}

const QUICK_ORDERS = ["CBC", "Chest X-ray PA", "ECG", "HbA1c", "Urine routine"]

export function OrdersPanel({
  patientId,
  encounterId,
  admissionId,
  orders,
  canWrite,
  canManage,
}: {
  patientId: string
  encounterId?: string
  admissionId?: string
  orders: OrderRow[]
  canWrite: boolean
  canManage: boolean
}) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const [type, setType] = useState<"LAB" | "RADIOLOGY" | "PHARMACY">("LAB")
  const [priority, setPriority] = useState<"ROUTINE" | "URGENT" | "STAT">(
    "ROUTINE"
  )
  const [summary, setSummary] = useState("")

  function create() {
    startTransition(async () => {
      const result = await createClinicalOrder({
        patientId,
        encounterId,
        admissionId,
        type,
        priority,
        summary,
      })
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      toast.success(result.message ?? "Order placed")
      setSummary("")
      router.refresh()
    })
  }

  function move(
    orderId: string,
    status: "IN_PROGRESS" | "COMPLETED" | "CANCELLED"
  ) {
    startTransition(async () => {
      const result = await updateOrderStatus({ orderId, status })
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      toast.success(result.message ?? "Updated")
      router.refresh()
    })
  }

  return (
    <div className="space-y-3">
      {canWrite ? (
        <div className="space-y-2 rounded-md border border-dashed p-2.5">
          <div className="flex flex-wrap gap-2">
            <Select
              value={type}
              onValueChange={(value) => setType(value as typeof type)}
            >
              <SelectTrigger className="h-8 w-[150px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ORDER_TYPES.map((option) => (
                  <SelectItem key={option} value={option}>
                    {ORDER_TYPE_LABELS[option]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select
              value={priority}
              onValueChange={(value) => setPriority(value as typeof priority)}
            >
              <SelectTrigger className="h-8 w-[130px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ORDER_PRIORITIES.map((option) => (
                  <SelectItem key={option} value={option}>
                    {ORDER_PRIORITY_LABELS[option]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Input
              value={summary}
              onChange={(event) => setSummary(event.target.value)}
              placeholder="What are you ordering?"
              className="h-8 flex-1"
            />
            <Button
              size="sm"
              disabled={isPending || summary.trim().length < 2}
              onClick={create}
            >
              {isPending ? <Loader2 className="animate-spin" /> : <Plus />}
              Order
            </Button>
          </div>
          <div className="flex flex-wrap gap-1">
            {QUICK_ORDERS.map((quick) => (
              <Button
                key={quick}
                type="button"
                size="xs"
                variant="ghost"
                onClick={() => setSummary(quick)}
              >
                {quick}
              </Button>
            ))}
          </div>
        </div>
      ) : null}

      {orders.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No orders on this encounter.
        </p>
      ) : (
        <ul className="space-y-1.5">
          {orders.map((order) => (
            <li
              key={order.id}
              className="flex flex-wrap items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs"
            >
              <span className="font-mono text-[10px]">{order.orderNo}</span>
              <span className="font-medium">
                {ORDER_TYPE_LABELS[
                  order.type as keyof typeof ORDER_TYPE_LABELS
                ] ?? order.type}
              </span>
              <span className="truncate">{order.summary}</span>
              <OrderPriorityBadge priority={order.priority} />
              <OrderStatusBadge status={order.status} />
              <span className="ml-auto text-muted-foreground">
                {order.orderedBy?.name ?? "—"} ·{" "}
                {formatDateTime(order.orderedAt)}
              </span>
              {canManage && order.status === "ORDERED" ? (
                <Button
                  size="xs"
                  variant="ghost"
                  disabled={isPending}
                  onClick={() => move(order.id, "IN_PROGRESS")}
                >
                  Start
                </Button>
              ) : null}
              {canManage &&
              ["ORDERED", "IN_PROGRESS"].includes(order.status) ? (
                <>
                  <Button
                    size="xs"
                    variant="ghost"
                    disabled={isPending}
                    onClick={() => move(order.id, "COMPLETED")}
                  >
                    Complete
                  </Button>
                  <Button
                    size="xs"
                    variant="ghost"
                    disabled={isPending}
                    onClick={() => move(order.id, "CANCELLED")}
                  >
                    <X /> Cancel
                  </Button>
                </>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
