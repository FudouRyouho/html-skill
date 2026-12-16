// Diagram page-data contract. The audited SVG, hash and digest are pipeline context, not page inputs.
import { Type } from "@sinclair/typebox";
import type { Static } from "@sinclair/typebox";

export const DiagramSchema = Type.Object({
  type: Type.Unsafe<"diagram">({ const: "diagram" }),
  title: Type.String({
    description: "Plain text, single line; shown as the figure caption and used as the image's accessible name. Never interpreted as HTML.",
    minLength: 1,
    maxLength: 200,
    pattern: "^[^\\u0000-\\u001f\\u007f\\u2028\\u2029]*[^\\s\\u0000-\\u001f\\u007f\\u2028\\u2029][^\\u0000-\\u001f\\u007f\\u2028\\u2029]*$",
  }),
  textAlternative: Type.String({
    description: "Plain text a reader can use instead of the drawing; must convey the same flow, including every branch. Write one step per line: it is shown visibly below the diagram as an ordered list, split on line breaks (a typed leading number such as 1. or 1) is dropped). Never interpreted as HTML.",
    minLength: 1,
    maxLength: 4000,
    pattern: "\\S",
  }),
  source: Type.String({
    description: "Mermaid diagram source text (not SVG). Rendered with a fixed strict configuration. Allowed types: flowchart (graph), sequenceDiagram, classDiagram, stateDiagram. No %%{ directive and no colours (style, classDef, linkStyle): the palette supplies every colour.",
    minLength: 1,
    maxLength: 20000,
    pattern: "\\S",
  }),
}, {
  $schema: "http://json-schema.org/draft-07/schema#",
  $id: "https://html-skill.local/schemas/diagram.schema.json",
  title: "Diagram component",
  description: "A Mermaid source rendered to a static SVG at generation time (trusted pinned Mermaid CLI). The page embeds the SVG inline and it follows the palette; the title is its caption and accessible name, and the text alternative (one step per line) is what a reader without the drawing uses. Raw SVG is not an input.",
  additionalProperties: false,
});

export type Diagram = Static<typeof DiagramSchema>;
