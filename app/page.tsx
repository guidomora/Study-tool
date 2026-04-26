"use client";

import { ChangeEvent, useMemo, useState } from "react";

type Question = {
  id: string;
  question: string;
  options: string[];
  correctIndexes: number[];
  explanation?: string;
  topic?: string;
  difficulty?: string;
  source?: string;
};

type AnswerState = {
  selectedIndexes: number[];
  isCorrect: boolean;
};

const sampleQuestions: Question[] = [
  {
    id: "sample-1",
    topic: "Ejemplo",
    difficulty: "easy",
    question: "¿Qué formato espera esta app para crear un quiz?",
    options: ["CSV", "JSON", "Markdown", "XML"],
    correctIndexes: [1],
    explanation:
      "La app recibe un array JSON con preguntas, opciones y los indices de las respuestas correctas.",
  },
  {
    id: "sample-2",
    topic: "Ejemplo",
    difficulty: "medium",
    question: "¿Qué casos permite representar correctIndexes?",
    options: [
      "Una sola respuesta correcta",
      "Varias respuestas correctas",
      "Ninguna respuesta correcta",
      "Todas las respuestas correctas",
    ],
    correctIndexes: [0, 1, 2, 3],
    explanation:
      "correctIndexes es un array, asi que puede incluir una, varias, ninguna o todas las opciones.",
  },
];

const sampleJson = JSON.stringify(sampleQuestions, null, 2);

const aiPrompt = `Te adjunto documentos de estudio. Quiero que generes preguntas multiple choice basadas exclusivamente en esa informacion.

Devolveme solamente un JSON valido, sin markdown, sin explicaciones afuera del JSON y sin texto adicional.

El JSON debe ser un array de objetos con esta estructura:

[
  {
    "id": "q1",
    "topic": "Tema o unidad",
    "difficulty": "easy | medium | hard",
    "source": "Nombre del documento, clase o pagina si esta disponible",
    "question": "Texto de la pregunta",
    "options": [
      "Opcion A",
      "Opcion B",
      "Opcion C",
      "Opcion D"
    ],
    "correctIndexes": [0],
    "explanation": "Explicacion breve de por que esa opcion es correcta"
  }
]

Reglas:
- Genera preguntas claras y utiles para estudiar, no preguntas triviales.
- correctIndexes debe ser un array con los indices de las respuestas correctas dentro de options, empezando desde 0.
- Usa [2] cuando haya una sola respuesta correcta.
- Usa [0, 3] cuando haya varias respuestas correctas.
- Usa [] cuando ninguna opcion sea correcta.
- Usa [0, 1, 2, 3] cuando todas las opciones sean correctas.
- Las opciones incorrectas deben ser plausibles, pero no ambiguas.
- Usa entre 3 y 4 opciones por pregunta.
- Inclui explicaciones breves y concretas.
- Si un dato no aparece en los documentos, no lo inventes.
- Si hay varios temas, distribui las preguntas entre esos temas.
- Inclui una mezcla razonable de preguntas con una sola respuesta correcta y preguntas con mas de una respuesta correcta.
- Usa preguntas donde ninguna o todas las opciones sean correctas solo cuando tenga sentido pedagogico.
- Genera la cantidad de preguntas que consideres razonable para cubrir el material.`;

function getUniqueSortedIndexes(indexes: number[]) {
  return [...new Set(indexes)].sort((first, second) => first - second);
}

function arraysAreEqual(first: number[], second: number[]) {
  if (first.length !== second.length) {
    return false;
  }

  return first.every((value, index) => value === second[index]);
}

function formatSelectedOptions(question: Question, selectedIndexes: number[]) {
  if (selectedIndexes.length === 0) {
    return "Ninguna opcion";
  }

  return selectedIndexes
    .map((selectedIndex) => question.options[selectedIndex])
    .join(", ");
}

