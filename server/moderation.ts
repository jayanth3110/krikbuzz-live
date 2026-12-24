export async function moderate(
  text: string,
  choose: ((prompt: string, options: string[]) => Promise<string>) | undefined,
) {
  if (
    /\b(f+u+c+k\w*|bitch\w*|idiots?|assholes?|stupid|morons?|shit\w*|bastards?|losers?|idiotic|retard\w*|chutiya|madarchod|kill yourself|go die|trash human|fool|dumbass|dickhead|scumbag|hate you)\b/i.test(
      text.normalize("NFKC"),
    )
  )
    return false;
  if (!choose) throw Error("Moderator unavailable");
  return (
    (await choose(
      "Classify a cricket fan message. Insults, hate, threats or harassment = abuse. Friendly, neutral or cricket criticism = safe. Output safe or abuse. Message: " +
        JSON.stringify(text),
      ["safe", "abuse"],
    )) === "safe"
  );
}
