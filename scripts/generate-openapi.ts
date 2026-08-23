import "dotenv/config";
import { writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import openapiSpec from "../src/config/swagger.js";

const outDir = path.join(__dirname, "../docs");
mkdirSync(outDir, { recursive: true });

const outPath = path.join(outDir, "openapi.json");
writeFileSync(outPath, JSON.stringify(openapiSpec, null, 2) + "\n");

console.log(`OpenAPI spec written to ${outPath}`);
