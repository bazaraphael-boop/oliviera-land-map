import { expect, test } from "bun:test";
import { lireVentes } from "../src/lib/typeVente";

test("une ancienne vente gratuite redevient à renseigner et garde son titulaire", () => {
  const [v] = lireVentes([{ id: "1", sale_type: "onereux", status: "vendu", buyer_name: "MBUMBA JEANNE", rmb_number: "RMB 012", prix: 450, amount_paid: 450 }]);
  expect(v).toMatchObject({ sale_type: "a_renseigner", buyer_name: "MBUMBA JEANNE", rmb_number: "RMB 012", prix: 0, amount_paid: 0 });
  expect(lireVentes([{ sale_type: "Onéreux", status: "vendu" }])[0].sale_type).toBe("a_renseigner");
});
test("les autres ventes et les terrains libres ne changent pas de prix", () => {
  const normale = { sale_type: "normal", status: "vendu", buyer_name: "A", prix: 900 };
  expect(lireVentes([normale])[0]).toBe(normale);
  expect(lireVentes([{ sale_type: "onereux", status: "disponible", buyer_name: null, prix: 500 }])[0]).toMatchObject({ sale_type: null, prix: 500 });
  expect(lireVentes(null)).toEqual([]);
});
