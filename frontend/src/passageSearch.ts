import type { Paragraph } from "./types";

export function filterPassages(
    passages: Paragraph[],
    search: string,
): Paragraph[] {
    const query = search.trim().toLowerCase();
    return passages.filter(passage =>
        !query || passage.title.toLowerCase().includes(query) || passage.text.toLowerCase().includes(query)
    );
}
