"use client"

import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  RadialBar,
  RadialBarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts"

const AXIS_STYLE = { fontSize: 11, fill: "var(--muted-foreground)" }

const TOOLTIP_STYLE = {
  background: "var(--popover)",
  border: "1px solid var(--border)",
  borderRadius: "var(--radius-md)",
  fontSize: 12,
  color: "var(--popover-foreground)",
}

const PALETTE = [
  "var(--chart-1)",
  "var(--chart-2)",
  "var(--chart-3)",
  "var(--chart-4)",
  "var(--chart-5)",
  "var(--chart-2)",
  "var(--chart-3)",
  "var(--chart-4)",
]

function inr(value: number) {
  if (Math.abs(value) >= 10_000_000) return `₹${(value / 10_000_000).toFixed(1)}Cr`
  if (Math.abs(value) >= 100_000) return `₹${(value / 100_000).toFixed(1)}L`
  if (Math.abs(value) >= 1_000) return `₹${(value / 1_000).toFixed(0)}k`
  return `₹${value}`
}

/** Billed against collected, month by month. */
export function RevenueTrend({
  data,
}: {
  data: { label: string; billed: number; collected: number }[]
}) {
  return (
    <ResponsiveContainer width="100%" height={240}>
      <AreaChart data={data} margin={{ top: 4, right: 8, bottom: 0, left: -8 }}>
        <defs>
          <linearGradient id="billedFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--chart-1)" stopOpacity={0.3} />
            <stop offset="100%" stopColor="var(--chart-1)" stopOpacity={0.02} />
          </linearGradient>
          <linearGradient id="collectedFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--chart-2)" stopOpacity={0.3} />
            <stop offset="100%" stopColor="var(--chart-2)" stopOpacity={0.02} />
          </linearGradient>
        </defs>
        <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
        <XAxis dataKey="label" tick={AXIS_STYLE} tickLine={false} axisLine={false} />
        <YAxis tick={AXIS_STYLE} tickLine={false} axisLine={false} tickFormatter={inr} width={54} />
        <Tooltip contentStyle={TOOLTIP_STYLE} formatter={(value) => inr(Number(value ?? 0))} />
        <Legend verticalAlign="top" height={26} iconType="circle" formatter={(value) => <span style={{ fontSize: 11, color: "var(--muted-foreground)" }}>{value}</span>} />
        <Area
          type="monotone"
          dataKey="billed"
          name="Billed"
          stroke="var(--chart-1)"
          strokeWidth={2}
          fill="url(#billedFill)"
        />
        <Area
          type="monotone"
          dataKey="collected"
          name="Collected"
          stroke="var(--chart-2)"
          strokeWidth={2}
          fill="url(#collectedFill)"
        />
      </AreaChart>
    </ResponsiveContainer>
  )
}

