import "server-only";
import { db } from "./db";

export type ShoppingItem = {
  id: string;
  text: string;
  added_by: string | null;
  source: "app" | "whatsapp";
  created_at: string;
  done_at: string | null;
  done_by: string | null;
};

/** Things the WG needs to buy, oldest first. Bought items drop off the list. */
export async function openShoppingItems(): Promise<ShoppingItem[]> {
  const { data, error } = await db()
    .from("shopping_items")
    .select("*")
    .is("done_at", null)
    .order("created_at");
  if (error) throw error;
  return data ?? [];
}
