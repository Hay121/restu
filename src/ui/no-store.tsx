import { MessagePage } from "./message-page";
import { StartDemoButton } from "./start-demo-button";

// Belum pernah membuat toko demo, atau tokonya sudah terhapus.
export const NoStore = () => (
  <MessagePage
    title="Belum ada toko demo di peramban ini"
    text="Toko demo terhapus otomatis setelah masa berlakunya habis. Kamu bisa membuat yang baru sekarang."
    mood="asking"
  >
    <StartDemoButton />
  </MessagePage>
);
