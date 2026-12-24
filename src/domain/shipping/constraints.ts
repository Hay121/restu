import type { ProductConstraints } from "../../db/schema.ts";

type Restricted = { name: string; constraints: ProductConstraints };

export const allowsPostalCode = ({ constraints }: Restricted, postalCode: string) =>
  postalCode.startsWith(constraints.onlyPostalPrefix ?? "");

export const allowsService = ({ constraints }: Restricted, service: string) =>
  !constraints.onlyService || constraints.onlyService === service;

export function describeConstraints({ name, constraints }: Restricted): string {
  const service = constraints.onlyService ? ` dengan layanan ${constraints.onlyService}` : "";
  const area = constraints.onlyPostalPrefix ? ` ke kode pos berawalan ${constraints.onlyPostalPrefix}` : "";
  return `${name} hanya bisa dikirim${service}${area}.`;
}
