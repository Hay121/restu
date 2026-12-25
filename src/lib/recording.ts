// Rekaman untuk Mode Tur: isi layar di awal, lalu hanya bagian yang berubah beserta waktunya.
export type Frame<View> = { at: number; change: Partial<View> }; // at: milidetik sejak awal.
export type Recording<View> = {
  step: number; // Nomor langkahnya di Panduan.
  recordedAt: string;
  models: string[]; // Yang benar-benar menjawab saat direkam.
  frames: Frame<View>[];
};

export function changeBetween<View extends object>(before: Partial<View>, after: View): Partial<View> {
  const isNew = ([key, value]: [string, unknown]) => JSON.stringify(value) !== JSON.stringify(before[key as keyof View]);
  return Object.fromEntries(Object.entries(after).filter(isNew)) as Partial<View>;
}

// Isi layar pada satu saat: semua perubahan sampai saat itu digabung.
export const viewAt = <View>(frames: Frame<View>[], index: number) => Object.assign({}, ...frames.slice(0, index + 1).map(({ change }) => change)) as View;
