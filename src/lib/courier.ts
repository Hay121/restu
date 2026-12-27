// Nama kurir untuk dibaca orang. Penyedia simulasi mencatat dirinya sebagai "simulasi", jadi yang disebut layanannya.
export const courierName = ({ courier, service }: { courier: string; service: string }) => (courier === "simulasi" ? `${service} (simulasi)` : `${courier} ${service}`);
