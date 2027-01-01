"use client";

import { useMutation } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useId, useState, type FormEvent } from "react";
import { errorKey } from "@/api/errors";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  inspectionApi,
  type ConfirmRepairPlanRequest,
  type ObservationWithDefect,
  type RepairEstimateRequest,
} from "@/inspections/api";
import { EstimateResult, RepairEstimatePanel } from "@/inspections/repair-estimate-panel";

export function RepairPlan({
  observation,
  editable,
  category,
  onChanged,
}: {
  observation: ObservationWithDefect;
  editable: boolean;
  category?: string | null;
  onChanged(): void;
}) {
  const t = useTranslations("repairPlan");
  const errors = useTranslations("errors");
  const id = useId();
  const [editing, setEditing] = useState(false);
  const [estimateRequest, setEstimateRequest] = useState<RepairEstimateRequest>();
  const [invalid, setInvalid] = useState(false);
  const saved = observation.repairPlan;
  const canEdit = editable && observation.status === "OPEN";
  const canEstimate =
    observation.defect.elementGroup === "WALLS" && (category === "WALLPAPER" || category === "SPALLING");
  const save = useMutation({
    mutationFn: (request: ConfirmRepairPlanRequest) =>
      inspectionApi.confirmRepairPlan(observation.id, request),
    onSuccess: () => {
      setEditing(false);
      onChanged();
    },
    onError: () => onChanged(),
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const lines = (name: string) =>
      String(data.get(name) ?? "")
        .split(/\r?\n/)
        .map((text) => text.trim())
        .filter(Boolean);
    const work = lines("work");
    const materials = lines("materials");
    if (
      !work.length ||
      work.length > 20 ||
      materials.length > 20 ||
      [...work, ...materials].some((line) => line.length > 300)
    ) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    save.mutate({
      version: observation.version,
      details: {
        work,
        materials,
        severityReason: String(data.get("severityReason") ?? "").trim() || undefined,
      },
      estimateRequest: data.has("includeEstimate") ? estimateRequest : undefined,
    });
  }

  return (
    <div className="mt-3 grid gap-3">
      {canEstimate && (
        <RepairEstimatePanel
          defectId={observation.defect.id}
          category={category}
          onPrepared={setEstimateRequest}
        />
      )}
      {saved && (
        <section className="grid gap-2 rounded-lg border p-3 text-sm" aria-label={t("saved")}>
          <h4 className="font-semibold">{t("saved")}</h4>
          {saved.details.severityReason && <p>{saved.details.severityReason}</p>}
          <ul className="list-disc ps-5">
            {[...saved.details.work, ...saved.details.materials].map((line, index) => (
              <li key={index}>{line}</li>
            ))}
          </ul>
          {saved.estimate && <EstimateResult estimate={saved.estimate} />}
        </section>
      )}
      {canEdit && !editing && (
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="justify-self-start"
          onClick={() => {
            setInvalid(false);
            save.reset();
            setEditing(true);
          }}
        >
          {t(saved ? "edit" : "open")}
        </Button>
      )}
      {canEdit && editing && (
        <form aria-label={t("open")} onSubmit={submit} className="grid gap-3 rounded-lg border p-3">
          <fieldset disabled={save.isPending} className="grid gap-2">
            <p className="text-muted-foreground text-sm">{t("onePerLine")}</p>
            <Label htmlFor={`${id}-work`}>{t("work")}</Label>
            <textarea
              id={`${id}-work`}
              name="work"
              required
              rows={3}
              className="rounded-md border p-2"
              defaultValue={saved?.details.work.join("\n")}
            />
            <Label htmlFor={`${id}-materials`}>{t("materials")}</Label>
            <textarea
              id={`${id}-materials`}
              name="materials"
              rows={2}
              className="rounded-md border p-2"
              defaultValue={saved?.details.materials.join("\n")}
            />
            <Label htmlFor={`${id}-reason`}>{t("severityReason")}</Label>
            <textarea
              id={`${id}-reason`}
              name="severityReason"
              maxLength={1000}
              rows={2}
              className="rounded-md border p-2"
              defaultValue={saved?.details.severityReason}
            />
            {estimateRequest && (
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" name="includeEstimate" defaultChecked />
                {t("includeEstimate")}
              </label>
            )}
            {saved?.estimate && <p className="text-muted-foreground text-sm">{t("replaceEstimate")}</p>}
            <div className="flex flex-wrap gap-2">
              <Button type="submit">{t("save")}</Button>
              <Button type="button" variant="outline" onClick={() => setEditing(false)}>
                {t("cancel")}
              </Button>
            </div>
          </fieldset>
          {invalid && (
            <p role="alert" className="text-destructive text-sm">
              {t("invalid")}
            </p>
          )}
          {save.error && (
            <p role="alert" className="text-destructive text-sm">
              {errors(errorKey(save.error))}
            </p>
          )}
        </form>
      )}
    </div>
  );
}
