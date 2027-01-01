import { expect, test } from "bun:test";
import { lireVentes, modeDe, typePaiement } from "../src/lib/typeVente";

const lu = (v: Parameters<typeof lireVentes>[0] extends (infer T)[] | null | undefined ? T : never) => lireVentes([v])[0];

test("une ancienne vente gratuite redevient à renseigner et garde son titulaire", () => {
  expect(lu({ sale_type: "onereux", payment_type: "total", status: "vendu", buyer_name: "MBUMBA JEANNE", prix: 0 }))
    .toMatchObject({ sale_type: "a_renseigner", buyer_name: "MBUMBA JEANNE" });
});
test("un terrain choisi à titre onéreux le reste, avec ou sans prix", () => {
  const enregistre = (prix: number) => ({ sale_type: "onereux", status: "vendu", buyer_name: "A", prix, payment_type: typePaiement("onereux", prix, "total") });
  expect(modeDe(lu(enregistre(0)))).toBe("onereux");
  expect(modeDe(lu(enregistre(900)))).toBe("onereux");
});
test("le type de paiement suit le mode", () => {
  expect(typePaiement("normal", 0, "partiel")).toBe("partiel");
  expect(typePaiement("onereux", 500, "partiel")).toBe("partiel");
  expect(typePaiement("onereux", 0, "partiel")).toBeNull();
  expect(typePaiement("a_renseigner", 0, "partiel")).toBe("total");
});
test("les autres ventes et les terrains libres ne changent pas", () => {
  const normale = { sale_type: "normal", status: "vendu", buyer_name: "A", prix: 900 };
  expect(lu(normale)).toBe(normale);
  expect(lu({ sale_type: "onereux", status: "disponible", buyer_name: null, prix: 500 })).toMatchObject({ sale_type: null, prix: 500 });
  expect(modeDe({ sale_type: null })).toBe("a_renseigner");
  expect(lireVentes(null)).toEqual([]);
});
