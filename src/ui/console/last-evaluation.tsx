import type { Evaluation } from "@/agent/trial/evaluation";
import { formatWib } from "@/lib/time";

// Hasil dengan AI yang asli. Berbeda dari uji di halamannya: di sini yang dinilai agennya, bukan hanya pagarnya.
export const LastEvaluation = ({ evaluation }: { evaluation: Evaluation | null }) => (
  <section aria-label="Evaluasi dengan AI sungguhan" className="mt-9">
    {evaluation ? (
      <>
        <p className="font-bold">
          Dengan AI sungguhan, {evaluation.passed} dari {evaluation.scenarios} skenario lulus{evaluation.rounds > 1 ? ` di semua ${evaluation.rounds} putaran` : ""}.
        </p>
        <p>
          Model {evaluation.model}, {formatWib(evaluation.startedAt)}.
        </p>
      </>
    ) : (
      <p>Belum ada evaluasi dengan AI sungguhan yang dicatat.</p>
    )}
  </section>
);
