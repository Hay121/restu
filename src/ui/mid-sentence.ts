// Kalimat yang disambung di belakang kalimat lain, jadi huruf besar di depannya hanya untuk nama.
export const midSentence = (text: string) => (text.startsWith("Restu ") ? text : `${text.charAt(0).toLowerCase()}${text.slice(1)}`);
