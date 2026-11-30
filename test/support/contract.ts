// Validates a response body against the openapi.yaml schema for an operation and status.

import { readFileSync } from "node:fs";
import Ajv2020 from "ajv/dist/2020";
import addFormats from "ajv-formats";
import { parse } from "yaml";

const doc: any = parse(readFileSync("docs/features/voto/contracts/openapi.yaml", "utf8"));
const ajv = new Ajv2020({ strict: false, allErrors: true });
addFormats(ajv);
ajv.addSchema(doc, "openapi");

const esc = (s: string) => s.replace(/~/g, "~0").replace(/\//g, "~1");
function findOp(operationId: string) {
  for (const [path, item] of Object.entries<any>(doc.paths))
    for (const [method, op] of Object.entries<any>(item)) if (op?.operationId === operationId) return { path, method, op };
  throw new Error(`no operation ${operationId}`);
}

export function declaredStatuses(operationId: string): string[] {
  return Object.keys(findOp(operationId).op.responses);
}

export function checkContract(operationId: string, status: number, body: unknown): string[] {
  const { path, method, op } = findOp(operationId);
  let res = op.responses[String(status)];
  if (!res) return [`status ${status} is not declared for ${operationId}`];
  if (res.$ref) res = doc.components.responses[res.$ref.split("/").pop()!];
  const schema = res.content?.["application/json"]?.schema;
  if (!schema) return body === undefined || body === null || body === "" ? [] : [`${operationId} ${status} declares no body`];
  const ref = res === op.responses[String(status)]
    ? `openapi#/paths/${esc(path)}/${method}/responses/${status}/content/application~1json/schema`
    : `openapi#/components/responses/${op.responses[String(status)].$ref.split("/").pop()}/content/application~1json/schema`;
  const validate = ajv.getSchema(ref) ?? ajv.compile({ $ref: ref });
  return validate(body) ? [] : (validate.errors ?? []).map((e) => `${e.instancePath} ${e.message}`);
}

export async function expectContract(operationId: string, res: Response, status: number) {
  if (res.status !== status) throw new Error(`${operationId}: expected ${status}, got ${res.status} ${await res.clone().text()}`);
  const text = await res.clone().text();
  const body = text ? JSON.parse(text) : undefined;
  const problems = checkContract(operationId, status, body);
  if (problems.length) throw new Error(`${operationId} ${status} breaks the contract: ${problems.join("; ")}`);
  return body;
}
