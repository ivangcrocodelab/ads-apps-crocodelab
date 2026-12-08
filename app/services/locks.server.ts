import { Prisma } from "@prisma/client";
export async function lockShops(tx: Prisma.TransactionClient, ids: string[]) {
  const unique = [...new Set(ids)].sort();
  if (!unique.length) return;
  await tx.$queryRaw(Prisma.sql`
    SELECT "id" FROM "Shop" WHERE "id" IN (${Prisma.join(unique)})
    ORDER BY "id" FOR UPDATE
  `);
}
