import { NextResponse } from "next/server";
import { twitchCorsOptions, withTwitchCors } from "@/lib/http/twitch-cors";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

const SHOP_CORS = { methods: "GET, OPTIONS" };

export function OPTIONS(request: Request) {
  return twitchCorsOptions(request, SHOP_CORS);
}

export async function GET(request: Request) {
  try {
    const products = await prisma.shopProduct.findMany({
      where: {
        product_type: "standard",
        active: true,
        removed_at: null,
      },
      orderBy: { name: "asc" },
      select: {
        id: true,
        name: true,
        description: true,
        card_color: true,
        image_url: true,
        discord_price: true,
        twitch_price: true,
        active: true,
        add_to_inventory: true,
      },
    });

    return withTwitchCors(
      NextResponse.json(
        {
          products: products.map((product) => ({
            id: product.id,
            name: product.name,
            description: product.description,
            cardColor: product.card_color,
            imageUrl: product.image_url,
            discordPrice: product.discord_price,
            twitchPrice: product.twitch_price,
            active: product.active,
            productType: "standard" as const,
            blackMarketCrate: null,
            addToInventory: product.add_to_inventory,
          })),
        },
        { headers: { "Cache-Control": "no-store" } },
      ),
      request,
      SHOP_CORS,
    );
  } catch (error) {
    console.error("Shop catalog endpoint failed:", error);
    return withTwitchCors(
      NextResponse.json(
        { error: "Could not load the shop catalog." },
        { status: 500, headers: { "Cache-Control": "no-store" } },
      ),
      request,
      SHOP_CORS,
    );
  }
}
