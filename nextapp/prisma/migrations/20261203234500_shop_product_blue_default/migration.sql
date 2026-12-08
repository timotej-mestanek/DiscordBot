UPDATE "ShopProduct"
SET "card_color" = '#0284c7'
WHERE "card_color" = '#7c3aed';

ALTER TABLE "ShopProduct"
ALTER COLUMN "card_color" SET DEFAULT '#0284c7';
