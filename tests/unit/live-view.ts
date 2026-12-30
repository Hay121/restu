import type { ReactElement, ReactNode } from "react";
import { jsx } from "react/jsx-runtime";
import { renderToStaticMarkup } from "react-dom/server";

// Menggambar di server melupakan state-nya, jadi tombol yang ditekan tidak mengubah apa pun. Di sini state-nya diingat.
// Pemakainya memasang useState ini lewat vi.mock("react"), jadi berkas ini sendiri tidak boleh memuat "react".
const cells: unknown[] = [];
let next = 0;

export function useState(initial: unknown) {
  const cell = next++;
  if (cell === cells.length) cells.push(typeof initial === "function" ? initial() : initial);
  return [cells[cell], (value: unknown) => void (cells[cell] = typeof value === "function" ? value(cells[cell]) : value)];
}

// Di server React memakai nilai penggantinya. Di sini dibaca isi yang sebenarnya, seperti sesudah halamannya hidup.
export const useSyncExternalStore = <T>(_subscribe: unknown, read: () => T) => read();

// Menggambar hal yang sama berkali-kali dengan state yang sama.
export function remembered<T>(draw: () => T): () => T {
  const start = cells.length;
  return () => {
    next = start;
    const drawn = draw();
    next = cells.length;
    return drawn;
  };
}

type Element = ReactElement<{ children?: ReactNode; onClick?: (event?: object) => unknown }>;

// Layar yang tombolnya bisa ditekan. name: sebagian tulisan di tombolnya. event: kejadian yang diterima tombolnya, bila dibaca.
export function openScreen<Props extends object>(Component: (props: Props) => ReactNode, props: Props) {
  let buttons: Element[] = [];
  const Screen = () => {
    const tree = Component(props);
    buttons = buttonsIn(tree);
    return tree;
  };
  const html = remembered(() => renderToStaticMarkup(jsx(Screen, {})));
  const press = (name: string, event?: object) => {
    html();
    const button = buttons.find((one) => renderToStaticMarkup(one).includes(name));
    if (!button) throw new Error(`Tombol “${name}” tidak ada di layar.`);
    return button.props.onClick?.(event);
  };
  return { html, press };
}

// Termasuk tombol di dalam komponen lain, misalnya di satu baris daftar.
function buttonsIn(node: ReactNode): Element[] {
  if (Array.isArray(node)) return node.flatMap(buttonsIn);
  if (typeof node !== "object" || node === null || !("props" in node)) return [];
  const { type, props } = node as Element;
  if (type === "button") return [node as Element];
  return buttonsIn(typeof type === "function" ? (type as (props: object) => ReactNode)(props) : props.children);
}
