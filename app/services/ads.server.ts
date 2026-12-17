import { createHash, randomBytes } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { isbot } from "isbot";
import db from "../db.server";
import { CLICK_COST, CLICK_REWARD } from "../credit-policy";
import { lockShops } from "./locks.server";
import { getAdPairs, pairReason } from "./partners.server";
import { ensureProductsFresh, PRODUCT_VERIFIED_TTL } from "./products.server";
import { signClick, verifyClick } from "./tokens.server";
import {
  reportError,
  rejectClick,
  type TimingMeasure,
} from "./diagnostics.server";

const TOKEN_TTL = 5 * 60 * 1000;
const VERIFIED_TTL = PRODUCT_VERIFIED_TTL;
export function automaticRequest(request: Request) {
  const ua = request.headers.get("user-agent");
  return (
    !ua ||
    isbot(ua) ||
    /prefetch|prerender/i.test(
      `${request.headers.get("purpose") ?? ""} ${request.headers.get("sec-purpose") ?? ""}`,
    )
  );
}
export async function takeQuota(
  tx: Prisma.TransactionClient,
  identity: string,
  limit: number,
) {
  const bucket = Math.floor(Date.now() / 60000);
  const key = createHash("sha256")
    .update(`${identity}:${bucket}`)
    .digest("hex");
  const row = await tx.rateLimit.upsert({
    where: { key },
    create: { key, expiresAt: new Date((bucket + 2) * 60000) },
    update: { count: { increment: 1 } },
  });
  return row.count <= limit;
}
export async function issueAds(
  domain: string,
  refresh: (domain: string) => Promise<unknown> = ensureProductsFresh,
  measure: TimingMeasure = (_stage, task) => task(),
) {
  const setup = await measure("ad_setup", async () => {
    const publisher = await db.shop.findUnique({ where: { domain } });
    if (
      !publisher ||
      publisher.uninstalledAt ||
      publisher.blocked ||
      !publisher.publisherEnabled
    )
      return null;
    if (!(await takeQuota(db, `loads:${publisher.id}`, 120))) return null;
    await db.blockLoad.create({ data: { publisherId: publisher.id } });
    const candidates = (
      await getAdPairs(db, { publisherId: publisher.id })
    ).filter((p) => !pairReason(p));
    return { publisher, candidates };
  });
  if (!setup) return [];
  const { publisher, candidates } = setup;
  const cards: {
    title: string;
    imageUrl: string;
    seller: string;
    productUrl: string;
    token: string;
    expiresAt: number;
  }[] = [];
  // Rotate the first partner without ranks, targeting or visitor profiles.
  const second = Math.floor(Date.now() / 1000);
  const offset = candidates.length ? second % candidates.length : 0;
  const ordered = [...candidates.slice(offset), ...candidates.slice(0, offset)];
  for (const candidate of ordered) {
    if (cards.length >= 3) break;
    try {
      await measure("product_refresh", () =>
        refresh(candidate.advertiser.domain),
      );
    } catch (error) {
      reportError("ADS_REFRESH_FAILED", error);
      continue;
    }
    const issued = await measure("ad_issue", () =>
      db.$transaction(async (tx) => {
        await lockShops(tx, [candidate.advertiserId, publisher.id]);
        const [pair] = await getAdPairs(tx, { id: candidate.id });
        if (pairReason(pair) || !pair) return [];
        const products = await tx.productAd.findMany({
          where: {
            shopId: pair.advertiserId,
            selected: true,
            active: true,
            hidden: false,
            verifiedAt: { gte: new Date(Date.now() - VERIFIED_TTL) },
          },
          orderBy: { id: "asc" },
        });
        // Advance products once per partner cycle so equal partner/product
        // counts cannot pin each advertiser to the same subset of products.
        const productOffset = products.length
          ? Math.floor(second / candidates.length) % products.length
          : 0;
        const rotated = [
          ...products.slice(productOffset),
          ...products.slice(0, productOffset),
        ];
        const result = [];
        const tokens: Prisma.ClickTokenCreateManyInput[] = [];
        for (const product of rotated.slice(0, 3 - cards.length)) {
          const nonce = randomBytes(24).toString("hex");
          const expiresAt = new Date(Date.now() + TOKEN_TTL);
          tokens.push({
            nonce,
            expiresAt,
            advertiserId: pair.advertiserId,
            publisherId: publisher.id,
            productAdId: product.id,
            pairId: pair.id,
            pairVersion: pair.version,
            productRevision: product.revision,
            advertiserVersion: pair.advertiser.settingsVersion,
            publisherVersion: pair.publisher.settingsVersion,
          });
          result.push({
            title: product.title,
            imageUrl: product.imageUrl,
            seller: pair.advertiser.name,
            productUrl: product.productUrl,
            token: signClick(nonce, expiresAt),
            expiresAt: expiresAt.getTime(),
          });
        }
        if (tokens.length) await tx.clickToken.createMany({ data: tokens });
        return result;
      }),
    );
    cards.push(...issued);
  }
  return cards;
}
export async function countClick(
  domain: string,
  token: string,
  refresh: (
    domain: string,
    productAdId?: string,
  ) => Promise<unknown> = ensureProductsFresh,
) {
  const signed = verifyClick(token);
  if (!signed) return rejectClick("TOKEN_INVALID");
  const issued = await db.clickToken.findUnique({
    where: { nonce: signed.nonce },
  });
  if (!issued || issued.expiresAt.getTime() !== signed.expiresAt)
    return rejectClick("TOKEN_MISSING_OR_MISMATCHED");
  const advertiser = await db.shop.findUnique({
    where: { id: issued.advertiserId },
  });
  if (!advertiser) return rejectClick("ADVERTISER_MISSING");
  try {
    await refresh(advertiser.domain, issued.productAdId);
  } catch (error) {
    reportError("CLICK_REFRESH_FAILED", error);
    return null;
  }
  return db.$transaction(async (tx) => {
    await lockShops(tx, [issued.advertiserId, issued.publisherId]);
    const [pair] = await getAdPairs(tx, { id: issued.pairId });
    const publisher = pair?.publisher;
    if (
      !publisher ||
      publisher.domain !== domain ||
      publisher.uninstalledAt ||
      publisher.blocked
    )
      return rejectClick("PUBLISHER_UNAVAILABLE");
    const current = await tx.clickToken.findUnique({
      where: { nonce: issued.nonce },
    });
    if (!current || current.expiresAt <= new Date())
      return rejectClick("TOKEN_EXPIRED");
    const product = await tx.productAd.findUnique({
      where: { id: current.productAdId },
    });
    if (
      !product ||
      !product.active ||
      !product.selected ||
      product.hidden ||
      !product.verifiedAt ||
      product.verifiedAt.getTime() < Date.now() - VERIFIED_TTL
    )
      return rejectClick("PRODUCT_UNAVAILABLE");
    if (!pair || pair.advertiser.uninstalledAt || pair.advertiser.blocked)
      return rejectClick("PARTNER_UNAVAILABLE");
    if (current.consumedAt) return { url: product.productUrl, counted: false };
    if (
      pairReason(pair) ||
      pair.version !== current.pairVersion ||
      product.revision !== current.productRevision ||
      pair.advertiser.settingsVersion !== current.advertiserVersion ||
      publisher.settingsVersion !== current.publisherVersion
    )
      return rejectClick("OFFER_CHANGED");
    if (!(await takeQuota(tx, `clicks:${publisher.id}`, 30))) {
      await tx.clickToken.update({
        where: { nonce: current.nonce },
        data: { consumedAt: new Date() },
      });
      return { url: product.productUrl, counted: false };
    }
    const debit = await tx.creditAccount.updateMany({
      where: { shopId: current.advertiserId, balance: { gte: CLICK_COST } },
      data: { balance: { decrement: CLICK_COST } },
    });
    if (debit.count !== 1) return rejectClick("NO_CREDITS");
    await tx.creditAccount.update({
      where: { shopId: current.publisherId },
      data: { balance: { increment: CLICK_REWARD } },
    });
    const operation = await tx.creditOperation.create({
      data: {
        idempotencyKey: `click:${current.nonce}`,
        kind: "CLICK",
        reason: "Partner ad click",
      },
    });
    await tx.creditEntry.createMany({
      data: [
        {
          operationId: operation.id,
          shopId: current.advertiserId,
          amount: -CLICK_COST,
        },
        {
          operationId: operation.id,
          shopId: current.publisherId,
          amount: CLICK_REWARD,
        },
      ],
    });
    await tx.clickToken.update({
      where: { nonce: current.nonce },
      data: { consumedAt: new Date() },
    });
    await tx.countedClick.create({
      data: {
        nonce: current.nonce,
        advertiserId: current.advertiserId,
        publisherId: current.publisherId,
      },
    });
    return { url: product.productUrl, counted: true };
  });
}
