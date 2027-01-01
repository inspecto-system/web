import { expect, test, type Page } from "@playwright/test";

// Requires a live stack with the Voronezh test price list from core-service loaded.
test.skip(!process.env.E2E_REPAIR_ESTIMATE, "requires the repair estimate test price list");

async function addWallDefect(page: Page, title: string, category: string) {
  await page.getByRole("button", { name: "Добавить дефект" }).click();
  await page.getByLabel("Описание дефекта кратко").fill(title);
  await page.getByLabel("Категория", { exact: true }).selectOption({ label: category });
  await page.getByRole("button", { name: "Сохранить дефект" }).click();
  const card = page.locator("li").filter({ has: page.getByText(title, { exact: true }) });
  await card.getByRole("button", { name: "Рассчитать ремонт" }).click();
  return card.getByRole("form", { name: "Предварительная смета ремонта" });
}

test("confirms calculated repair plans and downloads the inspection PDF", async ({ page }, testInfo) => {
  test.setTimeout(60_000);
  await page.goto("/register");
  await page.getByLabel("Имя и фамилия").fill("Проверка сметы");
  await page.getByLabel("Email").fill(`estimate-${Date.now()}@example.com`);
  await page.getByLabel("Пароль").fill("Kitchen-Window-Crack-42");
  await page.getByRole("button", { name: "Зарегистрироваться" }).click();
  await page.getByRole("link", { name: "Добавить объект" }).click();
  await page.getByLabel("Название", { exact: true }).fill("Проверка ремонта");
  await page.getByLabel("Адрес").fill("Воронеж");
  await page.getByLabel("Город", { exact: true }).fill("Воронеж");
  await page.getByRole("button", { name: "Создать объект" }).click();
  await page.getByRole("textbox", { name: "Название помещения" }).fill("Кухня");
  await page.getByRole("combobox", { name: "Тип помещения" }).selectOption("KITCHEN");
  await page.getByRole("button", { name: "Добавить помещение" }).click();
  await expect(page.getByRole("button", { name: "Изменить помещение «Кухня»" })).toBeVisible();

  await page.getByRole("link", { name: "Новый осмотр" }).click();
  await page.getByLabel("Дата осмотра").fill("2026-10-01");
  await page.getByRole("button", { name: "Создать осмотр" }).click();
  await page.getByRole("button", { name: "Начать осмотр" }).click();

  const plaster = await addWallDefect(page, "Скол на кухне", "Скол, разрушение поверхности");
  await plaster.getByLabel("Город расчёта").fill("Воронеж");
  await plaster.getByLabel("Ширина скола, мм").fill("200");
  await plaster.getByLabel("Высота участка, мм").fill("160");
  await plaster.getByLabel("Глубина скола, мм").fill("5");
  await plaster.getByLabel("Площадь финишной отделки, м²").fill("1");
  await plaster.getByText("Запас материалов", { exact: true }).click();
  await plaster.getByLabel("Запаса грунта хватит на, м²").fill("1");
  await plaster.getByLabel("Запаса краски хватит на, м²").fill("1");
  await plaster.getByRole("button", { name: "Рассчитать смету" }).click();
  await expect(plaster.getByText(/Предварительный итог.*1\s*830.*1\s*840/)).toBeVisible();

  const wallpaper = await addWallDefect(page, "Разрыв на стене", "Дефект обоев");
  await wallpaper.getByLabel("Город расчёта").fill("Воронеж");
  await wallpaper.getByLabel("Способ ремонта").selectOption("WALLPAPER_WALL");
  await wallpaper.getByLabel("Ширина стены, мм").fill("4000");
  await wallpaper.getByLabel("Высота участка, мм").fill("2500");
  await wallpaper.getByLabel("Ширина рулона, мм").fill("1060");
  await wallpaper.getByLabel("Длина рулона, мм").fill("10050");
  await wallpaper.getByText("Подгонка рисунка и запас", { exact: true }).click();
  await wallpaper.getByLabel("Припуск на подрезку, мм").fill("100");
  await wallpaper.getByLabel("Шаг рисунка, мм").fill("640");
  await wallpaper.getByRole("button", { name: "Рассчитать смету" }).click();
  await expect(wallpaper.getByText(/Предварительный итог.*8\s*959/)).toBeVisible();

  for (const [title, work, material, total] of [
    ["Скол на кухне", "Зашпаклевать скол", "Финишная шпаклёвка", /Предварительный итог.*1\s*830/],
    ["Разрыв на стене", "Переклеить обои", "Клей для флизелиновых обоев", /Предварительный итог.*8\s*959/],
  ] as const) {
    const card = page.locator("li").filter({ has: page.getByText(title, { exact: true }) });
    await card.getByRole("button", { name: "Подтвердить план ремонта" }).click();
    const plan = card.getByRole("form", { name: "Подтвердить план ремонта" });
    await plan.getByLabel("Работы").fill(work);
    await plan.getByLabel("Материалы").fill(material);
    await plan.getByLabel("Обоснование критичности").fill("Повреждена отделка стены");
    await expect(plan.getByRole("checkbox", { name: "Приложить рассчитанную смету" })).toBeChecked();
    await plan.getByRole("button", { name: "Сохранить план ремонта" }).click();
    const saved = card.getByRole("region", { name: "Подтверждённый план ремонта" });
    await expect(saved.getByText(work, { exact: true })).toBeVisible();
    await expect(saved.getByText(material, { exact: true })).toBeVisible();
    await expect(saved.getByText(total)).toBeVisible();
  }

  await page.reload();
  await expect(page.getByRole("region", { name: "Подтверждённый план ремонта" })).toHaveCount(2);
  await page.getByRole("button", { name: "Завершить осмотр" }).click();
  await page.getByRole("button", { name: "Завершить", exact: true }).click();
  const downloading = page.waitForEvent("download");
  await page.getByRole("button", { name: "Сформировать отчёт" }).click();
  const pdf = await downloading;
  expect(pdf.suggestedFilename()).toBe("inspection-2026-10-01.pdf");
  const stream = await pdf.createReadStream();
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(chunk as Buffer);
  expect(Buffer.concat(chunks).subarray(0, 5).toString()).toBe("%PDF-");
  await pdf.saveAs(testInfo.outputPath("inspection.pdf"));
});
