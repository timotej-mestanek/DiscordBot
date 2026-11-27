import { NextResponse } from "next/server";
import { getCurrentAccount } from "@/lib/auth/session";
import { isSameOriginRequest } from "@/lib/auth/admin";
import { prisma } from "@/lib/prisma";
import { getAdminShopDeliveries } from "@/lib/shop-admin";

export async function GET() {
  const account = await getCurrentAccount();
  if (!account) return NextResponse.json({ error: "Sign in to continue." }, { status: 401 });
  if (account.role !== "admin") {
    return NextResponse.json({ error: "Access denied." }, { status: 403 });
  }

  const [products, deliveries] = await Promise.all([
    prisma.shopProduct.findMany({
      orderBy: { name: "asc" },
      include: {
        _count: { select: { inventory: true, redemptions: true } },
      },
    }),
    getAdminShopDeliveries(),
  ]);
  return NextResponse.json({ products, deliveries });
}

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: "Invalid request." }, { status: 403 });
  }
  const account = await getCurrentAccount();
  if (!account) return NextResponse.json({ error: "Sign in to continue." }, { status: 401 });
  if (account.role !== "admin") {
    return NextResponse.json({ error: "Access denied." }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request data." }, { status: 400 });
  }

  if (
    typeof body !== "object" ||
    body === null ||
    !("name" in body) ||
    typeof body.name !== "string" ||
    ((!("productType" in body) || body.productType !== "black_market_crate") &&
      (body.name.trim().length < 1 || body.name.trim().length > 80)) ||
    !("description" in body) ||
    typeof body.description !== "string" ||
    body.description.trim().length > 500 ||
    !("cardColor" in body) ||
    typeof body.cardColor !== "string" ||
    !/^#[0-9a-fA-F]{6}$/u.test(body.cardColor) ||
    !("addToInventory" in body) ||
    typeof body.addToInventory !== "boolean" ||
    !("activationInputLabel" in body) ||
    !(body.activationInputLabel === null || (
      typeof body.activationInputLabel === "string" &&
      body.activationInputLabel.trim().length <= 120 &&
      !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(body.activationInputLabel)
    )) ||
    !("streamerbotAction" in body) ||
    typeof body.streamerbotAction !== "string" ||
    body.streamerbotAction.trim().length < 1 ||
    body.streamerbotAction.trim().length > 100 ||
    /[\u0000-\u001f\u007f]/u.test(body.streamerbotAction) ||
    !("discordPrice" in body) ||
    !(body.discordPrice === null || (
      typeof body.discordPrice === "number" &&
      Number.isSafeInteger(body.discordPrice) &&
      body.discordPrice > 0 &&
      body.discordPrice <= 1_000_000_000
    )) ||
    !("twitchPrice" in body) ||
    !(body.twitchPrice === null || (
      typeof body.twitchPrice === "number" &&
      Number.isSafeInteger(body.twitchPrice) &&
      body.twitchPrice > 0 &&
      body.twitchPrice <= 1_000_000_000
    )) ||
    (body.discordPrice === null && body.twitchPrice === null) ||
    !("active" in body) ||
    typeof body.active !== "boolean" ||
    !("productType" in body) ||
    !(
      body.productType === "standard" ||
      body.productType === "black_market_crate" ||
      body.productType === "black_market_key"
    ) ||
    !("blackMarketCrateId" in body) ||
    !(
      body.blackMarketCrateId === null ||
      (typeof body.blackMarketCrateId === "string" &&
        /^[a-z0-9]+(?:-[a-z0-9]+)*$/u.test(body.blackMarketCrateId))
    ) ||
    (body.productType === "standard"
      ? body.blackMarketCrateId !== null
      : typeof body.blackMarketCrateId !== "string") ||
    (body.productType !== "standard" && body.addToInventory) ||
    (body.productType !== "standard" && body.activationInputLabel !== null) ||
    (body.productType === "standard" &&
      !body.addToInventory &&
      body.activationInputLabel !== null) ||
    ("productId" in body && typeof body.productId !== "string")
  ) {
    return NextResponse.json({ error: "Check the product name, description, prices, and activation input label." }, { status: 400 });
  }

  const submittedName = body.name.trim();
  const description = body.description.trim();
  const cardColor = body.cardColor;
  const discordPrice = body.discordPrice;
  const twitchPrice = body.twitchPrice;
  const active = body.active;
  const productType = body.productType;
  const blackMarketCrateId = body.blackMarketCrateId;
  const addToInventory = productType === "standard" && body.addToInventory;
  const activationInputLabel =
    productType === "standard" &&
    typeof body.activationInputLabel === "string" &&
    body.activationInputLabel.trim()
      ? body.activationInputLabel.trim()
      : null;
  const streamerbotAction = productType === "standard"
    ? body.streamerbotAction.trim()
    : "shop.redeemed";
  const productId =
    "productId" in body && typeof body.productId === "string" ? body.productId : null;

  try {
    await prisma.$transaction(async (transaction) => {
      let name = submittedName;
      const previous = productId
        ? await transaction.shopProduct.findUnique({ where: { id: productId } })
        : null;
      if (productId && !previous) throw new Error("Product not found.");
      if (previous?.product_type === "standard" && productType !== "standard") {
        const remainingInventory = await transaction.shopInventory.findFirst({
          where: { product_id: previous.id, quantity: { gt: 0 } },
          select: { account_id: true },
        });
        if (remainingInventory) {
          throw new Error(
            "Redeem all outstanding standard shop inventory before changing this product type.",
          );
        }
      }

      if (productType !== "standard" && typeof blackMarketCrateId === "string") {
        const crate = await transaction.blackMarketCrate.findUnique({
          where: { id: blackMarketCrateId },
          select: { name: true, requires_key: true },
        });
        if (!crate) throw new Error("Black Market crate not found.");
        if (productType === "black_market_crate") name = crate.name;
        if (productType === "black_market_key" && !crate.requires_key) {
          throw new Error("This crate does not require a key.");
        }
      }

      const savedProduct = productId
        ? await transaction.shopProduct.update({
            where: { id: productId },
            data: {
              name,
              description,
              product_type: productType,
              black_market_crate_id: blackMarketCrateId,
              card_color: cardColor,
              discord_price: discordPrice,
              twitch_price: twitchPrice,
              active,
              add_to_inventory: addToInventory,
              activation_input_label: activationInputLabel,
              streamerbot_action: streamerbotAction,
            },
          })
        : await transaction.shopProduct.create({
            data: {
              name,
              description,
              product_type: productType,
              black_market_crate_id: blackMarketCrateId,
              card_color: cardColor,
              discord_price: discordPrice,
              twitch_price: twitchPrice,
              active,
              add_to_inventory: addToInventory,
              activation_input_label: activationInputLabel,
              streamerbot_action: streamerbotAction,
            },
          });

      await transaction.adminAuditLog.create({
        data: {
          actor_account_id: account.id,
          action: productId ? "shop.product_updated" : "shop.product_created",
          details: {
            productId: savedProduct.id,
            before: previous
              ? {
                  name: previous.name,
                  description: previous.description,
                  cardColor: previous.card_color,
                  discordPrice: previous.discord_price,
                  twitchPrice: previous.twitch_price,
                  active: previous.active,
                  productType: previous.product_type,
                  blackMarketCrateId: previous.black_market_crate_id,
                  addToInventory: previous.add_to_inventory,
                  activationInputLabel: previous.activation_input_label,
                  streamerbotAction: previous.streamerbot_action,
                }
              : null,
            after: {
              name,
              description,
              cardColor,
              discordPrice,
              twitchPrice,
              active,
              productType,
              blackMarketCrateId,
              addToInventory,
              activationInputLabel,
              streamerbotAction,
            },
          },
        },
      });
      return savedProduct;
    });
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof Error && error.message === "Product not found.") {
      return NextResponse.json({ error: error.message }, { status: 404 });
    }
    if (
      error instanceof Error &&
      (error.message === "Black Market crate not found." ||
        error.message === "This crate does not require a key.")
    ) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    if (
      error instanceof Error &&
      error.message ===
        "Redeem all outstanding standard shop inventory before changing this product type."
    ) {
      return NextResponse.json({ error: error.message }, { status: 409 });
    }
    console.error("Shop module save failed:", error);
    return NextResponse.json({ error: "Could not save the product." }, { status: 500 });
  }
}

