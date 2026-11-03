"use client"

import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts"

const GENDER_COLORS: Record<string, string> = {
  Male: "var(--chart-1)",
  Female: "var(--chart-2)",
  Other: "var(--chart-3)",
  Undisclosed: "var(--chart-4)",
}

const AXIS_STYLE = {
  fontSize: 11,
  fill: "var(--muted-foreground)",
}

const TOOLTIP_STYLE = {
  background: "var(--popover)",
  border: "1px solid var(--border)",
  borderRadius: "var(--radius-md)",
  fontSize: 12,
  color: "var(--popover-foreground)",
}

export function RegistrationTrend({
  data,
}: {
  data: { label: string; registrations: number }[]
}) {
  return (
    <ResponsiveContainer width="100%" height={220}>
      <AreaChart
        data={data}
        margin={{ top: 4, right: 8, bottom: 0, left: -18 }}
      >
        <defs>
          <linearGradient id="registrationFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--chart-2)" stopOpacity={0.35} />
            <stop offset="100%" stopColor="var(--chart-2)" stopOpacity={0.02} />
          </linearGradient>
        </defs>
        <CartesianGrid
          strokeDasharray="3 3"
          stroke="var(--border)"
          vertical={false}
        />
        <XAxis
          dataKey="label"
          tick={AXIS_STYLE}
          tickLine={false}
          axisLine={false}
        />
        <YAxis
          tick={AXIS_STYLE}
          tickLine={false}
          axisLine={false}
          allowDecimals={false}
        />
        <Tooltip
          contentStyle={TOOLTIP_STYLE}
          cursor={{ stroke: "var(--border)" }}
        />
        <Area
          type="monotone"
          dataKey="registrations"
          stroke="var(--chart-2)"
          strokeWidth={2}
          fill="url(#registrationFill)"
          name="Registrations"
        />
      </AreaChart>
    </ResponsiveContainer>
  )
}

export function GenderBreakdown({
  data,
}: {
  data: { name: string; value: number }[]
}) {
  return (
    <ResponsiveContainer width="100%" height={220}>
      <PieChart>
        <Pie
          data={data}
          dataKey="value"
          nameKey="name"
          innerRadius={52}
          outerRadius={78}
          paddingAngle={2}
          stroke="var(--background)"
          strokeWidth={2}
        >
          {data.map((entry) => (
            <Cell
              key={entry.name}
              fill={GENDER_COLORS[entry.name] ?? "var(--chart-5)"}
            />
          ))}
        </Pie>
        <Legend
          verticalAlign="bottom"
          height={28}
          iconType="circle"
          formatter={(value) => (
            <span style={{ fontSize: 11, color: "var(--muted-foreground)" }}>
              {value}
            </span>
          )}
        />
        <Tooltip contentStyle={TOOLTIP_STYLE} />
      </PieChart>
    </ResponsiveContainer>
  )
}

export function AuditActivityChart({
  data,
}: {
  data: { action: string; count: number }[]
}) {
  return (
    <ResponsiveContainer width="100%" height={200}>
      <BarChart data={data} margin={{ top: 4, right: 8, bottom: 0, left: -22 }}>
        <CartesianGrid
          strokeDasharray="3 3"
          stroke="var(--border)"
          vertical={false}
        />
        <XAxis
          dataKey="action"
          tick={AXIS_STYLE}
          tickLine={false}
          axisLine={false}
        />
        <YAxis
          tick={AXIS_STYLE}
          tickLine={false}
          axisLine={false}
          allowDecimals={false}
        />
        <Tooltip
          contentStyle={TOOLTIP_STYLE}
          cursor={{ fill: "var(--muted)" }}
        />
        <Bar
          dataKey="count"
          fill="var(--chart-3)"
          radius={[4, 4, 0, 0]}
          name="Events"
        />
      </BarChart>
    </ResponsiveContainer>
  )
}
