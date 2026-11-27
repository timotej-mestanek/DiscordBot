ALTER TABLE "BlackMarketInventory"
ADD COLUMN "equipped_at" TIMESTAMP(3);

UPDATE "BlackMarketInventory"
SET "equipped_at" = "created_at"
WHERE "is_equipped" = true;

DROP INDEX "black_market_inventory_one_equipped_per_group";
