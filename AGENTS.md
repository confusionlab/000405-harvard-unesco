# AGENTS.md

- The painting engine is independent. Changing `src/engine` never changes objects, topics or scenes, and adding those never changes the engine. Only `src/editor/frame.ts` joins them, and `test/boundary.test.ts` checks this.
- New kinds of object are written in code. There is no drawing tool.
- Topic objects show their rule without text, labels or diagrams.
- `library/` is saved work. Change it through the editor or `scripts/seed.ts`, and leave it as you found it after checks.
