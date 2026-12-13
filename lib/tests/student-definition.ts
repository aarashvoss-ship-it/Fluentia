export function stripTestDefinitionForStudent(value: unknown, revealTranscript = false): unknown {
  if (Array.isArray(value)) return value.map((item) => stripTestDefinitionForStudent(item, revealTranscript));
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.entries(value).flatMap(([key, child]) => {
      const normalizedKey = key.toLowerCase().replace(/[_-]/g, "");
      if (!revealTranscript && normalizedKey === "transcript") return [];
      if ([
        "answer",
        "answerkey",
        "answerkeys",
        "acceptedanswers",
        "correctanswer",
        "correctanswers",
        "modelanswer",
        "modelanswers",
        "rubricanswer",
        "rubricanswers",
        "scoringkey",
        "scoringkeys",
      ].includes(normalizedKey)) return [];
      return [[key, stripTestDefinitionForStudent(child, revealTranscript)]];
    }),
  );
}