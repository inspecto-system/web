import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { RepairEstimatePanel } from "@/inspections/repair-estimate-panel";
import { fakeApi, json, renderApp } from "@/testing/render";

const endpoint = "POST /defects/defect-1/repair-estimate";
const zero = { low: "0.00", high: "0.00" };

async function enter(user: ReturnType<typeof userEvent.setup>, fields: Record<string, string>) {
  for (const [label, value] of Object.entries(fields)) {
    await user.type(screen.getByLabelText(label), value);
  }
}

describe("RepairEstimatePanel", () => {
  it("sends confirmed plaster measurements and displays a completed estimate", async () => {
    const total = { low: "1830.00", high: "1840.00" };
    const { requests } = fakeApi({
      [endpoint]: () =>
        json(200, {
          scenario: "PLASTER",
          city: "Воронеж",
          asOf: "2026-12-02",
          currency: "RUB",
          status: "COMPLETE",
          lines: [],
          laborSubtotal: { low: "1500.00", high: "1500.00" },
          materialSubtotal: { low: "330.00", high: "340.00" },
          visitSubtotal: zero,
          pricedSubtotal: total,
          total,
        }),
    });
    const user = userEvent.setup();
    renderApp(<RepairEstimatePanel defectId="defect-1" category="SPALLING" />);

    await user.click(screen.getByRole("button", { name: "Рассчитать ремонт" }));
    await enter(user, {
      "Город расчёта": "Воронеж",
      "Ширина скола, мм": "200",
      "Высота участка, мм": "160",
      "Глубина скола, мм": "5",
      "Площадь финишной отделки, м²": "1",
    });
    await user.click(screen.getByRole("button", { name: "Рассчитать смету" }));

    expect(await screen.findByText(/Предварительный итог/)).toBeVisible();
    const sent = requests.find((request) => request.url.endsWith("/repair-estimate"));
    expect(await sent?.json()).toEqual({
      scenario: "PLASTER",
      city: "Воронеж",
      widthMm: 200,
      heightMm: 160,
      depthMm: 5,
      finishAreaM2: 1,
      paintCoats: 1,
    });
  });

  it("sends the selected wallpaper scenario and identifies unavailable prices", async () => {
    const { requests } = fakeApi({
      [endpoint]: () =>
        json(200, {
          scenario: "WALLPAPER_WALL",
          city: "Воронеж",
          asOf: "2026-12-02",
          currency: "RUB",
          status: "INCOMPLETE",
          lines: [
            { code: "WALLPAPER", kind: "MATERIAL", status: "MISSING_PRICE", unit: "ROLL", quantity: 2 },
          ],
          laborSubtotal: zero,
          materialSubtotal: zero,
          visitSubtotal: zero,
          pricedSubtotal: zero,
        }),
    });
    const user = userEvent.setup();
    renderApp(<RepairEstimatePanel defectId="defect-1" category="WALLPAPER" />);

    await user.click(screen.getByRole("button", { name: "Рассчитать ремонт" }));
    await user.selectOptions(screen.getByLabelText("Способ ремонта"), "WALLPAPER_WALL");
    await enter(user, {
      "Город расчёта": "Воронеж",
      "Ширина стены, мм": "4000",
      "Высота участка, мм": "2500",
      "Ширина рулона, мм": "1060",
      "Длина рулона, мм": "10050",
    });
    const form = screen.getByRole("form", { name: "Предварительная смета ремонта" });
    await user.click(within(form).getByRole("button", { name: "Рассчитать смету" }));

    expect(await screen.findByText(/Смета неполная/)).toBeVisible();
    expect(screen.getByText("Нет цены")).toBeVisible();
    expect(screen.queryByText(/Предварительный итог/)).toBeNull();
    const sent = requests.find((request) => request.url.endsWith("/repair-estimate"));
    expect(await sent?.json()).toMatchObject({ scenario: "WALLPAPER_WALL", rollLengthMm: 10050 });
  });
});
