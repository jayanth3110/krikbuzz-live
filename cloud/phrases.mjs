export function endings(result) {
  const lines = {
    bowled: ["is bowled!", "loses the wicket, bowled!"],
    wide: ["faces a wide.", "sees a wide called."],
    "no-ball": ["faces a no-ball.", "gets a no-ball."],
    0: ["plays a dot ball.", "gets no runs."],
    1: ["takes a single.", "adds one run."],
  }[result] || ["adds " + result + " runs.", "scores " + result + " runs."];
  return lines;
}
export function accepts(input, output) {
  const [name, result] = input.split(" ");
  return endings(result).some((line) =>
    [line, name + " " + line].some(
      (option) => option.toLowerCase() === output.toLowerCase(),
    ),
  );
}
