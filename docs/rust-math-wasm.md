# Rust/WASM math engine

The deterministic arithmetic in `src/lib/mathQuestions.ts` uses a small Rust WASM module. RNG consumption, formatting, distractors and JavaScript sorting remain unchanged for compatibility. The checked-in generated wrapper means normal builds do not require Rust. To rebuild after editing Rust:

```sh
rustup target add wasm32-unknown-unknown
node scripts/build-math-wasm.mjs
cargo test --manifest-path src/lib/math-engine/Cargo.toml
```

The module initializes once on the first question; gameplay uses no subprocess or network request.
