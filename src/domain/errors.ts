// Permintaan yang melanggar aturan toko. Pesannya dibaca agen, jadi menyebut apa yang bisa dilakukan berikutnya.
export class BusinessError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}
