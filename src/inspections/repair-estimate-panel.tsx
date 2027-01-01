"use client";

import { useMutation } from "@tanstack/react-query";
import { useFormatter, useTranslations } from "next-intl";
import { useId, useState, type FormEvent } from "react";
import { errorKey } from "@/api/errors";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/fields";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { inspectionApi, type RepairEstimate, type RepairEstimateRequest } from "@/inspections/api";

type Scenario = RepairEstimateRequest["scenario"];

const plasterDimensions = ["widthMm", "heightMm", "depthMm", "finishAreaM2", "paintCoats"] as const;
const plasterStock = ["fillerStockKg", "primerStockCoverageM2", "paintStockCoverageM2"] as const;
const wallpaperDimensions = ["widthMm", "heightMm", "rollWidthMm", "rollLengthMm"] as const;
const wallpaperOptions = ["trimMm", "repeatMm", "cutLengthMm", "stockPanels", "glueStockCoverageM2"] as const;
type Field = (
  typeof plasterDimensions | typeof plasterStock | typeof wallpaperDimensions | typeof wallpaperOptions
)[number];

const decimals: ReadonlySet<Field> = new Set(["finishAreaM2", ...plasterStock, "glueStockCoverageM2"]);

function estimateRequest(scenario: Scenario, data: FormData): RepairEstimateRequest {
  const value = (name: Field) => Number(data.get(name));
  const optional = (name: Field) => (data.get(name) ? value(name) : undefined);
  const dimensions = {
    city: String(data.get("city")).trim(),
    widthMm: value("widthMm"),
    heightMm: value("heightMm"),
  };
  if (scenario === "PLASTER") {
    return {
      ...dimensions,
      scenario,
      depthMm: value("depthMm"),
      finishAreaM2: value("finishAreaM2"),
      paintCoats: value("paintCoats"),
      fillerStockKg: optional("fillerStockKg"),
      primerStockCoverageM2: optional("primerStockCoverageM2"),
      paintStockCoverageM2: optional("paintStockCoverageM2"),
    };
  }
  return {
    ...dimensions,
    scenario,
    rollWidthMm: value("rollWidthMm"),
    rollLengthMm: value("rollLengthMm"),
    trimMm: optional("trimMm"),
    repeatMm: optional("repeatMm"),
    cutLengthMm: optional("cutLengthMm"),
    stockPanels: value("stockPanels"),
    glueStockCoverageM2: optional("glueStockCoverageM2"),
  };
}

