import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function GET() {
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

  return NextResponse.json(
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
  );
}
