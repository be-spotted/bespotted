import { readdirSync, readFileSync } from "node:fs";

const i18n = new URL("../../src/i18n/", import.meta.url);

// The app copy is split into src/i18n/copy*.ts; source checks read all of it.
export const copySource = () =>
  readdirSync(i18n)
    .filter((name) => /^copy\w*\.ts$/.test(name))
    .sort()
    .map((name) => readFileSync(new URL(name, i18n), "utf8"))
    .join("\n");