export function EstimateResult({ estimate }: { estimate: RepairEstimate }) {
  const t = useTranslations("repairEstimate");
  const format = useFormatter();
  function amount(range: RepairEstimate["pricedSubtotal"]) {
    const rubles = (value: string) =>
      format.number(Number(value), { style: "currency", currency: estimate.currency });
    return range.low === range.high ? rubles(range.low) : `${rubles(range.low)} – ${rubles(range.high)}`;
  }
  return (
    <section aria-live="polite" className="flex flex-col gap-3 border-t pt-3">
      <div>
        <p className="font-semibold">
          {estimate.total
            ? t("total", { amount: amount(estimate.total) })
            : t("subtotal", { amount: amount(estimate.pricedSubtotal) })}
        </p>
        <p className="text-muted-foreground text-sm">
          {t("asOf", {
            city: estimate.city,
            date: format.dateTime(new Date(`${estimate.asOf}T12:00:00Z`), { dateStyle: "medium" }),
          })}
        </p>
      </div>
      {!estimate.total && <p className="text-sm">{t("incomplete")}</p>}
      <dl className="grid grid-cols-2 gap-1 text-sm">
        <dt>{t("labor")}</dt>
        <dd>{amount(estimate.laborSubtotal)}</dd>
        <dt>{t("materials")}</dt>
        <dd>{amount(estimate.materialSubtotal)}</dd>
        <dt>{t("visit")}</dt>
        <dd>{amount(estimate.visitSubtotal)}</dd>
      </dl>
      <ul className="divide-y rounded-md border text-sm">
        {estimate.lines.map((line) => (
          <li key={line.code} className="flex flex-wrap justify-between gap-x-3 gap-y-1 px-3 py-2">
            <div className="min-w-0">
              <span>
                {t(`line.${line.code}`)}
                {line.quantity !== undefined && line.quantity > 0 && line.unit
                  ? ` · ${format.number(line.quantity)} ${t(`unit.${line.unit}`)}`
                  : ""}
              </span>
              {line.source && <p className="text-muted-foreground text-xs break-all">{line.source}</p>}
            </div>
            <span className="text-muted-foreground">
              {line.status === "PRICED" && line.amount ? amount(line.amount) : t(`lineStatus.${line.status}`)}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function RepairEstimatePanel({
  defectId,
  category,
  onPrepared,
}: {
  defectId: string;
  category: "SPALLING" | "WALLPAPER";
  onPrepared?(request: RepairEstimateRequest | undefined): void;
}) {
  const t = useTranslations("repairEstimate");
  const errors = useTranslations("errors");
  const id = useId();
  const [open, setOpen] = useState(false);
  const [scenario, setScenario] = useState<Scenario>(category === "SPALLING" ? "PLASTER" : "WALLPAPER_PANEL");
  const mutation = useMutation({
    mutationFn: (body: RepairEstimateRequest) => inspectionApi.estimateRepair(defectId, body),
    onSuccess: (_, request) => onPrepared?.(request),
  });
  const plaster = scenario === "PLASTER";

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onPrepared?.(undefined);
    mutation.mutate(estimateRequest(scenario, new FormData(event.currentTarget)));
  }

  function input(name: Field, required: boolean) {
    const decimal = decimals.has(name);
    const min = required || name === "cutLengthMm" ? (decimal ? 0.000001 : 1) : 0;
    return (
      <div key={name} className="grid gap-2">
        <Label htmlFor={`${id}-${name}`}>
          {name === "widthMm" && !plaster
            ? t(scenario === "WALLPAPER_PANEL" ? "panelWidthMm" : "wallWidthMm")
            : t(`field.${name}`)}
        </Label>
        <Input
          id={`${id}-${name}`}
          name={name}
          type="number"
          step={decimal ? "any" : 1}
          min={min}
          max={name === "paintCoats" ? 10 : undefined}
          required={required}
          defaultValue={name === "paintCoats" ? 1 : undefined}
        />
      </div>
    );
  }

  function toggle() {
    if (open) mutation.reset();
    setOpen(!open);
  }

  return (
    <div className="mt-3 grid gap-3">
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="justify-self-start"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        disabled={mutation.isPending}
        onClick={toggle}
      >
        {open ? t("close") : t("open")}
      </Button>
      {open && (
        <form
          id={id}
          aria-label={t("title")}
          onSubmit={submit}
          onChange={() => {
            onPrepared?.(undefined);
            if (mutation.data || mutation.error) mutation.reset();
          }}
          className="grid gap-3 rounded-lg border p-3"
        >
          <fieldset disabled={mutation.isPending} className="grid gap-3">
            <div className="grid gap-2">
              <Label htmlFor={`${id}-city`}>{t("city")}</Label>
              <Input id={`${id}-city`} name="city" required maxLength={120} placeholder={t("cityExample")} />
            </div>
            {!plaster && (
              <div className="grid gap-2">
                <Label htmlFor={`${id}-scenario`}>{t("method")}</Label>
                <NativeSelect
                  id={`${id}-scenario`}
                  value={scenario}
                  onChange={(event) =>
                    setScenario(
                      event.target.value === "WALLPAPER_WALL" ? "WALLPAPER_WALL" : "WALLPAPER_PANEL",
                    )
                  }
                >
                  <option value="WALLPAPER_PANEL">{t("panel")}</option>
                  <option value="WALLPAPER_WALL">{t("wall")}</option>
                </NativeSelect>
              </div>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              {(plaster ? plasterDimensions : wallpaperDimensions).map((field) => input(field, true))}
            </div>
            <details className="rounded-md border p-3">
              <summary className="cursor-pointer text-sm font-medium">
                {t(plaster ? "stock" : "cutAndStock")}
              </summary>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                {(plaster ? plasterStock : wallpaperOptions).map((field) => input(field, false))}
              </div>
            </details>
            <Button type="submit" className="justify-self-start">
              {t(mutation.isPending ? "calculating" : "calculate")}
            </Button>
          </fieldset>
          {mutation.error && (
            <Alert variant="destructive">
              <AlertDescription>{errors(errorKey(mutation.error))}</AlertDescription>
            </Alert>
          )}
          {mutation.data && <EstimateResult estimate={mutation.data} />}
        </form>
      )}
    </div>
  );
}
