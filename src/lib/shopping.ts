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

export type ShoppingPreset = { id: string; text: string; sort_order: number };

/** Things the WG needs to buy, oldest first. Bought items drop off the list. */
export async function openShoppingItems(): Promise<ShoppingItem[]> {
  const { data, error } = await db().from("shopping_items").select("*").is("done_at", null).order("created_at");
  if (error) throw error;
  return data ?? [];
}

/** Everything added or bought in the last two weeks, newest first (for "zuletzt gekauft" and the activity feed). */
export async function recentShoppingItems(): Promise<ShoppingItem[]> {
  const since = new Date(Date.now() - 14 * 24 * 3600 * 1000).toISOString();
  const { data, error } = await db()
    .from("shopping_items")
    .select("*")
    .or(`created_at.gte.${since},done_at.gte.${since}`)
    .order("created_at", { ascending: false })
    .limit(60);
  if (error) throw error;
  return data ?? [];
}

/** Quick picks offered in the shopping sheet. */
export async function shoppingPresets(): Promise<ShoppingPreset[]> {
  const { data, error } = await db().from("shopping_presets").select("*").order("sort_order").order("created_at");
  if (error) throw error;
  return data ?? [];
}
