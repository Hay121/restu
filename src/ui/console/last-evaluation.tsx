import type { Evaluation } from "@/agent/trial/evaluation";
import { formatWib } from "@/lib/time";

// Hasil dengan AI yang asli. Berbeda dari uji di bawahnya: di sini yang dinilai agennya, bukan hanya pagarnya.
export const LastEvaluation = ({ evaluation }: { evaluation: Evaluation | null }) => (
  <section aria-label="Evaluasi dengan AI sungguhan" className="mt-4 max-w-3xl border-l-4 border-garis-kuat pl-4">
    {evaluation ? (
      <>
        <p className="font-semibold">
          Dengan AI sungguhan, {evaluation.passed} dari {evaluation.scenarios} skenario lulus{evaluation.rounds > 1 ? ` di semua ${evaluation.rounds} putaran` : ""}.
        </p>
        <p className="text-sm text-tinta-2">
          Model {evaluation.model}, {formatWib(evaluation.startedAt)}.
        </p>
      </>
    ) : (
      <p className="text-tinta-2">Belum ada evaluasi dengan AI sungguhan yang dicatat.</p>
    )}
  </section>
);
