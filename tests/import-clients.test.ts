import { describe, expect, test } from "bun:test";
import { classer, enVente, lireFichier, memePersonne, type HectareExistant, type ParcelleExistante } from "../src/lib/importClients";

const csv = (...l: string[]) => '\uFEFF"Nom";"Numéro RMB";"Surface (m2)";"Terrain";"Activité";"Date";"Référence";"Montant (USD)"\r\n' + l.join("\r\n") + "\r\n";
const l = (nom: string, rmb: string, surface = "", terrain = "") => `"${nom}";"${rmb}";"${surface}";"${terrain}";"Lettre de recommandation";"03/12/2026";"${rmb}";""`;
const p = (x: Partial<ParcelleExistante>): ParcelleExistante => ({ id: "p1", numero: "", surface: 600, hectare_id: null, rmb_number: null, status: "vendu", buyer_name: "X Y", ...x });
const h = (x: Partial<HectareExistant>): HectareExistant => ({ id: "h1", name: "", surface: 1, purchase_type: "hectare", rmb_number: null, status: "vendu", buyer_name: "X Y", ...x });
const etats = (f: string, ps: ParcelleExistante[] = [], hs: HectareExistant[] = [], t = {}) => classer(lireFichier(f), ps, hs, t);

describe("import des clients", () => {
  test("lit guillemets, point-virgule et apostrophe de protection", () => {
    const [a] = lireFichier(csv(`"'=ÉLIE ""X""; MBO";"RMB 463";"1200";"2 parcelles";"";"";"";""`));
    expect(a.nom).toBe('=ÉLIE "X"; MBO');
    expect(a.surface).toBe(1200);
  });
  test("lit un fichier réenregistré avec des virgules", () => {
    expect(lireFichier("Nom,Numéro RMB,Surface (m2)\nA B,RMB 463,600\n")[0]).toMatchObject({ nom: "A B", rmb: "RMB 463", surface: 600 });
  });
  test("refuse un autre fichier", () => expect(() => lireFichier("a;b\n1;2")).toThrow("colonnes"));
  test("compare les noms", () => {
    expect(memePersonne("KABILA Jeanne", "jeanne  Kabilà")).toBe(true);
    expect(memePersonne("KABILA JEANNE", "KABILA PAUL")).toBe(false);
    expect(memePersonne("KABILA", "KABILA PAUL")).toBe(false);
  });
  test("ignore les documents sans RMB et regroupe un même numéro", () => {
    const r = etats(csv(l("A B", ""), l("A B", "RMB 463"), l("B A", "RMB 463", "1200")));
    expect(r.map((x) => [x.rmb, x.surface, x.etat])).toEqual([["RMB 463", 1200, "nouveau"]]);
  });
  test("signale un numéro donné à deux personnes dans le fichier", () =>
    expect(etats(csv(l("A B", "RMB 463", "600"), l("C D", "RMB 463", "600")))[0].etat).toBe("conflit"));
  test("reconnaît un numéro déjà inscrit, parcelle ou hectare", () => {
    expect(etats(csv(l("A B", "RMB 463")), [p({ numero: "463", buyer_name: "b a" })])[0].etat).toBe("deja_inscrit");
    expect(etats(csv(l("A B", "RMB 463")), [], [h({ name: "HECTARE", rmb_number: "RMB-463", buyer_name: "A B" })])[0].etat).toBe("deja_inscrit");
    expect(etats(csv(l("A B", "RMB 463", "600")), [p({ rmb_number: "RMB 0463" })])[0].etat).toBe("conflit");
  });
  test("ne confond pas la 5e parcelle d'un hectare avec le RMB 005", () =>
    expect(etats(csv(l("A B", "RMB 005", "600")), [p({ numero: "5", hectare_id: "h9" })])[0].etat).toBe("nouveau"));
  test("demande le terrain manquant puis accepte le choix", () => {
    const f = csv(l("A B", "RMB 463"));
    expect(etats(f)[0].etat).toBe("a_preciser");
    const r = etats(f, [], [], { "RMB 463": { surface: 10000, enHectares: true } })[0];
    expect(r.etat).toBe("nouveau");
    expect(enVente(r)).toMatchObject({ table: "hectares", valeurs: { surface: 1, purchase_type: "hectare", prix: 0, sale_type: null } });
  });
  test("signale un client déjà inscrit sous un autre numéro", () =>
    expect(etats(csv(l("A B", "RMB 463", "600")), [p({ numero: "RMB 012", buyer_name: "A B" })])[0]).toMatchObject({ etat: "a_verifier", explication: "Client déjà inscrit avec RMB 012" }));
  test("rattache une sous-parcelle à son hectare et respecte sa capacité", () => {
    const f = csv(l("A B", "RMB 341/02", "600"), l("C D", "RMB 341/03", "600"));
    const hec = h({ rmb_number: "RMB 341" });
    expect(etats(f, [], [hec]).map((x) => x.hectareId)).toEqual(["h1", "h1"]);
    const quasiPlein = [p({ numero: "341/01", hectare_id: "h1", surface: 600 * 14 })];
    expect(etats(f, quasiPlein, [hec]).map((x) => x.etat)).toEqual(["nouveau", "conflit"]);
  });
  test("réutilise un terrain libre au lieu de le doubler", () =>
    expect(etats(csv(l("A B", "RMB 463", "600")), [p({ id: "libre", numero: "RMB 463", status: "disponible", buyer_name: null })])[0]).toMatchObject({ etat: "nouveau", terrainLibre: { table: "parcelles", id: "libre" } }));
});
