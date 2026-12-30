// Crops reported for Taif farms by SPA, Al Riyadh, Al Yaum, Arab News and
// Saudi Gazette (links in the README). The owner can add any other crop.
export const TAIF_CROPS = [
  { group: "ورود", items: ["ورد طائفي"] },
  { group: "فواكه", items: ["عنب", "رمان", "تين (حماط)", "تين شوكي (برشومي)", "مشمش", "خوخ", "برقوق", "توت", "تفاح", "لوز"] },
  { group: "خضار", items: ["طماطم", "خيار", "كوسة", "باذنجان", "فلفل", "ورقيات"] },
] as const;

export const KNOWN_CROPS: string[] = TAIF_CROPS.flatMap((g) => [...g.items]);
export const MAX_CROPS = 12;
