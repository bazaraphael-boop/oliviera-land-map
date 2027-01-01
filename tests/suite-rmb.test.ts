import { describe, expect, test } from "bun:test";
import { construireSuite, memeRmb } from "../src/lib/suiteRmb";

const p = (id: string, rmb_number: string | null, buyer_name = id) => ({ id, rmb_number, buyer_name, numero: id });

describe("suite RMB", () => {
  test("une sous-parcelle n'étire pas la suite et ne crée pas de trous", () => {
    const s = construireSuite([p("a", "RMB 001"), p("b", "RMB 3/02"), p("c", "RMB 003/1")], []);
    expect(s.map((e) => [e.num, e.isMissing, e.items.length])).toEqual([[1, false, 1], [2, true, 0], [3, false, 2]]);
    expect(s[2].items.map((i) => i.id)).toEqual(["c", "b"]);
    expect(s[2].doublons).toEqual([]);
  });
  test("RMB 1/01 n'est pas un doublon de RMB 101", () => {
    const s = construireSuite([p("a", "RMB 1/01"), p("b", "RMB 101")], []);
    expect(s.flatMap((e) => e.doublons)).toEqual([]);
    expect(s.length).toBe(101);
  });
  test("un hectare et ses parcelles ne sont pas des doublons", () =>
    expect(construireSuite([p("a", "RMB 2/01")], [{ id: "h", rmb_number: "RMB 002", name: "H" }])[1].doublons).toEqual([]));
  test("trouve les vrais doublons malgré l'écriture, hectares compris", () => {
    const s = construireSuite([p("a", "RMB 1"), p("b", "RMB-001"), p("c", "RMB 2/1"), p("d", "2/01")], [{ id: "h", rmb_number: "RMB 001", name: "H" }]);
    expect(s[0].doublons.map((d) => [d.rmb, d.items.map((i) => i.id)])).toEqual([["RMB 001", ["h", "a", "b"]]]);
    expect(s[1].doublons.map((d) => d.rmb)).toEqual(["RMB 002/01"]);
  });
  test("une année n'est pas une sous-parcelle", () => expect(memeRmb("RMB/12/2026", "RMB 012")).toBe(true));
  test("liste vide", () => expect(construireSuite([p("a", null)], [])).toEqual([]));
});
