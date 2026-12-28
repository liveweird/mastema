# Rules for the schemas

- Change the schema in `contracts/schemas/` first, then run `make contracts` and commit the result. Never edit `contracts/src/generated/`. Export a new type from `contracts/src/index.ts`.
- A schema of no folder of `content/`, such as of what the game stores, is named in `STORED` of `test/content.test.ts`, not in `schema-of.json`.
- State each unit in the schema descriptions. Every key is required, nothing else is allowed, and every number has a `minimum` and a `maximum`.
- One exception: a key that what is stored gained later may be left out, and then means what was before. It is named in `MAY_BE_LEFT_OUT` of `test/content.test.ts`.
- The template's schema repeats the room's box, piece, light and doorway: change both.
