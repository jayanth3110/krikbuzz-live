import { existsSync } from "node:fs";
import { getLlama, LlamaChatSession } from "node-llama-cpp";
export async function load() {
  const path = process.env.MODEL_PATH || ".tools/model.gguf";
  if (!existsSync(path)) return;
  const llama = await getLlama({ gpu: "auto", build: "never" });
  const model = await llama.loadModel({ modelPath: path });
  const ctx = await model.createContext({ contextSize: 1024, threads: 3 });
  let chain = Promise.resolve();
  return function choose(prompt: string, options: string[]) {
    const work = chain.then(async () => {
      const seq = ctx.getSequence();
      try {
        const session = new LlamaChatSession({ contextSequence: seq });
        const grammar = await llama.createGrammar({
          grammar:
            "root ::= " + options.map((x) => JSON.stringify(x)).join(" | "),
        });
        return (
          await session.prompt(prompt, {
            grammar,
            maxTokens: 40,
            temperature: 0,
          })
        ).trim();
      } finally {
        await seq.dispose();
      }
    });
    chain = work.then(
      () => {},
      () => {},
    );
    return work;
  };
}
