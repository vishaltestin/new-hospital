"use client"

import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts"

const AXIS_STYLE = {
  fontSize: 11,
  fill: "var(--muted-foreground)",
}

const TOOLTIP_STYLE = {
  background: "var(--popover)",
  border: "1px solid var(--border)",
  borderRadius: "10px",
  fontSize: 12,
  color: "var(--popover-foreground)",
  boxShadow: "var(--elev-2)",
  padding: "8px 10px",
}

const compactInr = new Intl.NumberFormat("en-IN", {
  notation: "compact",
  maximumFractionDigits: 1,
})

const fullInr = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0,
})

/** Billed vs collected — the revenue cycle in one picture. */
export function RevenueFlowChart({
  data,
}: {
  data: { label: string; billed: number; collected: number }[]
}) {
  return (
    <ResponsiveContainer width="100%" height={250}>
      <AreaChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -6 }}>
        <defs>
          <linearGradient id="dash-billed" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--chart-2)" stopOpacity={0} />
            <stop offset="100%" stopColor="var(--chart-2)" stopOpacity={0} />
          </linearGradient>
          <linearGradient id="dash-collected" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--chart-1)" stopOpacity={0.1} />
            <stop offset="100%" stopColor="var(--chart-1)" stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid strokeDasharray="2 4" stroke="var(--border)" vertical={false} />
        <XAxis dataKey="label" tickLine={false} axisLine={false} tick={AXIS_STYLE} dy={6} />
        <YAxis
          tickLine={false}
          axisLine={false}
          tick={AXIS_STYLE}
          width={52}
          tickFormatter={(value: number) => `₹${compactInr.format(value)}`}
        />
        <Tooltip
          contentStyle={TOOLTIP_STYLE}
          cursor={{ stroke: "var(--border)", strokeWidth: 1 }}
          formatter={(value, name) => [
            fullInr.format(Number(value)),
            name === "billed" ? "Billed" : "Collected",
          ]}
        />
        <Area
          animationDuration={650}
          type="monotone"
          dataKey="billed"
          stroke="var(--chart-2)"
          strokeWidth={1.6}
          strokeDasharray="4 3"
          fill="url(#dash-billed)"
        />
        <Area
          animationDuration={650}
          type="monotone"
          dataKey="collected"
          stroke="var(--chart-1)"
          strokeWidth={2.2}
          fill="url(#dash-collected)"
          activeDot={{ r: 4, strokeWidth: 2, stroke: "var(--card)" }}
        />
      </AreaChart>
    </ResponsiveContainer>
  )
}

/** Monthly OPD footfall used when the user cannot see finance. */
export function FootfallChart({
  data,
}: {
  data: { label: string; visits: number }[]
}) {
  return (
    <ResponsiveContainer width="100%" height={250}>
      <AreaChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -18 }}>
        <defs>
          <linearGradient id="dash-footfall" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--chart-1)" stopOpacity={0.3} />
            <stop offset="100%" stopColor="var(--chart-1)" stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid strokeDasharray="2 4" stroke="var(--border)" vertical={false} />
        <XAxis dataKey="label" tickLine={false} axisLine={false} tick={AXIS_STYLE} dy={6} />
        <YAxis tickLine={false} axisLine={false} tick={AXIS_STYLE} allowDecimals={false} />
        <Tooltip contentStyle={TOOLTIP_STYLE} formatter={(value) => [value, "Visits"]} />
        <Area
          animationDuration={650}
          type="monotone"
          dataKey="visits"
          stroke="var(--chart-1)"
          strokeWidth={2.2}
          fill="url(#dash-footfall)"
        />
      </AreaChart>
    </ResponsiveContainer>
  )
}
