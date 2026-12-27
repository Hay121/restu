import type { Evaluation } from "@/agent/trial/evaluation";
import { formatWib } from "@/lib/time";

// Hasil dengan AI yang asli. Berbeda dari uji di halamannya: di sini yang dinilai agennya, bukan hanya pagarnya. Sebelum pernah
// dijalankan, tidak ada yang ditampilkan.
export const LastEvaluation = ({ evaluation }: { evaluation: Evaluation | null }) =>
  evaluation && (
    <section aria-label="Evaluasi dengan AI sungguhan" className="mt-9">
      <p className="font-bold">
        Dengan AI sungguhan, {evaluation.passed} dari {evaluation.scenarios} skenario lulus{evaluation.rounds > 1 ? ` di semua ${evaluation.rounds} putaran` : ""}.
      </p>
      <p>
        Model {evaluation.model}, {formatWib(evaluation.startedAt)}.
      </p>
    </section>
  );