function normalizeQuestion(item: unknown, index: number): Question {
  if (!item || typeof item !== "object") {
    throw new Error(`La pregunta ${index + 1} no es un objeto valido.`);
  }

  const question = item as Partial<Question>;

  if (typeof question.question !== "string" || !question.question.trim()) {
    throw new Error(`La pregunta ${index + 1} no tiene texto.`);
  }

  if (
    !Array.isArray(question.options) ||
    question.options.length < 2 ||
    !question.options.every((option) => typeof option === "string" && option.trim())
  ) {
    throw new Error(`La pregunta ${index + 1} necesita al menos 2 opciones.`);
  }

  if (
    typeof question.correctIndexes !== "undefined" &&
    (!Array.isArray(question.correctIndexes) ||
      !question.correctIndexes.every(
        (answerIndex) =>
          typeof answerIndex === "number" &&
          Number.isInteger(answerIndex) &&
          answerIndex >= 0 &&
          answerIndex < question.options!.length,
      ))
  ) {
    throw new Error(
      `La pregunta ${index + 1} tiene correctIndexes invalidos.`,
    );
  }

  const legacyAnswerIndex = (question as Partial<Question> & { answerIndex?: unknown })
    .answerIndex;

  if (
    typeof question.correctIndexes === "undefined" &&
    (typeof legacyAnswerIndex !== "number" ||
      !Number.isInteger(legacyAnswerIndex) ||
      legacyAnswerIndex < 0 ||
      legacyAnswerIndex >= question.options.length)
  ) {
    throw new Error(
      `La pregunta ${index + 1} necesita correctIndexes o un answerIndex valido.`,
    );
  }

  const correctIndexes =
    typeof question.correctIndexes !== "undefined"
      ? getUniqueSortedIndexes(question.correctIndexes)
      : [legacyAnswerIndex as number];

  return {
    id: typeof question.id === "string" ? question.id : `question-${index + 1}`,
    question: question.question.trim(),
    options: question.options.map((option) => option.trim()),
    correctIndexes,
    explanation:
      typeof question.explanation === "string" ? question.explanation.trim() : "",
    topic: typeof question.topic === "string" ? question.topic.trim() : "",
    difficulty:
      typeof question.difficulty === "string" ? question.difficulty.trim() : "",
    source: typeof question.source === "string" ? question.source.trim() : "",
  };
}

function parseQuestions(rawJson: string): Question[] {
  const parsed: unknown = JSON.parse(rawJson);

  if (!Array.isArray(parsed)) {
    throw new Error("El JSON debe ser un array de preguntas.");
  }

  if (parsed.length === 0) {
    throw new Error("El array no puede estar vacio.");
  }

  return parsed.map(normalizeQuestion);
}

