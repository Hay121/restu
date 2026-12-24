import { z } from "zod";

// Id karangan ditolak sebelum sampai ke basis data, yang akan menganggapnya kueri yang salah bentuk.
export const isUuid = (value: string): boolean => z.uuid().safeParse(value).success;