/** Revenue by service line, as a horizontal bar chart. */
export function RevenueByDepartment({
  data,
}: {
  data: { name: string; value: number }[]
}) {
  return (
    <ResponsiveContainer width="100%" height={240}>
      <BarChart data={data} layout="vertical" margin={{ top: 4, right: 12, bottom: 0, left: 8 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" horizontal={false} />
        <XAxis type="number" tick={AXIS_STYLE} tickLine={false} axisLine={false} tickFormatter={inr} />
        <YAxis
          type="category"
          dataKey="name"
          tick={AXIS_STYLE}
          tickLine={false}
          axisLine={false}
          width={92}
        />
        <Tooltip contentStyle={TOOLTIP_STYLE} formatter={(value) => inr(Number(value ?? 0))} />
        <Bar dataKey="value" name="Revenue" radius={[0, 4, 4, 0]}>
          {data.map((entry, index) => (
            <Cell key={entry.name} fill={PALETTE[index % PALETTE.length]} />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  )
}

/** Booked, seen and missed, per month. */
export function OpdFootfall({
  data,
}: {
  data: { label: string; booked: number; seen: number; missed: number }[]
}) {
  return (
    <ResponsiveContainer width="100%" height={240}>
      <BarChart data={data} margin={{ top: 4, right: 8, bottom: 0, left: -18 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
        <XAxis dataKey="label" tick={AXIS_STYLE} tickLine={false} axisLine={false} />
        <YAxis tick={AXIS_STYLE} tickLine={false} axisLine={false} allowDecimals={false} />
        <Tooltip contentStyle={TOOLTIP_STYLE} />
        <Legend verticalAlign="top" height={26} iconType="circle" formatter={(value) => <span style={{ fontSize: 11, color: "var(--muted-foreground)" }}>{value}</span>} />
        <Bar dataKey="seen" name="Seen" stackId="a" fill="var(--chart-2)" radius={[0, 0, 0, 0]} />
        <Bar dataKey="missed" name="No-show" stackId="a" fill="var(--chart-4)" />
        <Line type="monotone" dataKey="booked" name="Booked" stroke="var(--chart-1)" strokeWidth={2} />
      </BarChart>
    </ResponsiveContainer>
  )
}

/** Occupancy per ward, as a ranked bar. */
export function OccupancyBars({
  data,
}: {
  data: { name: string; occupancy: number; occupied: number; total: number }[]
}) {
  return (
    <ResponsiveContainer width="100%" height={240}>
      <BarChart data={data} margin={{ top: 4, right: 8, bottom: 0, left: -18 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
        <XAxis dataKey="name" tick={AXIS_STYLE} tickLine={false} axisLine={false} interval={0} angle={-12} textAnchor="end" height={44} />
        <YAxis tick={AXIS_STYLE} tickLine={false} axisLine={false} domain={[0, 100]} unit="%" />
        <Tooltip contentStyle={TOOLTIP_STYLE} formatter={(value) => `${Number(value ?? 0)}%`} />
        <Bar dataKey="occupancy" name="Occupancy" radius={[4, 4, 0, 0]} fill="var(--chart-3)" />
      </BarChart>
    </ResponsiveContainer>
  )
}

/** Payer mix — who actually settles the bill. */
export function PayerMix({
  data,
}: {
  data: { name: string; value: number; share: number }[]
}) {
  return (
    <ResponsiveContainer width="100%" height={240}>
      <PieChart>
        <Pie
          data={data}
          dataKey="value"
          nameKey="name"
          innerRadius={54}
          outerRadius={80}
          paddingAngle={2}
          stroke="var(--background)"
          strokeWidth={2}
        >
          {data.map((entry, index) => (
            <Cell key={entry.name} fill={PALETTE[index % PALETTE.length]} />
          ))}
        </Pie>
        <Tooltip contentStyle={TOOLTIP_STYLE} formatter={(value) => inr(Number(value ?? 0))} />
        <Legend
          verticalAlign="bottom"
          height={28}
          iconType="circle"
          formatter={(value) => (
            <span style={{ fontSize: 11, color: "var(--muted-foreground)" }}>{value}</span>
          )}
        />
      </PieChart>
    </ResponsiveContainer>
  )
}

/** Stock value by category. */
export function StockValueChart({
  data,
}: {
  data: { name: string; value: number }[]
}) {
  return (
    <ResponsiveContainer width="100%" height={220}>
      <BarChart data={data} margin={{ top: 4, right: 8, bottom: 0, left: -18 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
        <XAxis dataKey="name" tick={AXIS_STYLE} tickLine={false} axisLine={false} interval={0} angle={-14} textAnchor="end" height={48} />
        <YAxis tick={AXIS_STYLE} tickLine={false} axisLine={false} tickFormatter={inr} />
        <Tooltip contentStyle={TOOLTIP_STYLE} formatter={(value) => inr(Number(value ?? 0))} />
        <Bar dataKey="value" name="Stock value" radius={[4, 4, 0, 0]} fill="var(--chart-5)" />
      </BarChart>
    </ResponsiveContainer>
  )
}

/** Payroll cost per month. */
export function PayrollTrend({
  data,
}: {
  data: { label: string; gross: number; net: number; employerPf: number }[]
}) {
  return (
    <ResponsiveContainer width="100%" height={220}>
      <LineChart data={data} margin={{ top: 4, right: 8, bottom: 0, left: -8 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
        <XAxis dataKey="label" tick={AXIS_STYLE} tickLine={false} axisLine={false} />
        <YAxis tick={AXIS_STYLE} tickLine={false} axisLine={false} tickFormatter={inr} width={54} />
        <Tooltip contentStyle={TOOLTIP_STYLE} formatter={(value) => inr(Number(value ?? 0))} />
        <Legend verticalAlign="top" height={26} iconType="circle" formatter={(value) => <span style={{ fontSize: 11, color: "var(--muted-foreground)" }}>{value}</span>} />
        <Line type="monotone" dataKey="gross" name="Gross" stroke="var(--chart-1)" strokeWidth={2} dot={false} />
        <Line type="monotone" dataKey="net" name="Net paid" stroke="var(--chart-2)" strokeWidth={2} dot={false} />
        <Line type="monotone" dataKey="employerPf" name="Employer PF" stroke="var(--chart-3)" strokeWidth={2} dot={false} />
      </LineChart>
    </ResponsiveContainer>
  )
}

/** A single ratio as a radial gauge — used for occupancy and TAT compliance. */
export function Gauge({
  value,
  label,
  color = "var(--chart-2)",
}: {
  value: number
  label: string
  color?: string
}) {
  const data = [{ name: label, value: Math.min(100, Math.max(0, value)), fill: color }]
  return (
    <div className="relative">
      <ResponsiveContainer width="100%" height={150}>
        <RadialBarChart
          data={data}
          innerRadius="70%"
          outerRadius="100%"
          startAngle={210}
          endAngle={-30}
        >
          <RadialBar dataKey="value" cornerRadius={6} background={{ fill: "var(--muted)" }} />
        </RadialBarChart>
      </ResponsiveContainer>
      <div className="pointer-events-none absolute inset-x-0 bottom-6 text-center">
        <p className="text-xl font-semibold">{value}%</p>
        <p className="text-[11px] text-muted-foreground">{label}</p>
      </div>
    </div>
  )
}
