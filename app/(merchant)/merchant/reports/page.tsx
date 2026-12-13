"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, FileText, Printer, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Empty, HourBars, PageHeader, Tile, money, paymentLabel } from "@/components/merchant/ops-ui";
import { dateKey, useDailyReport } from "@/lib/hooks/use-merchant-ops";
import { cn } from "@/lib/utils";

const MIX: Record<string, string> = { CASH: "bg-emerald-500", CARD: "bg-primary", TRANSFER: "bg-sky-500", MOBILE_MONEY: "bg-orange-400", STORE_CREDIT: "bg-violet-500" };

export default function DailyReportPage() {
  const [date, setDate] = useState(dateKey(new Date()));
  const { data, isLoading } = useDailyReport(date);
  const currency = data?.currency ?? "NGN";
  const m = (value: unknown) => money(currency, value);

  const summary = data?.summary;
  const unconfirmedCount = summary ? (summary.awaitingCount ?? 0) + (summary.disputedCount ?? 0) : 0;
  const unconfirmedTotal = summary ? (summary.awaitingTotal ?? 0) + (summary.disputedTotal ?? 0) : 0;
  const paymentSum = data?.byPayment.reduce((total, row) => total + row.total, 0) ?? 0;

  return (
    <div className="space-y-4 print:space-y-3">
      <div className="print:hidden">
        <PageHeader
          icon={FileText}
          title="Daily report"
          subtitle="Sales, payments, staff and busiest hours"
          actions={
            <>
              <Input type="date" value={date} max={dateKey(new Date())} onChange={(event) => event.target.value && setDate(event.target.value)} className="w-40" />
              <Button variant="outline" size="sm" onClick={() => window.print()}><Printer className="mr-1.5 h-4 w-4" /> Print</Button>
            </>
          }
        />
      </div>

      {data ? (
        <div className="hidden print:block">
          <h1 className="text-xl font-bold">{data.businessName ?? "Daily report"}</h1>
          <p className="text-sm">Daily report for {new Date(`${date}T12:00:00`).toLocaleDateString(undefined, { dateStyle: "full" })}</p>
        </div>
      ) : null}

      {isLoading || !data || !summary ? (
        <Skeleton className="h-96 w-full" />
      ) : (
        <>
          {unconfirmedCount > 0 ? (
            <Link href="/merchant/payments" className="flex items-center gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm print:hidden">
              <ShieldCheck className="h-5 w-5 shrink-0 text-amber-500" />
              <span className="flex-1">
                <span className="font-semibold">{m(unconfirmedTotal)}</span> of this day's revenue across {unconfirmedCount} payment{unconfirmedCount === 1 ? "" : "s"} hasn't been confirmed against your bank yet.
                {summary.disputedCount > 0 ? ` ${summary.disputedCount} ${summary.disputedCount === 1 ? "was" : "were"} flagged as not arrived.` : ""}
              </span>
              <ArrowRight className="h-4 w-4 shrink-0" />
            </Link>
          ) : null}

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Tile label="Revenue" value={m(summary.revenue)} hint={unconfirmedCount > 0 ? `${m(summary.confirmedRevenue)} confirmed` : undefined} />
            <Tile label="Orders" value={String(summary.orders)} hint={`Average ${m(summary.avgOrderValue)}`} />
            <Tile label="Expenses" value={m(summary.expenses)} hint={`${summary.expenseCount} logged`} />
            <Tile label="Net" value={m(summary.net)} tone={summary.net < 0 ? "danger" : "success"} />
          </div>

          {summary.creditCount > 0 || summary.refundedCount > 0 || summary.discounts > 0 ? (
            <div className="grid gap-4 sm:grid-cols-3">
              <Tile label="Discounts given" value={m(summary.discounts)} />
              <Tile label={`Refunds (${summary.refundedCount})`} value={m(summary.refundedTotal)} tone={summary.refundedCount > 0 ? "danger" : undefined} />
              <Tile label={`Sold on credit (${summary.creditCount})`} value={m(summary.creditTotal)} hint="Counts as revenue once paid" />
            </div>
          ) : null}

          <div className="grid gap-4 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <CardContent className="space-y-3 p-4">
                <p className="text-sm font-semibold">Sales by hour</p>
                {summary.orders > 0 ? <HourBars hourly={data.hourly} /> : <Empty>No sales this day.</Empty>}
              </CardContent>
            </Card>

            <Card>
              <CardContent className="space-y-3 p-4">
                <p className="text-sm font-semibold">How customers paid</p>
                {data.byPayment.length === 0 ? (
                  <Empty>No payments.</Empty>
                ) : (
                  <div className="space-y-3">
                    <div className="flex h-3 gap-0.5 overflow-hidden rounded-full">
                      {data.byPayment.map((row) => <div key={row.method} className={cn("h-full", MIX[row.method] ?? "bg-muted-foreground")} style={{ flex: Math.max(row.total, 1) }} />)}
                    </div>
                    {data.byPayment.map((row) => (
                      <div key={row.method} className="space-y-0.5">
                        <div className="flex items-center gap-2 text-sm">
                          <span className={cn("h-2.5 w-2.5 rounded-full", MIX[row.method] ?? "bg-muted-foreground")} />
                          <span className="flex-1">{paymentLabel(row.method)}</span>
                          <span className="text-xs text-muted-foreground">{row.count} · {paymentSum > 0 ? Math.round((row.total / paymentSum) * 100) : 0}%</span>
                          <span className="font-medium">{m(row.total)}</span>
                        </div>
                        {row.unconfirmed > 0 ? <p className="pl-[1.125rem] text-[11px] text-amber-600 dark:text-amber-400">{m(row.unconfirmed)} not confirmed yet</p> : null}
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardContent className="space-y-3 p-4">
                <p className="text-sm font-semibold">By staff</p>
                {data.byStaff.length === 0 ? <Empty>No sales.</Empty> : data.byStaff.map((row) => (
                  <div key={row.id ?? "none"} className="space-y-1">
                    <div className="flex justify-between text-sm"><span>{row.name}</span><span className="font-medium">{m(row.total)}</span></div>
                    <div className="h-1.5 rounded-full bg-muted"><div className="h-1.5 rounded-full bg-primary" style={{ width: `${Math.max(4, (row.total / data.byStaff[0].total) * 100)}%` }} /></div>
                    <p className="text-[11px] text-muted-foreground">{row.count} sale{row.count === 1 ? "" : "s"}</p>
                  </div>
                ))}
              </CardContent>
            </Card>
            <Card>
              <CardContent className="space-y-3 p-4">
                <p className="text-sm font-semibold">Top products</p>
                {data.topProducts.length === 0 ? <Empty>No sales.</Empty> : data.topProducts.map((row, index) => (
                  <div key={`${row.name}-${index}`} className="flex justify-between gap-2 text-sm">
                    <span className="truncate">{row.name} <span className="text-xs text-muted-foreground">· {row.units} sold</span></span>
                    <span className="font-medium">{m(row.revenue)}</span>
                  </div>
                ))}
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}