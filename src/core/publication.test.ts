import { describe, expect, it } from "vitest";
import { addTag, caption, cleanTag, parsePublication, publicationMarkdown } from "./publication";

const pub = {
  titles: ["Plus tu penses, plus tu rates", "Arrête de réfléchir", "Le piège"],
  title: 1,
  description: "Agir avant d'être prêt.",
  tags: [
    { text: "mindset", on: true },
    { text: "motivation", on: false },
    { text: "action", on: true },
  ],
};

describe("publication", () => {
  it("publication.md : titre choisi, description, tags choisis", () => {
    expect(publicationMarkdown(pub)).toBe("# Arrête de réfléchir\n\nAgir avant d'être prêt.\n\n#mindset #action\n");
  });

  it("à copier : description et tags choisis", () => {
    expect(caption(pub)).toBe("Agir avant d'être prêt.\n\n#mindset #action");
  });

  it("lit la réponse de Claude, texte autour compris ; les tags retenus sont choisis", () => {
    const answer = `Voici :\n{"titles": ["A", "B", "C"], "description": "D", "tags": ["#un", "deux mots", "trois"], "selected": ["un", "trois"]}\nVoilà.`;
    expect(parsePublication(answer)).toEqual({
      titles: ["A", "B", "C"],
      title: 0,
      description: "D",
      tags: [
        { text: "un", on: true },
        { text: "deuxmots", on: false },
        { text: "trois", on: true },
      ],
    });
  });

  it("une réponse incomplète garde ce qu'elle a ; sans titre ni JSON, rien d'utilisable", () => {
    expect(parsePublication(`{"titles": ["A"], "tags": ["x", "X"]}`)).toEqual({ titles: ["A"], title: 0, description: "", tags: [{ text: "x", on: false }] });
    expect(() => parsePublication(`{"description": "D"}`)).toThrow();
    expect(() => parsePublication("Je ne peux pas.")).toThrow();
  });

  it("un tag ajouté perd dièse et espaces ; déjà là, il est choisi plutôt que doublé", () => {
    expect(cleanTag(" #Passer à l'action ")).toBe("Passeràl'action");
    expect(addTag(pub.tags, "#Motivation")).toEqual([
      { text: "mindset", on: true },
      { text: "motivation", on: true },
      { text: "action", on: true },
    ]);
    expect(addTag(pub.tags, "nouveau").at(-1)).toEqual({ text: "nouveau", on: true });
    expect(addTag(pub.tags, " # ")).toBe(pub.tags);
  });
});
