"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { useForm, type Resolver } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { Loader2, Pencil, Plus } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form"
import { createDepartment, updateDepartment } from "@/lib/actions/admin"
import { departmentSchema, type DepartmentInput } from "@/lib/validation/role"

export interface EditableDepartment {
  id: string
  name: string
  code: string
  type: DepartmentInput["type"]
  description: string | null
  location: string | null
  phone: string | null
  costCenter: string | null
}

export function CreateDepartmentDialog({
  facilityId,
  department,
  open: controlledOpen,
  onOpenChange,
}: {
  facilityId: string
  /** When provided, the dialog edits this department instead of creating one. */
  department?: EditableDepartment
  open?: boolean
  onOpenChange?: (open: boolean) => void
}) {
  const router = useRouter()
  const [internalOpen, setInternalOpen] = useState(false)
  const open = controlledOpen ?? internalOpen
  const setOpen = onOpenChange ?? setInternalOpen
  const isEdit = Boolean(department)
  const [isPending, startTransition] = useTransition()

  const form = useForm<DepartmentInput>({
    resolver: zodResolver(
      departmentSchema
    ) as Resolver<DepartmentInput> as never,
    defaultValues: {
      name: department?.name ?? "",
      code: department?.code ?? "",
      type: department?.type ?? "CLINICAL",
      description: department?.description ?? "",
      location: department?.location ?? "",
      phone: department?.phone ?? "",
      costCenter: department?.costCenter ?? "",
      facilityId,
    },
  })

  function onSubmit(values: DepartmentInput) {
    startTransition(async () => {
      const result = department
        ? await updateDepartment({ ...values, id: department.id })
        : await createDepartment(values)

      if (!result.ok) {
        toast.error(result.error)
        if (result.fieldErrors?.code) {
          form.setError("code", { message: result.fieldErrors.code[0] })
        }
        return
      }

      toast.success(isEdit ? "Department updated" : "Department created")
      if (!isEdit) form.reset({ ...form.formState.defaultValues, facilityId })
      setOpen(false)
      router.refresh()
    })
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {isEdit ? null : (
        <DialogTrigger asChild>
          <Button size="sm">
            <Plus /> New department
          </Button>
        </DialogTrigger>
      )}
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{isEdit ? `Edit ${department?.name}` : "Create department"}</DialogTitle>
          <DialogDescription>
            Departments drive clinical assignment, data scoping and cost-centre
            reporting.
          </DialogDescription>
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <FormField
                control={form.control}
                name="name"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Name *</FormLabel>
                    <FormControl>
                      <Input {...field} placeholder="Cardiology" />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="code"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Code *</FormLabel>
                    <FormControl>
                      <Input
                        {...field}
                        className="font-mono uppercase"
                        placeholder="CARD"
                        onChange={(event) =>
                          field.onChange(event.target.value.toUpperCase())
                        }
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            <FormField
              control={form.control}
              name="type"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Type</FormLabel>
                  <Select value={field.value} onValueChange={field.onChange}>
                    <FormControl>
                      <SelectTrigger className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      <SelectItem value="CLINICAL">Clinical</SelectItem>
                      <SelectItem value="DIAGNOSTIC">Diagnostic</SelectItem>
                      <SelectItem value="SUPPORT">Support</SelectItem>
                      <SelectItem value="ADMINISTRATIVE">
                        Administrative
                      </SelectItem>
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )}
            />

            <div className="grid grid-cols-2 gap-4">
              <FormField
                control={form.control}
                name="location"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Location</FormLabel>
                    <FormControl>
                      <Input
                        {...field}
                        value={field.value ?? ""}
                        placeholder="Block B, 2nd floor"
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="phone"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Extension</FormLabel>
                    <FormControl>
                      <Input {...field} value={field.value ?? ""} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            <FormField
              control={form.control}
              name="description"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Description</FormLabel>
                  <FormControl>
                    <Textarea {...field} value={field.value ?? ""} rows={2} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={isPending}>
                {isPending ? (
                  <Loader2 className="animate-spin" />
                ) : isEdit ? (
                  <Pencil />
                ) : (
                  <Plus />
                )}
                {isEdit ? "Save changes" : "Create department"}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  )
}