export default function Home() {
  const [rawJson, setRawJson] = useState(sampleJson);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, AnswerState>>({});
  const [pendingSelections, setPendingSelections] = useState<number[]>([]);
  const [error, setError] = useState("");

  const currentQuestion = questions[currentIndex];
  const currentAnswer = currentQuestion ? answers[currentQuestion.id] : undefined;
  const currentSelection = currentAnswer?.selectedIndexes ?? pendingSelections;
  const isSingleAnswerQuestion = currentQuestion?.correctIndexes.length === 1;

  const score = useMemo(
    () => Object.values(answers).filter((answer) => answer.isCorrect).length,
    [answers],
  );

  const progressLabel = questions.length
    ? `${Math.min(currentIndex + 1, questions.length)} / ${questions.length}`
    : "0 / 0";

  const questionModeLabel = useMemo(() => {
    if (!currentQuestion) {
      return "";
    }

    if (currentQuestion.correctIndexes.length === 0) {
      return "Puede que ninguna opcion sea correcta";
    }

    if (currentQuestion.correctIndexes.length === currentQuestion.options.length) {
      return "Todas pueden ser correctas";
    }

    if (currentQuestion.correctIndexes.length > 1) {
      return "Selecciona todas las opciones correctas";
    }

    return "Selecciona una opcion";
  }, [currentQuestion]);

  const startQuiz = () => {
    try {
      const nextQuestions = parseQuestions(rawJson);

      window.localStorage.setItem("study-quiz-json", rawJson);
      setQuestions(nextQuestions);
      setCurrentIndex(0);
      setAnswers({});
      setPendingSelections([]);
      setError("");
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "No se pudo leer el JSON.",
      );
    }
  };

  const loadFile = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];

    if (!file) {
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      setRawJson(String(reader.result ?? ""));
      setError("");
    };
    reader.onerror = () => setError("No se pudo leer el archivo.");
    reader.readAsText(file);
  };

  const loadStoredJson = () => {
    const storedJson = window.localStorage.getItem("study-quiz-json");

    if (!storedJson) {
      setError("Todavia no hay un JSON guardado en este navegador.");
      return;
    }

    setRawJson(storedJson);
    setError("");
  };

  const copyPrompt = async () => {
    try {
      await window.navigator.clipboard.writeText(aiPrompt);
      setError("Prompt copiado al portapapeles.");
    } catch {
      setError("No se pudo copiar el prompt.");
    }
  };

  const selectAnswer = (selectedIndex: number) => {
    if (!currentQuestion || currentAnswer) {
      return;
    }

    if (isSingleAnswerQuestion) {
      const selectedIndexes = [selectedIndex];

      setAnswers((previousAnswers) => ({
        ...previousAnswers,
        [currentQuestion.id]: {
          selectedIndexes,
          isCorrect: arraysAreEqual(
            selectedIndexes,
            currentQuestion.correctIndexes,
          ),
        },
      }));
      return;
    }

    toggleSelection(selectedIndex);
  };

  const toggleSelection = (selectedIndex: number) => {
    if (!currentQuestion || currentAnswer || isSingleAnswerQuestion) {
      return;
    }

    setPendingSelections((previousSelections) => {
      if (previousSelections.includes(selectedIndex)) {
        return previousSelections.filter((index) => index !== selectedIndex);
      }

      return getUniqueSortedIndexes([...previousSelections, selectedIndex]);
    });
  };

  const submitSelection = (selectedIndexes: number[]) => {
    if (!currentQuestion || currentAnswer) {
      return;
    }

    const normalizedSelection = getUniqueSortedIndexes(selectedIndexes);

    setAnswers((previousAnswers) => ({
      ...previousAnswers,
      [currentQuestion.id]: {
        selectedIndexes: normalizedSelection,
        isCorrect: arraysAreEqual(
          normalizedSelection,
          currentQuestion.correctIndexes,
        ),
      },
    }));
  };

  const resetQuiz = () => {
    setQuestions([]);
    setCurrentIndex(0);
    setAnswers({});
    setPendingSelections([]);
    setError("");
  };

  const goToNextQuestion = () => {
    setCurrentIndex((index) => index + 1);
    setPendingSelections([]);
  };

  const isFinished = questions.length > 0 && Object.keys(answers).length === questions.length;

  if (!questions.length) {
    return (
      <main className="min-h-screen bg-[#f6f7f2] text-[#18201c]">
        <section className="mx-auto flex min-h-screen w-full max-w-6xl flex-col gap-8 px-5 py-6 sm:px-8 lg:px-10">
          <header className="flex flex-col gap-3 border-b border-[#d7dbce] pb-6 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-sm font-medium uppercase tracking-[0.18em] text-[#5f6f62]">
                Study Quiz
              </p>
              <h1 className="mt-2 text-4xl font-semibold tracking-normal text-[#18201c] sm:text-5xl">
                Generador de multiple choice
              </h1>
            </div>
            <p className="max-w-xl text-base leading-7 text-[#4d574f]">
              Pegá un array JSON o cargá un archivo. La app valida las preguntas
              y arma una sesión de estudio en el navegador.
            </p>
          </header>

          <div className="grid flex-1 gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
            <section className="flex min-h-[520px] flex-col rounded-lg border border-[#d7dbce] bg-white shadow-sm">
              <div className="flex flex-col gap-3 border-b border-[#e5e7df] p-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h2 className="text-lg font-semibold">JSON de preguntas</h2>
                  <p className="text-sm text-[#68716a]">
                    Campos requeridos: question, options, correctIndexes.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    className="h-10 rounded-md border border-[#c9cec1] px-4 text-sm font-medium text-[#27342b] transition hover:bg-[#f1f3ec]"
                    type="button"
                    onClick={loadStoredJson}
                  >
                    Usar guardado
                  </button>
                  <label className="inline-flex h-10 cursor-pointer items-center justify-center rounded-md border border-[#c9cec1] px-4 text-sm font-medium text-[#27342b] transition hover:bg-[#f1f3ec]">
                    Cargar archivo
                    <input
                      className="sr-only"
                      type="file"
                      accept="application/json,.json"
                      onChange={loadFile}
                    />
                  </label>
                </div>
              </div>

              <textarea
                className="min-h-[420px] flex-1 resize-none bg-white p-4 font-mono text-sm leading-6 text-[#18201c] outline-none"
                spellCheck={false}
                value={rawJson}
                onChange={(event) => {
                  setRawJson(event.target.value);
                  setError("");
                }}
              />

              <div className="flex flex-col gap-3 border-t border-[#e5e7df] p-4 sm:flex-row sm:items-center sm:justify-between">
                <p className="min-h-5 text-sm text-[#9b3d33]">{error}</p>
                <button
                  className="h-11 rounded-md bg-[#21523f] px-5 text-sm font-semibold text-white transition hover:bg-[#183f31]"
                  type="button"
                  onClick={startQuiz}
                >
                  Empezar quiz
                </button>
              </div>
            </section>

            <aside className="flex flex-col gap-4">
              <section className="rounded-lg border border-[#d7dbce] bg-[#eef1e8] p-5">
                <div className="flex items-center justify-between gap-3">
                  <h2 className="text-lg font-semibold">Prompt para la IA</h2>
                  <button
                    className="h-9 rounded-md border border-[#c9cec1] bg-white px-3 text-sm font-medium text-[#27342b] transition hover:bg-[#f1f3ec]"
                    type="button"
                    onClick={copyPrompt}
                  >
                    Copiar
                  </button>
                </div>
                <p className="mt-3 text-sm leading-6 text-[#4d574f]">
                  Usá este prompt, adjuntá tus documentos y pegá el JSON de
                  respuesta en la app.
                </p>
                <textarea
                  className="mt-4 h-[360px] w-full resize-none rounded-md border border-[#d7dbce] bg-white p-3 font-mono text-xs leading-5 text-[#18201c] outline-none"
                  readOnly
                  value={aiPrompt}
                />
              </section>

              <section className="rounded-lg border border-[#d7dbce] bg-[#eef1e8] p-5">
                <h2 className="text-lg font-semibold">Formato esperado</h2>
                <div className="mt-4 space-y-4 text-sm leading-6 text-[#4d574f]">
                  <p>
                    Los indices de las respuestas correctas empiezan en 0. La
                    explicacion, tema, dificultad y fuente son opcionales.
                  </p>
                  <pre className="overflow-auto rounded-md border border-[#d7dbce] bg-white p-3 text-xs leading-5 text-[#18201c]">
{`[
  {
    "question": "Pregunta",
    "options": ["A", "B", "C"],
    "correctIndexes": [1],
    "explanation": "Por qué"
  }
]`}
                  </pre>
                </div>
              </section>
            </aside>
          </div>
        </section>
      </main>
    );
  }

  if (isFinished) {
    const percentage = Math.round((score / questions.length) * 100);

    return (
      <main className="min-h-screen bg-[#f6f7f2] px-5 py-6 text-[#18201c] sm:px-8">
        <section className="mx-auto flex min-h-[calc(100vh-48px)] w-full max-w-3xl flex-col justify-center">
          <div className="rounded-lg border border-[#d7dbce] bg-white p-6 shadow-sm sm:p-8">
            <p className="text-sm font-medium uppercase tracking-[0.18em] text-[#5f6f62]">
              Resultado
            </p>
            <h1 className="mt-3 text-4xl font-semibold tracking-normal">
              {score} de {questions.length} correctas
            </h1>
            <p className="mt-3 text-lg text-[#4d574f]">
              Rendimiento final: {percentage}%.
            </p>

            <div className="mt-8 space-y-3">
              {questions.map((question, index) => {
                const answer = answers[question.id];

                return (
                  <div
                    className="rounded-md border border-[#e1e4dc] bg-[#fafbf7] p-4"
                    key={question.id}
                  >
                    <div className="flex items-start justify-between gap-4">
                      <p className="font-medium">
                        {index + 1}. {question.question}
                      </p>
                      <span
                        className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold ${
                          answer.isCorrect
                            ? "bg-[#dff0df] text-[#21523f]"
                            : "bg-[#f6d9d5] text-[#9b3d33]"
                        }`}
                      >
                        {answer.isCorrect ? "Correcta" : "Incorrecta"}
                      </span>
                    </div>
                    <p className="mt-2 text-sm text-[#68716a]">
                      Tu respuesta:{" "}
                      {formatSelectedOptions(question, answer.selectedIndexes)}
                    </p>
                    <p className="mt-1 text-sm text-[#68716a]">
                      Correcta:{" "}
                      {formatSelectedOptions(question, question.correctIndexes)}
                    </p>
                  </div>
                );
              })}
            </div>

            <button
              className="mt-8 h-11 rounded-md bg-[#21523f] px-5 text-sm font-semibold text-white transition hover:bg-[#183f31]"
              type="button"
              onClick={resetQuiz}
            >
              Cargar otro JSON
            </button>
          </div>
        </section>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#f6f7f2] px-5 py-6 text-[#18201c] sm:px-8">
      <section className="mx-auto flex min-h-[calc(100vh-48px)] w-full max-w-4xl flex-col">
        <header className="flex flex-col gap-4 border-b border-[#d7dbce] pb-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm font-medium uppercase tracking-[0.18em] text-[#5f6f62]">
              Pregunta {progressLabel}
            </p>
            <h1 className="mt-2 text-2xl font-semibold tracking-normal">
              {currentQuestion.topic || "Sesion de estudio"}
            </h1>
          </div>
          <div className="flex items-center gap-3">
            <span className="rounded-full border border-[#c9cec1] px-3 py-1 text-sm text-[#4d574f]">
              Score {score}
            </span>
            <button
              className="h-10 rounded-md border border-[#c9cec1] px-4 text-sm font-medium transition hover:bg-white"
              type="button"
              onClick={resetQuiz}
            >
              Cambiar JSON
            </button>
          </div>
        </header>

        <div className="flex flex-1 items-center py-8">
          <article className="w-full rounded-lg border border-[#d7dbce] bg-white p-5 shadow-sm sm:p-8">
            <div className="flex flex-wrap gap-2">
              <span className="rounded-full bg-[#eef1e8] px-3 py-1 text-xs font-medium text-[#4d574f]">
                {questionModeLabel}
              </span>
              {currentQuestion.difficulty ? (
                <span className="rounded-full bg-[#eef1e8] px-3 py-1 text-xs font-medium text-[#4d574f]">
                  {currentQuestion.difficulty}
                </span>
              ) : null}
              {currentQuestion.source ? (
                <span className="rounded-full bg-[#eef1e8] px-3 py-1 text-xs font-medium text-[#4d574f]">
                  {currentQuestion.source}
                </span>
              ) : null}
            </div>

            <h2 className="mt-5 text-2xl font-semibold leading-9 tracking-normal sm:text-3xl sm:leading-10">
              {currentQuestion.question}
            </h2>

            <div className="mt-8 grid gap-3">
              {currentQuestion.options.map((option, optionIndex) => {
                const isSelected = currentSelection.includes(optionIndex);
                const isCorrectOption =
                  currentAnswer &&
                  currentQuestion.correctIndexes.includes(optionIndex);
                const showWrongSelection =
                  currentAnswer && isSelected && !isCorrectOption;

                return (
                  <button
                    className={`min-h-14 rounded-md border px-4 py-3 text-left text-base font-medium transition ${
                      isCorrectOption
                        ? "border-[#7caf7b] bg-[#e7f4e6] text-[#21523f]"
                        : showWrongSelection
                          ? "border-[#d27b6f] bg-[#f8e3df] text-[#9b3d33]"
                          : !currentAnswer && isSelected
                            ? "border-[#7b8f82] bg-[#eef1e8] text-[#27342b]"
                          : "border-[#d7dbce] bg-[#fafbf7] text-[#27342b] hover:border-[#9faa97] hover:bg-[#f1f3ec]"
                    }`}
                    disabled={Boolean(currentAnswer)}
                    key={option}
                    type="button"
                    onClick={() =>
                      isSingleAnswerQuestion
                        ? selectAnswer(optionIndex)
                        : toggleSelection(optionIndex)
                    }
                  >
                    <span className="mr-3 text-sm text-[#68716a]">
                      {String.fromCharCode(65 + optionIndex)}
                    </span>
                    {!isSingleAnswerQuestion ? (
                      <span className="mr-3 inline-flex h-4 w-4 items-center justify-center rounded-sm border border-[#9faa97] text-[10px]">
                        {isSelected ? "x" : ""}
                      </span>
                    ) : null}
                    {option}
                  </button>
                );
              })}
            </div>

            {!currentAnswer && !isSingleAnswerQuestion ? (
              <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:justify-end">
                <button
                  className="h-11 rounded-md border border-[#c9cec1] px-5 text-sm font-semibold text-[#27342b] transition hover:bg-[#f1f3ec]"
                  type="button"
                  onClick={() => submitSelection([])}
                >
                  Ninguna es correcta
                </button>
                <button
                  className="h-11 rounded-md bg-[#21523f] px-5 text-sm font-semibold text-white transition hover:bg-[#183f31] disabled:cursor-not-allowed disabled:bg-[#9faa97]"
                  disabled={pendingSelections.length === 0}
                  type="button"
                  onClick={() => submitSelection(pendingSelections)}
                >
                  Confirmar respuesta
                </button>
              </div>
            ) : null}

            {currentAnswer ? (
              <div className="mt-6 rounded-md border border-[#d7dbce] bg-[#fafbf7] p-4">
                <p
                  className={`font-semibold ${
                    currentAnswer.isCorrect ? "text-[#21523f]" : "text-[#9b3d33]"
                  }`}
                >
                  {currentAnswer.isCorrect ? "Correcto" : "Incorrecto"}
                </p>
                {currentQuestion.explanation ? (
                  <p className="mt-2 leading-7 text-[#4d574f]">
                    {currentQuestion.explanation}
                  </p>
                ) : null}
                <p className="mt-3 text-sm text-[#68716a]">
                  Respuesta correcta:{" "}
                  {formatSelectedOptions(
                    currentQuestion,
                    currentQuestion.correctIndexes,
                  )}
                </p>
              </div>
            ) : null}

            <div className="mt-8 flex justify-end">
              <button
                className="h-11 rounded-md bg-[#21523f] px-5 text-sm font-semibold text-white transition hover:bg-[#183f31] disabled:cursor-not-allowed disabled:bg-[#9faa97]"
                disabled={!currentAnswer}
                type="button"
                onClick={goToNextQuestion}
              >
                {currentIndex === questions.length - 1 ? "Ver resultado" : "Siguiente"}
              </button>
            </div>
          </article>
        </div>
      </section>
    </main>
  );
}
