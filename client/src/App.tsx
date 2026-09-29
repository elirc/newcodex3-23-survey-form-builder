import { useMemo, useState } from "react";

type Question =
  | { id: string; type: "text"; label: string; required: boolean }
  | { id: string; type: "choice"; label: string; required: boolean; options: Array<{ id: string; label: string }> }
  | { id: string; type: "rating"; label: string; required: boolean; min: number; max: number };

const seedQuestions: Question[] = [
  { id: "role", type: "choice", label: "What best describes you?", required: true, options: [{ id: "engineer", label: "Engineer" }, { id: "designer", label: "Designer" }] },
  { id: "rating", type: "rating", label: "How useful was the product?", required: true, min: 1, max: 5 },
  { id: "followup", type: "text", label: "What should we improve?", required: false }
];

export default function App() {
  const [questions, setQuestions] = useState(seedQuestions);
  const [selectedId, setSelectedId] = useState("rating");
  const selected = questions.find((question) => question.id === selectedId)!;
  const requiredCount = useMemo(() => questions.filter((question) => question.required).length, [questions]);

  function moveQuestion(id: string, direction: -1 | 1) {
    setQuestions((current) => {
      const index = current.findIndex((question) => question.id === id);
      const nextIndex = index + direction;
      if (index < 0 || nextIndex < 0 || nextIndex >= current.length) return current;
      const copy = [...current];
      const [item] = copy.splice(index, 1);
      copy.splice(nextIndex, 0, item!);
      return copy;
    });
  }

  return (
    <main className="builder-shell">
      <aside className="question-list">
        <h1>Product Feedback</h1>
        <span>{questions.length} questions / {requiredCount} required</span>
        {questions.map((question) => (
          <button key={question.id} className={question.id === selectedId ? "active" : ""} onClick={() => setSelectedId(question.id)}>
            {question.label}
          </button>
        ))}
      </aside>

      <section className="canvas">
        <header>
          <h2>Builder</h2>
          <div>
            <button onClick={() => moveQuestion(selected.id, -1)}>Move up</button>
            <button onClick={() => moveQuestion(selected.id, 1)}>Move down</button>
          </div>
        </header>
        <article className="question-preview">
          <strong>{selected.label}</strong>
          {selected.type === "text" && <input placeholder="Short answer" />}
          {selected.type === "choice" && selected.options.map((option) => <label key={option.id}><input type="radio" name={selected.id} /> {option.label}</label>)}
          {selected.type === "rating" && <input type="range" min={selected.min} max={selected.max} />}
        </article>
      </section>

      <aside className="results">
        <h2>Results</h2>
        <div className="chart"><span style={{ width: "72%" }} />Engineer</div>
        <div className="chart"><span style={{ width: "44%" }} />Designer</div>
        <button>Export CSV</button>
      </aside>
    </main>
  );
}
