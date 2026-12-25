import { ensureFixtures } from "../support/mediaFixtures";
import path from "node:path";

export default async function globalSetup(): Promise<void> {
  await ensureFixtures(path.join(process.cwd(), ".test-artifacts", "fixtures"));
}
