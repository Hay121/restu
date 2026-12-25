// Mode Presentasi (PRD §7.9) ditulis di alamatnya, jadi bisa dibuka langsung dan tidak tertinggal di peramban pengunjung lain.
export const isPresenting = (query: { presentasi?: unknown }) => query.presentasi === "1";

export const stagePath = (query: URLSearchParams) => (isPresenting(Object.fromEntries(query)) ? "/demo?presentasi=1" : "/demo");