async function getAuthorizedAdmin(request: Request) {
  if (!isSameOriginRequest(request)) {
    return { response: NextResponse.json({ error: "Invalid request." }, { status: 403 }) };
  }
  const account = await getCurrentAccount();
  if (!account) {
    return { response: NextResponse.json({ error: "Sign in to continue." }, { status: 401 }) };
  }
  if (account.role !== "admin") {
    return { response: NextResponse.json({ error: "Access denied." }, { status: 403 }) };
  }
  return { account };
}

async function readProductId(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return { response: NextResponse.json({ error: "Invalid request data." }, { status: 400 }) };
  }
  if (
    typeof body !== "object" ||
    body === null ||
    !("productId" in body) ||
    typeof body.productId !== "string" ||
    body.productId.length < 1 ||
    body.productId.length > 64
  ) {
    return { response: NextResponse.json({ error: "Select a valid product." }, { status: 400 }) };
  }
  return { productId: body.productId };
}

export async function DELETE(request: Request) {
  const authorization = await getAuthorizedAdmin(request);
  if ("response" in authorization) return authorization.response;
  const input = await readProductId(request);
  if ("response" in input) return input.response;

  try {
    const result = await prisma.$transaction(async (transaction) => {
      const product = await transaction.shopProduct.findUnique({
        where: { id: input.productId },
        select: { id: true, name: true, removed_at: true },
      });
      if (!product) return "not_found" as const;
      if (product.removed_at) return "removed" as const;

      await transaction.shopProduct.update({
        where: { id: product.id },
        data: { active: false, removed_at: new Date() },
      });
      await transaction.adminAuditLog.create({
        data: {
          actor_account_id: authorization.account.id,
          action: "shop.product_removed",
          details: { productId: product.id, name: product.name },
        },
      });
      return "removed" as const;
    });
    if (result === "not_found") {
      return NextResponse.json({ error: "Product not found." }, { status: 404 });
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Shop product removal failed:", error);
    return NextResponse.json({ error: "Could not remove the product from the shop." }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  const authorization = await getAuthorizedAdmin(request);
  if ("response" in authorization) return authorization.response;
  const input = await readProductId(request);
  if ("response" in input) return input.response;

  try {
    const result = await prisma.$transaction(async (transaction) => {
      const product = await transaction.shopProduct.findUnique({
        where: { id: input.productId },
        select: { id: true, name: true, removed_at: true },
      });
      if (!product) return "not_found" as const;
      if (!product.removed_at) return "active" as const;

      await transaction.shopProduct.update({
        where: { id: product.id },
        data: { removed_at: null },
      });
      await transaction.adminAuditLog.create({
        data: {
          actor_account_id: authorization.account.id,
          action: "shop.product_restored",
          details: { productId: product.id, name: product.name },
        },
      });
      return "restored" as const;
    });
    if (result === "not_found") {
      return NextResponse.json({ error: "Product not found." }, { status: 404 });
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Shop product restoration failed:", error);
    return NextResponse.json({ error: "Could not restore the product to the shop." }, { status: 500 });
  }
}
